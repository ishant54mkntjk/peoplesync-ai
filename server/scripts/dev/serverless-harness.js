// Runs api/index.js the way Vercel's Node runtime does: one exported (req, res) handler, no
// app.listen(), no seeding, VERCEL=1. For local verification only.
//   VERCEL=1 MONGODB_URI=... JWT_SECRET=... node server/scripts/dev/serverless-harness.js 5050
process.env.VERCEL = process.env.VERCEL || "1";
const http = require("http");
const handler = require("../../../api/index.js");
const port = Number(process.argv[2] || 5050);
http.createServer((req, res) => handler(req, res)).listen(port, () => console.log(`[harness] api/index.js on http://localhost:${port}`));
