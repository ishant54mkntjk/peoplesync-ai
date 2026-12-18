// MongoDB connection, cached per process so serverless invocations reuse one connection pool.
// MONGODB_URI (Atlas or local) is required in production. Only in local development, when it is
// empty, an embedded MongoDB (mongodb-memory-server, a dev dependency) stores data in server/data/mongo.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { isVercel, isProduction } = require("./env");

// globalThis survives module re-evaluation within one warm function instance.
const state = globalThis.__peoplesyncDb || (globalThis.__peoplesyncDb = { promise: null, embedded: null });

async function open() {
  let uri = process.env.MONGODB_URI;
  if (!uri) {
    if (isProduction) {
      throw new Error("MONGODB_URI is not set. Production needs a MongoDB Atlas connection string; the embedded database is for local development only.");
    }
    const { MongoMemoryServer } = require("mongodb-memory-server");
    const dbPath = path.join(__dirname, "..", "data", "mongo");
    fs.mkdirSync(dbPath, { recursive: true });
    state.embedded = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: "wiredTiger", port: 27018 } });
    uri = state.embedded.getUri("peoplesync");
    console.log("[db] MONGODB_URI not set: using embedded MongoDB stored in server/data/mongo");
  }
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 10,
    // Serverless: let idle sockets close so suspended instances don't leak Atlas connections.
    ...(isVercel ? { minPoolSize: 0, maxIdleTimeMS: 5000 } : {}),
  });
  if (isVercel) {
    try {
      require("@vercel/functions").attachDatabasePool(mongoose.connection.getClient());
    } catch (e) {
      console.warn("[db] attachDatabasePool skipped:", e.message);
    }
  }
  console.log("[db] connected");
  return mongoose.connection;
}

/** Connects once and returns the same promise to every caller (safe under concurrent requests). */
function connectDatabase() {
  if (!state.promise) {
    state.promise = open().catch((e) => {
      state.promise = null; // allow a retry on the next request
      throw e;
    });
  }
  return state.promise;
}

async function disconnectDatabase() {
  await mongoose.disconnect();
  state.promise = null;
  if (state.embedded) await state.embedded.stop({ doCleanup: false });
  state.embedded = null;
}

module.exports = { connectDatabase, disconnectDatabase };
