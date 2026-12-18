import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Sparkles, Save, RefreshCw, Send, AlertTriangle, Loader2, Eye, Pencil, CheckSquare, ArrowLeft } from "lucide-react";
import { api, fmtDate, fmtDateTime, audienceLabel } from "../services/api";
import { ErrorBox, Loading } from "../components/Common";
import StatusBadge from "../components/StatusBadge";
import DocumentViewer from "../components/DocumentViewer";
import InsightSection from "../components/InsightSection";
import ContentEditor from "../components/ContentEditor";
import { useToast } from "../components/Toast";

export default function MeetingReview() {
  const { id } = useParams();
  const toast = useToast();
  const [meeting, setMeeting] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState("edit");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [ackBy, setAckBy] = useState("");
  const poll = useRef();

  const load = useCallback(async () => {
    try {
      const { meeting: m } = await api.get(`/meetings/${id}`);
      setMeeting(m);
      setAckBy(m.acknowledgeBy ? m.acknowledgeBy.slice(0, 10) : "");
      if (m.processingStatus === "processing") poll.current = setTimeout(load, 2000);
      else {
        setDraft((d) => (d && dirtyRef.current ? d : m.approvedContent));
      }
    } catch (e) {
      setError(e.message);
    }
  }, [id]);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  useEffect(() => { load(); return () => clearTimeout(poll.current); }, [load]);

  const jump = (n) => { setPage(n); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const generate = async (overwrite = false) => {
    if (overwrite || meeting.contentEditedByHR || dirty) {
      if (!window.confirm("Regenerating replaces the current content, including your edits. Continue?")) return;
      overwrite = true;
    }
    setBusy("generate");
    try {
      await api.post(`/meetings/${id}/generate`, { overwrite });
      setDirty(false);
      setDraft(null);
      await load();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  const save = async (silent) => {
    setBusy("save");
    try {
      const { meeting: m } = await api.patch(`/meetings/${id}/content`, { approvedContent: draft, acknowledgeBy: ackBy || null });
      setMeeting(m);
      setDraft(m.approvedContent);
      setDirty(false);
      if (!silent) toast("Draft saved");
      return true;
    } catch (e) {
      toast(e.message, "error");
      return false;
    } finally {
      setBusy("");
    }
  };

  const publish = async () => {
    if (!window.confirm(`Publish to ${audienceLabel(meeting)}? Employees will see the presentation and the content as currently shown.`)) return;
    if (dirty && !(await save(true))) return;
    setBusy("publish");
    try {
      const { meeting: m, stats } = await api.post(`/meetings/${id}/publish`);
      setMeeting(m);
      toast(`Published to ${stats.total} employee${stats.total === 1 ? "" : "s"}`);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  if (error) return <ErrorBox message={error} />;
  if (!meeting) return <Loading />;
  const published = meeting.status === "published";
  const ps = meeting.processingStatus;

  return (
    <>
      <Link to="/hr/meetings" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} /> Meetings</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{meeting.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            {fmtDate(meeting.meetingDate)} · {audienceLabel(meeting)} <StatusBadge status={ps} /> <StatusBadge status={meeting.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {published ? (
            <Link to={`/hr/acknowledgements/${id}`} className="btn-primary"><CheckSquare size={16} /> Acknowledgements ({meeting.ackStats?.acknowledged}/{meeting.ackStats?.total})</Link>
          ) : (
            <>
              {ps === "completed" && <button className="btn-secondary" onClick={() => save()} disabled={!!busy || !dirty}>{busy === "save" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save draft</button>}
              {(ps === "completed" || ps === "failed") && <button className="btn-secondary" onClick={() => generate()} disabled={!!busy}><RefreshCw size={16} className={busy === "generate" ? "animate-spin" : ""} /> Regenerate insights</button>}
              {ps === "completed" && <button className="btn-primary" onClick={publish} disabled={!!busy}>{busy === "publish" ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Publish meeting</button>}
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="xl:sticky xl:top-6 xl:h-[calc(100vh-3rem)]"><DocumentViewer meeting={meeting} page={page} /></div>
        <div className="card p-5">
          {ps === "uploaded" && (
            <div className="py-10 text-center">
              <Sparkles className="mx-auto mb-3 text-violet-500" size={32} />
              <p className="mb-4 text-sm text-slate-600">Text was extracted from {meeting.pageCount} {meeting.fileType === "pptx" ? "slides" : "pages"}. Generate AI insights to review them.</p>
              <button className="btn-ai" onClick={() => generate()} disabled={!!busy}><Sparkles size={16} /> Generate AI insights</button>
            </div>
          )}
          {ps === "processing" && (
            <div className="py-10 text-center text-sm text-slate-600">
              <Loader2 className="mx-auto mb-3 animate-spin text-violet-600" size={32} />
              AI is analysing {meeting.pageCount} {meeting.fileType === "pptx" ? "slides" : "pages"}. This usually takes 10 to 60 seconds.
              <div className="mt-6 space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-4 animate-pulse rounded bg-slate-200" />)}</div>
            </div>
          )}
          {ps === "failed" && (
            <div className="space-y-4 py-6">
              <ErrorBox message={<><b>AI generation failed.</b> {meeting.processingError}</>} />
              <p className="text-sm text-slate-500">The original presentation is saved and still available. No content was generated, so nothing can be published yet.</p>
              <button className="btn-ai" onClick={() => generate(true)} disabled={!!busy}><RefreshCw size={16} /> Retry generation</button>
            </div>
          )}
          {ps === "completed" && draft && (
            <>
              {!published && (
                <div className="mb-4 flex gap-2 rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
                  <AlertTriangle size={18} className="shrink-0" />
                  <span>AI-generated content. Verify every item against the presentation before publishing. {meeting.aiProvider === "mock" && <b>TEST MOCK output, not real AI.</b>}</span>
                </div>
              )}
              <div className="mb-4 flex items-center justify-between gap-2">
                {!published ? (
                  <div className="inline-flex rounded-lg border border-slate-200 p-0.5">
                    <button onClick={() => setMode("edit")} className={`flex cursor-pointer items-center gap-1 rounded-md px-3 py-1 text-sm ${mode === "edit" ? "bg-slate-900 text-white" : "text-slate-600"}`}><Pencil size={14} /> Edit</button>
                    <button onClick={() => setMode("preview")} className={`flex cursor-pointer items-center gap-1 rounded-md px-3 py-1 text-sm ${mode === "preview" ? "bg-slate-900 text-white" : "text-slate-600"}`}><Eye size={14} /> Employee preview</button>
                  </div>
                ) : <span className="text-sm text-slate-500">Published {fmtDateTime(meeting.publishedAt)} · locked</span>}
                <span className="text-xs text-slate-400" title="Measured AI generation time and tokens">{meeting.aiProvider}/{meeting.aiModel} · {(meeting.aiDurationMs / 1000).toFixed(1)}s{meeting.aiUsage?.output ? ` · ${meeting.aiUsage.input} in / ${meeting.aiUsage.output} out tokens` : ""}{meeting.contentEditedByHR ? " · edited by HR" : ""}{dirty ? " · unsaved changes" : ""}</span>
              </div>
              {published || mode === "preview" ? (
                <InsightSection meeting={meeting} content={draft} onJump={jump} approved={published} />
              ) : (
                <>
                  <div className="mb-5 flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3">
                    <label className="text-sm font-medium text-slate-700" htmlFor="ackBy">Acknowledgement deadline (optional)</label>
                    <input id="ackBy" type="date" className="input w-44" value={ackBy} onChange={(e) => { setAckBy(e.target.value); setDirty(true); }} />
                  </div>
                  <ContentEditor value={draft} unit={meeting.fileType === "pptx" ? "slide" : "page"} onChange={(v) => { setDraft(v); setDirty(true); }} />
                </>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
