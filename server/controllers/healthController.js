// GET /api/health (public). Reports whether the deployment is configured and the database is
// reachable. Lists missing setting NAMES only, never values.
const mongoose = require("mongoose");
const { connectDatabase } = require("../config/database");
const { isProduction } = require("../config/env");
const storage = require("../services/storageService");
const { providerConfig } = require("../services/aiService");

exports.health = async (_req, res) => {
  const problems = [];
  if (!process.env.JWT_SECRET && isProduction) problems.push("JWT_SECRET is not set");
  if (!process.env.MONGODB_URI && isProduction) problems.push("MONGODB_URI is not set");
  const ai = providerConfig();
  if (ai.provider === "none") problems.push("No AI key: set GEMINI_API_KEY (or ANTHROPIC_API_KEY)");
  if (ai.provider === "mock" && isProduction) problems.push("AI_PROVIDER=mock is for tests only; remove it");
  const storageProblem = storage.uploadProblem();
  if (storageProblem) problems.push(storageProblem);
  let database = "ok";
  try {
    await connectDatabase();
    if (mongoose.connection.readyState !== 1) database = "unavailable";
  } catch {
    database = "unavailable";
  }
  if (database !== "ok") problems.push("Database is unreachable");
  res.setHeader("Cache-Control", "no-store");
  res.status(problems.length ? 503 : 200).json({ status: problems.length ? "error" : "ok", database, storage: storage.driver(), problems });
};
