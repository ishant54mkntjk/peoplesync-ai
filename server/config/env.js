// Environment bootstrap shared by the local server, the Vercel Function and the scripts.
// Loads server/.env when it exists (local development only; Vercel injects env vars itself)
// and applies the optional DNS override for MongoDB Atlas SRV lookups.
const fs = require("fs");
const path = require("path");

const envFile = path.join(__dirname, "..", ".env");
if (fs.existsSync(envFile)) require("dotenv").config({ path: envFile, quiet: true });

const isVercel = !!process.env.VERCEL;
const isProduction = isVercel || process.env.NODE_ENV === "production";

// Some networks/Windows setups can't resolve MongoDB Atlas "mongodb+srv" SRV records through the
// system DNS (querySrv ECONNREFUSED). DNS_SERVERS sets the resolvers Node uses.
// Local default: 8.8.8.8,1.1.1.1 when MONGODB_URI is mongodb+srv. On Vercel the platform resolver
// is used unless DNS_SERVERS is set explicitly. DNS_SERVERS=system turns the override off.
{
  const setting = (process.env.DNS_SERVERS || "").trim();
  const isSrv = (process.env.MONGODB_URI || "").startsWith("mongodb+srv://");
  if (setting.toLowerCase() !== "system" && (setting || (isSrv && !isVercel))) {
    const servers = (setting || "8.8.8.8,1.1.1.1").split(",").map((s) => s.trim()).filter(Boolean);
    require("node:dns").setServers(servers);
    console.log(`[dns] using DNS servers ${servers.join(", ")} (DNS_SERVERS=system to disable)`);
  }
}

module.exports = { isVercel, isProduction };
