// Seeds fictional demo users (passwords are bcrypt-hashed). Idempotent: existing users are untouched.
//   Local:      npm run seed                      (uses server/.env or the embedded database)
//   Production: npm run seed:prod -- --confirm    (requires MONGODB_URI; never runs automatically)
const bcrypt = require("bcryptjs");
const User = require("../models/User");

const DEFAULT_DEMO_PASSWORD = "Demo@1234";
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD;
const DEMO_USERS = [
  { name: "Riya Kapoor", email: "hr@peoplesync.demo", role: "hr", department: "Human Resources" },
  { name: "Aarav Sharma", email: "aarav@peoplesync.demo", role: "employee", department: "Engineering" },
  { name: "Neha Gupta", email: "neha@peoplesync.demo", role: "employee", department: "Engineering" },
  { name: "Kabir Singh", email: "kabir@peoplesync.demo", role: "employee", department: "Product" },
  { name: "Simran Kaur", email: "simran@peoplesync.demo", role: "employee", department: "Marketing" },
  { name: "Dev Malhotra", email: "dev@peoplesync.demo", role: "employee", department: "Operations" },
];

async function ensureDemoUsers() {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  let created = 0;
  for (const u of DEMO_USERS) {
    const exists = await User.exists({ email: u.email });
    if (!exists) {
      await User.create({ ...u, passwordHash: hash });
      created++;
    }
  }
  return created;
}

module.exports = { ensureDemoUsers, DEMO_USERS, DEMO_PASSWORD };

if (require.main === module) {
  const production = process.argv.includes("--production");
  if (production) process.env.NODE_ENV = "production"; // forbids the embedded database
  require("../config/env");
  const { connectDatabase, disconnectDatabase } = require("../config/database");
  (async () => {
    if (production) {
      if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set. Point it at the production (Atlas) database first.");
      const target = process.env.MONGODB_URI.replace(/\/\/[^@/]*@/, "//***@").split("?")[0];
      if (!process.argv.includes("--confirm")) {
        console.log(`This adds ${DEMO_USERS.length} demo accounts to ${target}.`);
        console.log("Re-run with --confirm to proceed:  npm run seed:prod -- --confirm");
        process.exit(2);
      }
      if (DEMO_PASSWORD === DEFAULT_DEMO_PASSWORD) {
        console.warn("[seed] Using the public demo password. Anyone with the site URL can sign in as HR. Set DEMO_PASSWORD to choose another.");
      }
      console.log(`[seed] target: ${target}`);
    }
    await connectDatabase();
    await User.init(); // make sure the unique email index exists before inserting
    const created = await ensureDemoUsers();
    console.log(`Demo users: ${created} created, ${DEMO_USERS.length - created} already existed.`);
    await disconnectDatabase();
  })().catch((e) => {
    console.error("Seeding failed:", e.message);
    process.exit(1);
  });
}
