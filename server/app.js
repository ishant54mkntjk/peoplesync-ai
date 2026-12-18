// Express app (API + optional static client). Used by server.js locally and by api/index.js on Vercel.
// It does not listen on a port, seed data or start background work on import.
const { isVercel } = require("./config/env");
const fs = require("fs");
const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const routes = require("./routes");
const { connectDatabase } = require("./config/database");
const { errorHandler, HttpError } = require("./middleware/errors");
const { health } = require("./controllers/healthController");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1); // behind Vercel's proxy: correct req.protocol / req.ip
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/api/health", health);
// Every API request waits for the (cached) database connection.
app.use("/api", (_req, _res, next) => {
  connectDatabase().then(
    () => next(),
    (e) => {
      console.error("[db] connection failed:", e.message);
      next(new HttpError(503, "The database is unavailable. Try again shortly."));
    }
  );
});
app.use("/api", routes);
app.use("/api", (_req, res) => res.status(404).json({ error: { message: "API route not found" } }));

// Locally, serve the built React app from the same origin. On Vercel the CDN serves client/dist.
const dist = path.join(__dirname, "..", "client", "dist");
if (!isVercel && fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}
app.use(errorHandler);
module.exports = app;
