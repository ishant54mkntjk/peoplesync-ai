// Vercel Function entry point. vercel.json rewrites every /api/* request to this one function.
// Vercel passes the original request URL, so the Express routes (/api/...) match unchanged.
module.exports = require("../server/app");
