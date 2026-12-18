import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { UploadCloud, FileText, X, Sparkles, Loader2 } from "lucide-react";
import { api, DEPARTMENTS } from "../services/api";
import { PageHeader } from "../components/Common";
import { useToast } from "../components/Toast";

const MAX = 20 * 1024 * 1024;

export default function CreateMeeting() {
  const navigate = useNavigate();
  const toast = useToast();
  const inputRef = useRef();
  const [form, setForm] = useState({ title: "", meetingDate: new Date().toISOString().slice(0, 10), description: "", meetingNotes: "", acknowledgeBy: "" });
  const [departments, setDepartments] = useState([]);
  const [companyWide, setCompanyWide] = useState(false);
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState({});
  const [stage, setStage] = useState(""); // uploading | generating
  const [progress, setProgress] = useState(0);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const pickFile = (f) => {
    if (!f) return;
    if (!/\.(pdf|pptx)$/i.test(f.name)) return setErrors((e) => ({ ...e, file: "Only PDF or PPTX files are supported" }));
    if (f.size > MAX) return setErrors((e) => ({ ...e, file: "File is larger than 20 MB" }));
    setErrors((e) => ({ ...e, file: undefined }));
    setFile(f);
  };

  const validate = () => {
    const e = {};
    if (!form.title.trim()) e.title = "Title is required";
    if (!form.meetingDate) e.meetingDate = "Date is required";
    if (!companyWide && !departments.length) e.departments = "Select at least one department or company-wide";
    if (!file) e.file = "Upload the presentation";
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!validate()) return;
    try {
      setStage("uploading");
      setProgress(0);
      const cfg = await api.get("/config");
      let meeting;
      if (cfg.uploadMode === "blob") {
        // Production on Vercel: upload straight to private Blob storage, then register the meeting.
        if (!cfg.uploadReady) throw new Error(cfg.uploadProblem || "File storage is not configured on the server.");
        const { uploadPresentation } = await import("../services/blobUpload");
        const blob = await uploadPresentation(file, setProgress);
        ({ meeting } = await api.post("/meetings", { ...form, departments, companyWide, blobPathname: blob.pathname, originalFileName: file.name }));
      } else {
        const fd = new FormData();
        Object.entries(form).forEach(([k, v]) => fd.append(k, v));
        fd.append("departments", JSON.stringify(departments));
        fd.append("companyWide", String(companyWide));
        fd.append("presentation", file);
        ({ meeting } = await api.upload("/meetings", fd, setProgress));
      }
      setStage("generating");
      try {
        await api.post(`/meetings/${meeting.id}/generate`);
      } catch (e) {
        toast(`Uploaded, but AI generation could not start: ${e.message}`, "error");
      }
      toast("Presentation uploaded. Text extracted from " + meeting.pageCount + (meeting.fileType === "pptx" ? " slides." : " pages."));
      navigate(`/hr/meetings/${meeting.id}`);
    } catch (e) {
      setStage("");
      toast(e.message, "error");
      setErrors((x) => ({ ...x, form: e.message }));
    }
  };

  const busy = !!stage;
  return (
    <>
      <PageHeader title="Create meeting" subtitle="Upload a presentation. AI drafts the insights; you review them before publishing." />
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-3" noValidate>
        <div className="card space-y-4 p-6 lg:col-span-2">
          <div><label className="label" htmlFor="title">Meeting title *</label><input id="title" className="input" value={form.title} onChange={set("title")} placeholder="Engineering Quarterly Goals and Learning Roadmap" />{errors.title && <p className="mt-1 text-xs text-red-600">{errors.title}</p>}</div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="date">Meeting date *</label><input id="date" type="date" className="input" value={form.meetingDate} onChange={set("meetingDate")} /></div>
            <div><label className="label" htmlFor="ackBy">Acknowledge by (optional)</label><input id="ackBy" type="date" className="input" value={form.acknowledgeBy} onChange={set("acknowledgeBy")} /></div>
          </div>
          <div>
            <span className="label">Target audience *</span>
            <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={companyWide} onChange={(e) => setCompanyWide(e.target.checked)} /> Company-wide (all employees)</label>
            <div className={`flex flex-wrap gap-2 ${companyWide ? "pointer-events-none opacity-40" : ""}`}>
              {DEPARTMENTS.map((d) => {
                const on = departments.includes(d);
                return <button type="button" key={d} onClick={() => setDepartments(on ? departments.filter((x) => x !== d) : [...departments, d])}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-indigo-400"}`}>{d}</button>;
              })}
            </div>
            {errors.departments && <p className="mt-1 text-xs text-red-600">{errors.departments}</p>}
          </div>
          <div><label className="label" htmlFor="desc">Description</label><textarea id="desc" rows={2} className="input" value={form.description} onChange={set("description")} placeholder="What is this meeting about?" /></div>
          <div><label className="label" htmlFor="notes">Meeting notes (optional)</label><textarea id="notes" rows={5} className="input" value={form.meetingNotes} onChange={set("meetingNotes")} placeholder="Anything discussed that is not in the slides. The AI cites these as 'HR notes'." /></div>
        </div>
        <div className="space-y-4">
          <div className="card p-6">
            <span className="label">Presentation *</span>
            <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); pickFile(e.dataTransfer.files[0]); }}
              onClick={() => inputRef.current.click()} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && inputRef.current.click()}
              className={`flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed p-6 text-center ${drag ? "border-indigo-500 bg-indigo-50" : "border-slate-300 hover:border-indigo-400"}`}>
              <UploadCloud className="mb-2 text-indigo-500" size={32} />
              <div className="text-sm font-medium">Drag & drop or click to choose</div>
              <div className="text-xs text-slate-500">PDF (recommended) or PPTX, up to 20 MB</div>
              <input ref={inputRef} type="file" accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation" className="hidden" onChange={(e) => pickFile(e.target.files[0])} />
            </div>
            {file && (
              <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 p-3 text-sm">
                <span className="flex min-w-0 items-center gap-2"><FileText size={16} className="shrink-0 text-indigo-500" /><span className="truncate">{file.name}</span><span className="shrink-0 text-xs text-slate-400">{(file.size / 1024 / 1024).toFixed(2)} MB</span></span>
                {!busy && <button type="button" aria-label="Remove file" onClick={() => setFile(null)}><X size={16} /></button>}
              </div>
            )}
            {errors.file && <p className="mt-1 text-xs text-red-600">{errors.file}</p>}
          </div>
          <button className="btn-ai w-full py-3" disabled={busy}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
            {stage === "uploading" ? `Uploading and extracting… ${progress}%` : stage === "generating" ? "Starting AI generation…" : "Upload and generate insights"}
          </button>
          {stage === "uploading" && <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-violet-600 transition-all" style={{ width: `${progress}%` }} /></div>}
          {errors.form && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{errors.form}</p>}
          <p className="text-xs text-slate-500">The meeting is saved as a draft. Nothing is shown to employees until you publish it.</p>
        </div>
      </form>
    </>
  );
}
