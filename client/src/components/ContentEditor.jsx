import { Plus, Trash2, ChevronDown } from "lucide-react";

// Field spec: [key, label, kind] where kind is "text" (default), "area", "number" or a list of select options.
const DIRECTIONS = [["", "Not stated"], ["higher_is_better", "Higher is better"], ["lower_is_better", "Lower is better"]];
const SECTIONS = [
  { key: "employeeActions", label: "What employees need to do", fields: [["action", "Action", "area"], ["deadline", "Deadline (blank if not documented)"]] },
  { key: "metrics", label: "Performance metrics (KPI cards)", fields: [["label", "Metric"], ["unit", "Unit (e.g. %, ms)"], ["currentText", "Current value as stated"], ["targetText", "Target as stated"], ["currentValue", "Current (number)", "number"], ["targetValue", "Target (number)", "number"], ["direction", "Direction", DIRECTIONS]] },
  { key: "keyTakeaways", label: "Key takeaways (max 5)", max: 5, fields: [["text", "Takeaway", "area"]] },
  { key: "decisions", label: "Decisions made (confirmed)", fields: [["decision", "Decision", "area"]] },
  { key: "actionItems", label: "Action items", fields: [["task", "Task", "area"], ["owner", "Owner (blank if not documented)"], ["deadline", "Deadline (blank if not documented)"]] },
  { key: "pendingDecisions", label: "Pending decisions / open questions", fields: [["question", "Question", "area"]] },
  { key: "importantDates", label: "Important dates", detail: true, fields: [["date", "Date"], ["description", "Why it matters"]] },
  { key: "keyInsights", label: "Key insights", detail: true, fields: [["title", "Title"], ["description", "Description (max 25 words)", "area"]] },
  { key: "keyTopics", label: "Topics covered", detail: true, fields: [["title", "Title"], ["description", "Description", "area"]] },
];

const sourcesToText = (s = []) => s.map((x) => (x.type === "notes" ? "notes" : x.number)).join(", ");
const textToSources = (t, unit) =>
  t.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).map((x) => (x === "notes" ? { type: "notes", number: null } : { type: unit, number: Number(x) }));
const wordCount = (s) => (s || "").split(/\s+/).filter(Boolean).length;

function Field({ spec, value, onChange }) {
  const [, label, kind] = spec;
  if (Array.isArray(kind))
    return <select className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>{kind.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  if (kind === "area") return <textarea rows={2} className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
  if (kind === "number") return <input type="number" step="any" className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
  return <input className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value)} aria-label={label} />;
}

/** Editable form for the HR-approved version of the AI content (schema v2). */
export default function ContentEditor({ value, onChange, unit }) {
  const v = { metrics: [], keyTakeaways: [], decisions: [], pendingDecisions: [], actionItems: [], employeeActions: [], importantDates: [], keyInsights: [], keyTopics: [], limitations: [], nextMeeting: null, ...value };
  const update = (patch) => onChange({ ...v, ...patch });
  const setItem = (key, i, patch) => update({ [key]: v[key].map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const remove = (key, i) => update({ [key]: v[key].filter((_, j) => j !== i) });
  const add = (sec) => update({ [sec.key]: [...v[sec.key], Object.fromEntries([...sec.fields.map(([f, , k]) => [f, k === "number" || Array.isArray(k) ? null : ""]), ["sources", []]])] });
  const wc = wordCount(v.overview);

  const renderSection = (sec) => (
    <div key={sec.key}>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">{sec.label} <span className="font-normal text-slate-400">({v[sec.key].length})</span></h3>
        {(!sec.max || v[sec.key].length < sec.max) && <button type="button" onClick={() => add(sec)} className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-indigo-600"><Plus size={14} /> Add</button>}
      </div>
      {v[sec.key].length === 0 && <p className="text-xs text-slate-400">None. This section is hidden from employees. Add only documented items.</p>}
      <div className="space-y-2">
        {v[sec.key].map((item, i) => (
          <div key={`${sec.key}-${i}-${v[sec.key].length}`} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {sec.fields.map((spec) => (
                <div key={spec[0]} className={spec[2] === "area" ? "sm:col-span-2" : ""}>
                  <label className="text-xs text-slate-500">{spec[1]}</label>
                  <Field spec={spec} value={item[spec[0]]} onChange={(val) => setItem(sec.key, i, { [spec[0]]: val })} />
                </div>
              ))}
              <div>
                <label className="text-xs text-slate-500">Source {unit}s (e.g. 2, 4, notes)</label>
                <input className="input" defaultValue={sourcesToText(item.sources)} onBlur={(e) => setItem(sec.key, i, { sources: textToSources(e.target.value, unit) })} />
              </div>
            </div>
            <button type="button" onClick={() => remove(sec.key, i)} className="mt-2 flex cursor-pointer items-center gap-1 text-xs font-medium text-red-600"><Trash2 size={13} /> Remove</button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between"><label className="label">Overview (shown first to employees)</label><span className={`text-xs ${wc > 60 || wc < 40 ? "text-amber-600" : "text-slate-400"}`}>{wc} words · aim for 40-60</span></div>
        <textarea rows={3} className="input" value={v.overview} onChange={(e) => update({ overview: e.target.value })} />
      </div>
      {SECTIONS.filter((s) => !s.detail).map(renderSection)}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Next meeting</h3>
          {!v.nextMeeting && <button type="button" onClick={() => update({ nextMeeting: { date: "", description: "", sources: [] } })} className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-indigo-600"><Plus size={14} /> Add</button>}
        </div>
        {v.nextMeeting ? (
          <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-2">
            <div><label className="text-xs text-slate-500">Date as documented</label><input className="input" value={v.nextMeeting.date ?? ""} onChange={(e) => update({ nextMeeting: { ...v.nextMeeting, date: e.target.value } })} /></div>
            <div><label className="text-xs text-slate-500">Description</label><input className="input" value={v.nextMeeting.description ?? ""} onChange={(e) => update({ nextMeeting: { ...v.nextMeeting, description: e.target.value } })} /></div>
            <button type="button" onClick={() => update({ nextMeeting: null })} className="flex cursor-pointer items-center gap-1 text-xs font-medium text-red-600"><Trash2 size={13} /> Remove</button>
          </div>
        ) : <p className="text-xs text-slate-400">Only add if a next meeting date is documented.</p>}
      </div>
      <details className="rounded-lg border border-slate-200" open>
        <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-sm font-semibold text-slate-700">Detailed analysis sections <ChevronDown size={16} /></summary>
        <div className="space-y-6 border-t border-slate-200 p-3">
          {SECTIONS.filter((s) => s.detail).map(renderSection)}
          {v.executiveSummary !== undefined && (
            <div><label className="label">Full summary (earlier version, detailed view only)</label><textarea rows={4} className="input" value={v.executiveSummary || ""} onChange={(e) => update({ executiveSummary: e.target.value })} /></div>
          )}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Limitations</h3>
              <button type="button" onClick={() => update({ limitations: [...v.limitations, ""] })} className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-indigo-600"><Plus size={14} /> Add</button>
            </div>
            {v.limitations.map((l, i) => (
              <div key={i} className="mb-2 flex gap-2">
                <input className="input" value={l} onChange={(e) => update({ limitations: v.limitations.map((x, j) => (j === i ? e.target.value : x)) })} />
                <button type="button" aria-label="Remove limitation" onClick={() => update({ limitations: v.limitations.filter((_, j) => j !== i) })} className="text-red-600"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}
