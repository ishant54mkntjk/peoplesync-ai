const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { issueToken, COOKIE, cookieOptions } = require("../middleware/auth");
const { HttpError } = require("../middleware/errors");

exports.login = async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw new HttpError(400, "Email and password are required");
  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select("+passwordHash");
  const ok = user && user.active && (await bcrypt.compare(String(password), user.passwordHash));
  if (!ok) throw new HttpError(401, "Invalid email or password");
  issueToken(res, user);
  res.json({ user: user.toPublic() });
};

exports.logout = (_req, res) => {
  res.clearCookie(COOKIE, cookieOptions());
  res.json({ ok: true });
};

exports.me = (req, res) => res.json({ user: req.user.toPublic() });
