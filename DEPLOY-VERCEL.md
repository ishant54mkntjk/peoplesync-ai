# Deploying PeopleSync AI to Vercel

One Vercel project serves both parts from the same origin:

| Part | On Vercel | Locally (`npm start`) |
|---|---|---|
| React app (`client/`) | Built by Vite into `client/dist`, served by the CDN. Every non-API route falls back to `index.html`, so refreshing any page works. | Served by Express from `client/dist` |
| API (`server/`) | One Vercel Function, `api/index.js`, which loads the same Express app (`server/app.js`). All `/api/*` requests are rewritten to it. | `server/server.js` (listens on port 5000) |
| Database | MongoDB Atlas (`MONGODB_URI` is required) | Atlas, local MongoDB, or the embedded dev database |
| Presentation files | **Private** Vercel Blob store. Browsers upload straight to Blob with a 10-minute, single-file token that only HR can get. Files are only readable through `/api/meetings/:id/file`, which checks role and department first. | `server/uploads/` |
| Demo users | Created once with an explicit command (below). Never created automatically. | Created automatically on start |

Nothing else changed: same routes, same UI, same Gemini integration, same HR review, publish and acknowledgement logic. Summaries saved in the old format still open in the new view.

---

## 1. MongoDB Atlas

1. **Database Access** → Add New Database User → password authentication, role **Read and write to any database** (or `readWrite` on `peoplesync`). Avoid `@ : / ? #` in the password, or URL-encode them.
2. **Network Access** → Add IP Address → **Allow access from anywhere (`0.0.0.0/0`)**. Vercel Functions don't have fixed IP addresses (fixed IPs need Vercel's paid Static IPs feature). The database is still protected by the user and password.
3. **Connect → Drivers** → copy the `mongodb+srv://` string and **add the database name** before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/peoplesync?retryWrites=true&w=majority`
4. Use a separate database from your local one (for example `peoplesync` for production and `peoplesync_dev` locally).

## 2. Create the Vercel project

From the folder that contains `vercel.json` (PowerShell or any terminal):

```powershell
npm install -g vercel
vercel login
vercel link          # "Set up and link?" yes; create a new project; code directory: ./
```

Or with Git: push this folder to a **private** GitHub repo (`.gitignore` already excludes `.env`, uploads, database files and `node_modules`), then Vercel dashboard → **Add New → Project** → import the repo.

**Project settings (dashboard → Settings):**

| Setting | Value |
|---|---|
| Framework Preset | **Other** (also set by `"framework": null` in `vercel.json`) |
| Root Directory | the folder that contains `vercel.json` (`./` if it is the repo root) |
| Build / Output / Install commands | leave the overrides off. `vercel.json` sets them: install `npm ci --prefix server --omit=dev && npm ci --prefix client`, build `npm run build --prefix client`, output `client/dist` |
| Node.js Version | 22.x (taken from `engines` in `package.json`) |
| Functions → Fluid compute | On (default for new projects) |
| Functions → Function Region | the region closest to your Atlas cluster, e.g. **Mumbai (bom1)** for an Atlas cluster in AWS `ap-south-1`. The default is Washington, D.C. (`iad1`); a far-away region makes every page slower. |
| Function max duration | 300 s, set for `api/index.js` in `vercel.json`. This is the Hobby maximum; AI generation is capped at 240 s (`AI_TIMEOUT_MS`) so it always finishes or fails cleanly inside it. |

## 3. Private Vercel Blob store

Dashboard → your project → **Storage** → **Create Database** → **Blob** → choose **Private** access → create, then **Connect** it to this project for Production and Preview. In the connect dialog, turn on **"Add a read-write token env var to this connection"**. That adds `BLOB_READ_WRITE_TOKEN`, which the server needs to issue upload tokens and read files.

The store must be Private. Uploads use `access: "private"`, so a public store rejects them.

## 4. Environment variables

Dashboard → Settings → **Environment Variables**. Add them for **Production** and **Preview**. All of them are server-side only; none are sent to the browser.

| Name | Required | Value |
|---|---|---|
| `MONGODB_URI` | yes | the Atlas string from step 1, including `/peoplesync` |
| `JWT_SECRET` | yes | a long random value: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `GEMINI_API_KEY` | yes | the same key that works in your local `server/.env` |
| `AI_MODEL` | if you set it locally | copy the exact value from your local `server/.env`, so production uses the same Gemini model (default `gemini-3.8-flash`) |
| `GEMINI_THINKING_LEVEL` | optional | copy it if you set it locally |
| `BLOB_READ_WRITE_TOKEN` | yes | added automatically in step 3 |
| `AI_TIMEOUT_MS` | optional | default `240000`; keep it below 300000 |
| `ANTHROPIC_API_KEY` | optional | only if you use Claude instead of Gemini |

Do **not** set `AI_PROVIDER=mock` (test-only stand-in), `STORAGE_DRIVER=local` (Vercel's filesystem is temporary), `PORT`, or `DNS_SERVERS` (the Windows DNS workaround is not needed on Vercel). `NODE_ENV` is not needed: production behaviour (Secure cookies, no embedded database, no auto-seeding) switches on automatically when `VERCEL` is set.

CLI alternative: `vercel env add MONGODB_URI production` (repeat for each name and for `preview`).

## 5. Deploy

```powershell
vercel deploy          # preview deployment (the very first deployment of a new project goes to production)
vercel deploy --prod   # production
```

With Git, every push deploys automatically. After changing environment variables, redeploy.

## 6. Create the demo accounts (once, explicitly)

Run this from your computer against the **production** database. It only adds missing users and never touches existing ones. It refuses to run without `--confirm`.

```powershell
$env:MONGODB_URI = "mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/peoplesync?retryWrites=true&w=majority"
# optional: $env:DEMO_PASSWORD = "your-own-password"
node server/scripts/seed.js --production --confirm
Remove-Item Env:MONGODB_URI
```

(macOS/Linux: `MONGODB_URI="..." npm run seed:prod -- --confirm`.) The Windows Atlas DNS fix applies to this command too.

With the default password `Demo@1234`, which the login page shows, **anyone who has the URL can sign in as HR**. That suits an interview demo. For anything else, set `DEMO_PASSWORD` before seeding, and don't upload confidential documents.

## 7. Check the live deployment

1. `https://<your-app>.vercel.app/api/health` should return `{"status":"ok","database":"ok","storage":"blob","problems":[]}`. If it doesn't, `problems` names what is missing (setting names only, never values).
2. Sign in as `hr@peoplesync.demo` → Create Meeting → upload `demo/engineering-quarterly-goals.pdf` for Engineering. The review page should show "Text extracted from 5 pages" and then real Gemini output, with `gemini/<model> · N s` at the top. Note the time.
3. Edit something, Save draft, Publish.
4. Upload `demo/engineering-quarterly-goals.pptx` too (PPTX path).
5. In a private window, sign in as `aarav@peoplesync.demo` (Engineering): the PDF shows inline, the insights show, and Acknowledge works. Refresh the page on `/app/meetings/...` to confirm deep links work.
6. Sign in as `simran@peoplesync.demo` (Marketing): the meeting is not listed, and opening its URL shows "not found".
7. Back as HR: Acknowledgements shows Aarav as acknowledged and Neha as pending.
8. Vercel dashboard → Logs: the `[ai] gemini/... ms, tokens in/out` line shows the real latency and token use.

## Local check of the Vercel code path (optional)

```bash
# terminal 1: stand-in for the Blob API (test tool, in memory)
node server/scripts/dev/blob-emulator.js 9966 vercel_blob_rw_localstore_secret
# terminal 2: run api/index.js exactly like the Vercel runtime (VERCEL=1, no listen, no seeding)
VERCEL=1 MONGODB_URI=mongodb://127.0.0.1:27017/ps_vercel JWT_SECRET=dev-secret \
  BLOB_READ_WRITE_TOKEN=vercel_blob_rw_localstore_secret VERCEL_BLOB_API_URL=http://localhost:9966/api/blob \
  GEMINI_API_KEY=... node server/scripts/dev/serverless-harness.js 5050
# terminal 3
MONGODB_URI=mongodb://127.0.0.1:27017/ps_vercel npm run seed:prod -- --confirm
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_localstore_secret node server/scripts/dev/blob-flow-test.js http://localhost:5050 http://localhost:9966/api/blob
node server/scripts/acceptance-test.js http://localhost:5050
```

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `/api/health` lists `MONGODB_URI is not set` or `Database is unreachable` | Set `MONGODB_URI`; allow `0.0.0.0/0` in Atlas Network Access; check the user and password; redeploy |
| Upload fails with "server did not authorize this upload" | Not signed in as HR, or `BLOB_READ_WRITE_TOKEN` missing (`/api/health` says so) |
| Upload rejected by storage | The Blob store is Public; create a **Private** store and reconnect it |
| Generation fails "did not respond within 240 seconds" | Very long document or slow model; retry, use a shorter deck, or lower `GEMINI_THINKING_LEVEL` |
| Generation shows "did not finish (the server stopped or timed out)" | The function was stopped mid-generation (e.g. a redeploy). Click Regenerate |
| Login works but you're logged out immediately | `JWT_SECRET` differs between deployments or was changed; sign in again |
| Pages slow | Function region far from the Atlas region; change Function Region (step 2) |

## How security is handled

* Secrets (`MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `BLOB_READ_WRITE_TOKEN`) exist only as server-side environment variables. The client bundle only calls relative `/api` URLs and never receives them.
* The session cookie is `HttpOnly`, `Secure` and `SameSite=Lax` in production.
* Upload tokens: `POST /api/uploads/blob` requires an HR session. Each token is valid for one pathname under `presentations/`, PDF or PPTX content type only, 20 MB max, random suffix, no overwrite, 10 minutes. The server then re-downloads the file, checks its real type by magic bytes, extracts the text, and deletes the blob if anything is rejected. Blob URLs are never sent to the browser.
* Files are served only through `/api/meetings/:id/file` after the same checks as the meeting itself (HR, or an employee of a target department of a published meeting; anyone else gets 404). Responses are streamed with Range support and `Cache-Control: private, no-store`.
* Excluded from Git and from CLI uploads (`.gitignore`, `.vercelignore`): `node_modules`, `.env` files, `server/uploads`, `server/data` (local database), build output. The embedded MongoDB package is a dev dependency and is not installed on Vercel (`--omit=dev`).
