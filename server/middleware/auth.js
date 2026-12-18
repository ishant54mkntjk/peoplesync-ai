const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { HttpError } = require("./errors");
const { isProduction } = require("../config/env");

const COOKIE = "ps_token";
const cookieOptions = () => ({ httpOnly: true, sameSite: "lax", secure: isProduction, path: "/" });

function jwtSecret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET is not set. Add it to the server environment (Vercel: Project Settings > Environment Variables).");
  return s;
}

function issueToken(res, user) {
  const token = jwt.sign({ sub: user._id.toString(), role: user.role }, jwtSecret(), { expiresIn: "8h" });
  // httpOnly cookie: works for API calls and for the PDF <iframe>, and is not readable by page scripts.
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: 8 * 3600 * 1000 }); // Secure (HTTPS-only) on Vercel/production
}

async function requireAuth(req, _res, next) {
  try {
    const token = req.cookies[COOKIE] || (req.headers.authorization || "").replace(/^Bearer /, "");
    if (!token) throw new HttpError(401, "Please log in");
    let payload;
    try {
      payload = jwt.verify(token, jwtSecret());
    } catch {
      throw new HttpError(401, "Session expired. Please log in again");
    }
    const user = await User.findById(payload.sub);
    if (!user || !user.active) throw new HttpError(401, "Account not found or inactive");
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
}

const requireRole = (role) => (req, _res, next) =>
  req.user.role === role ? next() : next(new HttpError(403, "You do not have permission for this action"));

module.exports = { requireAuth, requireRole, issueToken, COOKIE, cookieOptions };
