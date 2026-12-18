// Local entry point: `npm start`. On Vercel, api/index.js loads server/app.js instead.
const { isProduction } = require("./config/env");
const fs = require("fs");
const path = require("path");
const app = require("./app");
const { connectDatabase } = require("./config/database");
const { providerConfig } = require("./services/aiService");
const { ensureDemoUsers } = require("./scripts/seed");

const PORT = process.env.PORT || 5000;

(async () => {
  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = require("crypto").randomBytes(32).toString("hex");
    if (isProduction) throw new Error("JWT_SECRET is not set. Set a long random value before running in production.");
    console.warn("[auth] JWT_SECRET not set: using a random one (sessions reset on restart). Set it in server/.env.");
  }
  fs.mkdirSync(path.join(__dirname, "uploads"), { recursive: true });
  await connectDatabase();
  // Local convenience only. Production data is seeded explicitly: npm run seed:prod -- --confirm
  if (!isProduction) await ensureDemoUsers();
  // Generations interrupted by a restart would stay "processing" forever; mark them retryable.
  await require("./models/Meeting").updateMany({ processingStatus: "processing" }, { processingStatus: "failed", processingError: "Generation was interrupted by a server restart. Retry." });
  const ai = providerConfig();
  app.listen(PORT, () => {
    console.log(`PeopleSync AI API on http://localhost:${PORT}`);
    console.log(`[ai] provider: ${ai.provider}${ai.model ? " / " + ai.model : ""}${ai.provider === "none" ? "  (set ANTHROPIC_API_KEY or GEMINI_API_KEY)" : ""}`);
  });
})().catch((e) => {
  console.error("Startup failed:", e.message);
  process.exit(1);
});
