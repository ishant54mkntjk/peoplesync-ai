# PeopleSync AI

**AI-powered meeting intelligence and employee knowledge distribution.**
Interview prototype for the AceVector AI & People Innovation Intern round. All people, departments and documents are fictional.

HR uploads a meeting presentation → text is extracted page by page → an LLM drafts structured insights with page references → **HR reviews and edits** → HR publishes to departments → employees see the original presentation side by side with the approved insights and **acknowledge** it → HR tracks who has and hasn't acknowledged.

> The problem statement is an assumption for the prototype; it has not been verified inside AceVector. Existing enterprise tools overlap with parts of this; PeopleSync AI is positioned as a focused presentation-to-employee communication workflow with human review and acknowledgement tracking.

**Deploying to Vercel:** see [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md) (one project, same-origin API, MongoDB Atlas, private Vercel Blob).

---

## Quick start (Windows PowerShell)

Requires **Node.js 20+**.

```powershell
cd peoplesync-ai
npm run setup                          # installs server + client, builds the React app
Copy-Item server\.env.example server\.env
notepad server\.env                    # set JWT_SECRET and ONE AI key (see below)
npm start                              # http://localhost:5000
```

macOS/Linux: same commands, with `cp server/.env.example server/.env`.

### AI key (required for real insights)
Set **one** of these in `server/.env`:

| Provider | Variable | Default model (override with `AI_MODEL`) |
|---|---|---|
| Anthropic Claude (reused from MeetMind) | `ANTHROPIC_API_KEY` | `claude-opus-5-5` |
| Google Gemini | `GEMINI_API_KEY` | `gemini-3.8-flash` |

Without a key, the app still runs, but generation fails with a clear "No AI provider is configured" message. It never shows made-up content.

### Database
* **MongoDB Atlas on Windows:** if startup fails with `querySrv ECONNREFUSED`, that is Node's SRV DNS lookup. The server now sets DNS resolvers `8.8.8.8, 1.1.1.1` automatically for `mongodb+srv://` URIs. Override with `DNS_SERVERS=` (comma-separated) in `server/.env`, or set `DNS_SERVERS=system` to use the OS resolver.
* **Production / Vercel:** `MONGODB_URI` is required; the embedded database never starts there.
* **Zero setup (local default):** leave `MONGODB_URI` empty. The server starts an embedded MongoDB (`mongodb-memory-server`) that **stores data on disk** in `server/data/mongo`. The first run downloads the MongoDB binary (~100 MB), so run `npm start` once before the interview.
* **MongoDB Atlas / local MongoDB:** set `MONGODB_URI=mongodb+srv://...` in `server/.env`.

### Demo accounts (password `Demo@1234` for all, stored as bcrypt hashes)

| Role | Email | Department |
|---|---|---|
| HR Administrator | hr@peoplesync.demo | Human Resources |
| Employee | aarav@peoplesync.demo | Engineering |
| Employee | neha@peoplesync.demo | Engineering |
| Employee | kabir@peoplesync.demo | Product |
| Employee | simran@peoplesync.demo | Marketing |
| Employee | dev@peoplesync.demo | Operations |

Locally, users are seeded automatically on server start (`npm run seed` also works). In production they are only created by the explicit command `node server/scripts/seed.js --production --confirm` (see DEPLOY-VERCEL.md).

### Development mode (hot reload)
```powershell
npm run dev:server        # terminal 1, API on :5000
npm run dev:client        # terminal 2, Vite on :5173 (proxies /api to :5000)
```

---

## Demo script (about 5 minutes)

Sample file: `demo/engineering-quarterly-goals.pdf` (5 pages, fictional). Also `demo/engineering-quarterly-goals.pptx`, and `demo/scanned-no-text.pdf` to show the "OCR required" error.

1. Log in as **hr@peoplesync.demo**. Overview shows real counts.
2. **Create Meeting** → title "Engineering Quarterly Goals and Learning Roadmap", select **Engineering**, drop the sample PDF → **Upload and generate insights**.
3. The review page shows the PDF on the left and "AI processing" on the right; after it completes, review the overview, summary, topics, insights, decisions, action items (owners/deadlines are null unless documented), dates, takeaways, limitations, with **page references**.
4. Edit one insight → **Save draft**. Toggle **Employee preview**. Click a "Page 4" chip to jump the PDF to that page.
5. **Publish meeting** → confirm. The audience snapshot is stored (2 Engineering employees).
6. Log out, log in as **aarav@peoplesync.demo** → dashboard shows 1 update to acknowledge → open it → original PDF + approved insights side by side → **"I acknowledge that I have reviewed this meeting update."**
7. Log in as **hr@** → Acknowledgements → 1/2 acknowledged (50%), Aarav acknowledged, Neha pending.
8. Log in as **simran@peoplesync.demo** (Marketing) → the meeting isn't listed; opening its URL or the file URL directly returns "not found" (404 from the API).

---

## Meeting brief (v2): readable in 30-60 seconds

The employee view is a **Quick Summary** by default, with a **Detailed Analysis** toggle:

* **Meeting at a glance**: 40-60 word overview, audience, date, HR approval status, estimated read time.
* **What you need to do**: employee actions from the deck plus the acknowledgement (with HR's optional "acknowledge by" date) and the acknowledge button.
* **Performance highlights**: KPI cards for documented numbers only. Progress bars and on-track/behind status appear only when both a current and target value and the direction are documented (computed on the server, not by the AI). Hidden when there are no metrics.
* **Key takeaways** (max 5), **Decisions made** (confirmed only), **Action items** (table on desktop, cards on mobile; owner/deadline "Not stated" unless documented), **Pending decisions** (open questions, visually separate), **Next meeting** (only if documented).
* **Detailed Analysis**: collapsible key insights, topics, important dates, limitations, and the long summary for meetings generated before v2.
* Empty sections are not rendered. Page chips (`p.4`) jump the PDF viewer to that page.

**AI efficiency.** One model call per analysis. The prompt is shorter and the output schema is compact (word limits per field, no duplicated sections). With Gemini, the JSON schema is sent as `responseJsonSchema` (structured output); if a model rejects the schema with a 400, the server retries once in plain JSON mode and still validates. Each generation logs and stores latency and token counts (`[ai] gemini/...: 4321 ms, tokens in/out ...`), shown to HR on the review page. Optional `GEMINI_THINKING_LEVEL=LOW` can reduce latency on Gemini 3 models.

**Backward compatibility.** Summaries generated with the earlier format are upgraded on read (`employeeTakeaways` → key takeaways, old executive summary shown under Detailed Analysis). Nothing is invented during the upgrade.

## Architecture

Modular monolith: React SPA → REST → Express → MongoDB. Locally the server also serves the built SPA, so everything runs on one port with an httpOnly auth cookie. On Vercel the same Express app runs as one function (`api/index.js`) behind `/api/*`, the CDN serves the SPA, and files live in a private Blob store (see DEPLOY-VERCEL.md).

```
client/ (React 19 + Vite + Tailwind v4 + React Router + Lucide)
  src/pages        Login, HRDashboard, HRMeetings, CreateMeeting, MeetingReview,
                   Acknowledgements (+details), EmployeeDashboard, EmployeeMeetings, MeetingDetails
  src/components   Layout/Sidebar, DocumentViewer, InsightSection, ContentEditor, MeetingCard, StatusBadge, Toast
  src/context      AuthContext       src/services/api.js  REST client (+ XHR upload progress)
api/index.js                 Vercel Function entry: exports server/app.js
vercel.json                  install/build/output, /api rewrite + SPA fallback, function maxDuration 300 s
server/ (Node + Express + Mongoose)
  app.js / server.js         Express app (no listen, no seeding) / local entry that listens + seeds
  config/env.js, database.js env + DNS bootstrap / cached MongoDB connection (embedded DB only in local dev)
  services/storageService    local disk or private Vercel Blob: direct-upload tokens, authorized streaming with Range
  routes/index.js            all REST routes + role guards
  middleware/auth.js         JWT in httpOnly cookie, requireAuth, requireRole
  controllers/               request validation, HTTP mapping
  services/documentService   PDF (pdf-parse, page by page) / PPTX (JSZip + slide XML), magic-byte type check
  services/aiService         prompt, provider adapters (Claude / Gemini), JSON parsing, schema + source validation
  services/meetingService    access rules, background generation, publishing + audience snapshot, stats
  services/acknowledgementService  idempotent acknowledgements, reports
  models/                    User, Meeting, Acknowledgement (unique meetingId+employeeId)
  scripts/seed.js, scripts/acceptance-test.js
  scripts/dev/               serverless harness, local Blob emulator, Blob-path test (testing tools only)
demo/                        fictional sample presentations
```

**AI pipeline.** Extracted content is sent as `--- PAGE n ---` blocks inside a `<presentation>` tag, with HR notes in a separate `<hr_meeting_notes>` tag. The system prompt treats both as untrusted data, forbids inventing facts, owners, deadlines or decisions, requires `null` for unknown owners/deadlines, and requires page/slide/notes citations. The server then parses the JSON (tolerating code fences), validates required fields and types, **removes any source reference that isn't a real page** and records that in `limitations`. The raw validated AI output (`aiGeneratedContent`) is stored separately from the HR-approved version (`approvedContent`). Failures (bad key, rate limit, network, malformed JSON, refusal) mark the meeting `failed` with a clear message; the original file stays available and HR can retry.

**Security.** Passwords are bcrypt-hashed; JWT in an httpOnly SameSite cookie (8h). Every permission is enforced on the server: employees only see `published` meetings for their department or company-wide ones, on list, detail, file, download and acknowledge endpoints (others get 404, so a meeting's existence isn't revealed). HR-only routes return 403 to employees. Uploads: 20 MB limit, PDF/PPTX only, verified by magic bytes, stored under random server-generated names, never exposed to clients. API keys only live in `server/.env`.

### REST API
| Method | Path | Who |
|---|---|---|
| POST | /api/auth/login, /api/auth/logout · GET /api/auth/me | all |
| GET | /api/health (setup + database check, names missing settings only) | public |
| GET | /api/config (upload mode: `server` locally, `blob` on Vercel) | signed in |
| POST | /api/uploads/blob (one-file Blob client token: PDF/PPTX, 20 MB, 10 min) | HR |
| POST | /api/meetings (multipart: title, meetingDate, departments JSON, companyWide, description, meetingNotes, presentation; **or** JSON with `blobPathname` + `originalFileName` after a direct Blob upload) | HR |
| POST | /api/meetings/:id/generate `{overwrite}` (409 if HR edits exist and no overwrite) | HR |
| PATCH | /api/meetings/:id/content `{approvedContent}` | HR |
| POST | /api/meetings/:id/publish | HR |
| GET | /api/hr/meetings, /api/hr/dashboard, /api/meetings/:id/acknowledgements | HR |
| GET | /api/meetings `?q=&ack=`, /api/meetings/:id, /api/meetings/:id/file `?download=1` | role-aware |
| POST | /api/meetings/:id/acknowledge | employee |
| GET | /api/employee/dashboard | employee |

---

## Test results (actually executed)

**Vercel readiness (18 Dec 2026), all local, not a live Vercel deployment:**
* Production client build OK; no hardcoded localhost in client code; the Blob uploader loads as a separate chunk.
* Clean Vercel-style install (`npm ci --prefix server --omit=dev && npm ci --prefix client`, then build): succeeds, the embedded MongoDB package is not installed, and `api/index.js` loads.
* Local mode (`npm start` path, disk storage): acceptance tests **15/15**; Range request returns 206.
* `api/index.js` run like the Vercel runtime (`VERCEL=1`, no `listen`, no seeding) with a local stand-in for the Blob API: acceptance tests **15/15**, plus a 37-check Blob test: health check, HttpOnly + Secure + SameSite cookie, upload token rules (anonymous 401, employee 403, bad paths/types 400, token can't change content type or path), direct PDF and PPTX uploads with text extraction, duplicate 409, fake PDF rejected and its blob deleted, generation, HR edit, publish, streaming of identical bytes, Range 206 / suffix / 416, attachment download, Marketing 404, anonymous 401, acknowledgement report. **All passed.**
* Browser (headless Chrome) on the production build in Blob mode: HR uploaded the demo PDF and PPTX; the browser sent them straight to the Blob API (not through the server), the meetings were created and the PDF displayed. No page errors.
* Cold start: after restarting the function process, the meeting, file and acknowledgement were all still there. A fresh production database gets no users until the seed command runs (login 401, 0 users). Seed refuses without `--confirm` or `MONGODB_URI` and is idempotent.
* Missing settings: no `MONGODB_URI` → 503 "database unavailable" (embedded DB not started); no Blob token → `/api/health` names it.
* AI timeout: a provider delayed past `AI_TIMEOUT_MS` is aborted and the meeting is marked failed with a retry message; a generation cut off by a killed function is marked failed on the next HR view and regenerates on retry.
* **Not tested:** a live Vercel deployment, the real Vercel Blob service, MongoDB Atlas from Vercel, and real Gemini output and latency (no keys or Vercel account in the sandbox). Follow the checklist in DEPLOY-VERCEL.md step 7 after deploying.

**v2 re-test (summary redesign):** API acceptance tests 15/15 passed again on the new schema; a meeting stored in the old format loads in the new view; DNS setting verified (default for `mongodb+srv`, custom list, `system` disables); full browser flow re-run with the engineering demo PDF (create with acknowledgement deadline → edit → preview → publish → employee Quick Summary / Detailed Analysis → page jump → acknowledge → HR stats). Still not verified here: real Gemini/Claude output quality and latency (no key in the sandbox).


Run in a Linux sandbox against MongoDB 7 (Docker). **No valid AI key was available there**, so AI generation in tests 3-17 used `AI_PROVIDER=mock`, a test-only rule-based stand-in that labels every output "TEST MOCK - not real AI". It exists only to exercise parsing, validation, persistence and the UI; never demo with it.

Automated (`npm run test:api`, server running): **15/15 passed** (tests 1-14, 17), plus a 409 check that regeneration after HR edits needs confirmation.

| # | Test | Result |
|---|---|---|
| 1 | HR login | PASS |
| 2 | Upload valid PDF (draft created, no internal path leaked) | PASS |
| 3 | Real text extracted page by page (5 pages) | PASS. PPTX: 5 slides, PASS. Image-only PDF → 422 "OCR or a text-based PDF/PPTX is required", PASS |
| 4 | Configured AI generates structured insights | **Pipeline PASS with mock. Not verified with a real model output.** With fake keys, the server reached both Anthropic ("API key was rejected") and Gemini ("400, check key") and handled the errors correctly. Run one real generation with your key before the demo. |
| 5 | Source references valid | PASS (invalid page 999 was removed and noted in limitations) |
| 6 | HR edit + save (AI original kept separately) | PASS |
| 7 | Employee can't see draft (detail, file, list) | PASS |
| 8 | Publish to Engineering (audience = 2) | PASS |
| 9 | Engineering employee views it | PASS |
| 10 | Marketing employee blocked on detail, file, download, acknowledge, list | PASS (all 404) |
| 11 | Authorized view/download of original PDF; anonymous → 401 | PASS |
| 12 | Employee acknowledges | PASS |
| 13 | Repeated + concurrent acknowledgements → 1 record | PASS |
| 14 | HR stats from real records (1/2, 50%, Neha pending) | PASS |
| 15 | Data persists after backend restart | PASS (with MongoDB; embedded-MongoDB fallback could not be tested in the sandbox because its binary download host was blocked) |
| 16 | AI failure → clear error, file still available, publish blocked, retry succeeds | PASS |
| 17 | Employee calling HR APIs → 403 | PASS (6 endpoints) |

Browser (headless Chrome, full demo script above): login → create → generate → edit → save → preview → publish → employee view with PDF page jump → acknowledge → HR stats → Marketing blocked → mobile layout. No page errors.

**AI processing time:** not measured with a real model (no key in the test environment). The review page shows `provider/model · seconds` for every generation, so you can read the real number during the demo. Don't quote time savings that weren't measured.

## Known limitations
* PPTX is shown as a **text preview** (clearly labelled) plus download of the original; browsers can't render PPTX natively. Speaker notes are not extracted.
* Very large documents (> 300,000 characters) are rejected with a clear message instead of being chunked.
* Scanned/image-only files need OCR (not included).
* Generation runs in the background of the request that started it (on Vercel via `waitUntil`, max 300 s per function, AI calls capped at 240 s). A restart or timeout mid-generation marks it failed (retryable). A queue would be the next step for very long documents.
* On Vercel, files are streamed through the function (private access), which counts toward function duration and bandwidth.
* Demo-grade auth (no password reset, no SSO). Single organization.
* Sending real confidential documents to an external AI provider needs organizational approval.

## Future extensions (not built)
SSO and HRMS user sync, email/Slack/Teams notifications and reminders for pending acknowledgements, OCR for scanned decks, chunked processing for very long documents, version history of approved content, cloud file storage.
