import { useState } from "react";
import {
  Gauge, Sparkles, CheckCircle2, ListChecks, UserCheck, HelpCircle, CalendarClock, ChevronDown, Lightbulb, Layers,
  CalendarDays, AlertTriangle, FileText, ShieldCheck, Clock, Loader2, Target, TrendingUp, TrendingDown,
} from "lucide-react";
import { fmtDate, audienceLabel } from "../services/api";

/* ---------- small building blocks ---------- */

export function SourceChips({ sources = [], onJump }) {
  if (!sources?.length) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {sources.map((s, i) =>
        s.type === "notes" ? (
          <span key={i} className="rounded bg-slate-100 px-1 py-px text-[10px] font-medium text-slate-500">notes</span>
        ) : (
          <button key={i} type="button" onClick={() => onJump?.(s.number)} title={`Open ${s.type} ${s.number}`}
            className="cursor-pointer rounded bg-indigo-50 px-1 py-px text-[10px] font-semibold text-indigo-600 hover:bg-indigo-100">
            {s.type === "slide" ? "S" : "p."}{s.number}
          </button>
        )
      )}
    </span>
  );
}

const Block = ({ icon: Icon, title, tone = "text-slate-500", children, right }) => (
  <section className="card p-4">
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon size={16} className={tone} /> {title}</h3>
      {right}
    </div>
    {children}
  </section>
);

const Collapsible = ({ icon: Icon, title, count, children, defaultOpen = false }) => (
  <details className="card group overflow-hidden" open={defaultOpen}>
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-50">
      <span className="flex items-center gap-2"><Icon size={16} className="text-violet-600" /> {title}{count !== undefined && <span className="font-normal text-slate-400">({count})</span>}</span>
      <ChevronDown size={16} className="text-slate-400 transition group-open:rotate-180" />
    </summary>
    <div className="border-t border-slate-100 px-4 py-3">{children}</div>
  </details>
);

const STATUS = {
  met: { label: "Target met", cls: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500" },
  close: { label: "Close to target", cls: "bg-amber-50 text-amber-700", bar: "bg-amber-500" },
  behind: { label: "Below target", cls: "bg-red-50 text-red-700", bar: "bg-red-500" },
};

function KpiCard({ m, onJump }) {
  const st = STATUS[m.status];
  const headline = m.currentText || m.targetText || `${m.currentValue ?? m.targetValue}${m.unit === "%" ? "%" : ""}`;
  const isTargetOnly = !m.currentText && m.currentValue === null;
  return (
    <div className="flex flex-col rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-1 flex items-start justify-between gap-2">
        <span className="text-xs font-medium leading-snug text-slate-500">{m.label}</span>
        {st ? <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${st.cls}`}>{st.label}</span>
          : isTargetOnly && <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700"><Target size={10} /> Target</span>}
      </div>
      <div className="flex items-baseline gap-1 text-2xl font-bold text-slate-900">
        {m.direction === "lower_is_better" && <TrendingDown size={18} className="text-slate-400" />}
        {m.direction === "higher_is_better" && <TrendingUp size={18} className="text-slate-400" />}
        {headline}
      </div>
      {!isTargetOnly && m.targetText && <div className="text-xs text-slate-500">Target: <span className="font-medium text-slate-700">{m.targetText}</span></div>}
      {m.progress !== null && m.progress !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${st?.bar || "bg-indigo-500"}`} style={{ width: `${m.progress}%` }} /></div>
      )}
      <div className="mt-auto pt-1"><SourceChips sources={m.sources} onJump={onJump} /></div>
    </div>
  );
}

const words = (s) => (s ? String(s).split(/\s+/).filter(Boolean).length : 0);
function readSeconds(c) {
  const n = words(c.overview) +
    c.keyTakeaways.reduce((a, t) => a + words(t.text), 0) +
    c.decisions.reduce((a, d) => a + words(d.decision), 0) +
    c.actionItems.reduce((a, x) => a + words(x.task) + 4, 0) +
    c.employeeActions.reduce((a, x) => a + words(x.action), 0) +
    c.pendingDecisions.reduce((a, x) => a + words(x.question), 0) +
    c.metrics.length * 6;
  return Math.max(10, Math.round((n / 230) * 60 / 5) * 5); // ~230 wpm
}

/* ---------- main view ---------- */

/**
 * Employee-first meeting brief.
 * Quick Summary (default): glance, what to do, KPIs, takeaways, decisions, actions, pending, next meeting.
 * Detailed Analysis: adds insights, topics, dates, limitations in collapsible sections.
 * ack: { acknowledgedAt, onAcknowledge, busy } for employees; omitted for HR.
 */
export default function InsightSection({ meeting, content, onJump, ack, approved = true }) {
  const [mode, setMode] = useState("quick");
  if (!content) return null;
  const c = {
    metrics: [], keyTakeaways: [], decisions: [], pendingDecisions: [], actionItems: [], employeeActions: [],
    importantDates: [], keyInsights: [], keyTopics: [], limitations: [], nextMeeting: null, ...content,
  };
  const ackBy = meeting?.acknowledgeBy;
  const showTodo = c.employeeActions.length > 0 || ack || ackBy;

  return (
    <div className="space-y-3">
      {/* mode switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="tablist">
          {[["quick", "Quick Summary"], ["detailed", "Detailed Analysis"]].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
              className={`cursor-pointer rounded-md px-3 py-1 text-sm font-medium ${mode === k ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"}`}>{l}</button>
          ))}
        </div>
        <span className="flex items-center gap-1 text-xs text-slate-500"><Clock size={12} /> about {readSeconds(c)} sec read</span>
      </div>

      {/* Meeting at a glance */}
      <section className="card border-l-4 border-l-violet-500 p-4">
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-700"><Sparkles size={14} /> Meeting at a glance</div>
        <p className="text-[15px] leading-relaxed text-slate-800">{c.overview}</p>
        {meeting && (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">{audienceLabel(meeting)}</span>
            <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-700"><CalendarDays size={12} /> {fmtDate(meeting.meetingDate)}</span>
            {approved ? <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700"><ShieldCheck size={12} /> Reviewed & approved by HR</span>
              : <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700"><AlertTriangle size={12} /> Draft, pending HR approval</span>}
          </div>
        )}
      </section>

      {/* What you need to do */}
      {showTodo && (
        <section className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
          <h3 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-indigo-900"><UserCheck size={16} className="text-indigo-600" /> What you need to do</h3>
          <ul className="space-y-2">
            {c.employeeActions.map((a, i) => (
              <li key={i} className="flex items-start justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
                <span>{a.action}<SourceChips sources={a.sources} onJump={onJump} /></span>
                {a.deadline && <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-700"><CalendarClock size={12} /> {a.deadline}</span>}
              </li>
            ))}
            <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
              <span>Acknowledge this meeting update{ackBy && <span className="text-slate-500"> by {fmtDate(ackBy)}</span>}</span>
              {ack ? (ack.acknowledgedAt
                ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 size={14} /> Done {fmtDate(ack.acknowledgedAt)}</span>
                : <span className="text-xs font-semibold text-amber-700">Pending</span>)
                : <span className="text-xs text-slate-400">Employees confirm below</span>}
            </li>
          </ul>
          {ack && !ack.acknowledgedAt && (
            <button className="btn-primary mt-3 w-full" onClick={ack.onAcknowledge} disabled={ack.busy}>
              {ack.busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} I acknowledge that I have reviewed this meeting update.
            </button>
          )}
        </section>
      )}

      {/* Performance highlights */}
      {c.metrics.length > 0 && (
        <Block icon={Gauge} title="Performance highlights" tone="text-indigo-600">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{c.metrics.map((m, i) => <KpiCard key={i} m={m} onJump={onJump} />)}</div>
        </Block>
      )}

      {c.keyTakeaways.length > 0 && (
        <Block icon={Lightbulb} title="Key takeaways" tone="text-violet-600">
          <ul className="space-y-1.5 text-sm text-slate-700">
            {c.keyTakeaways.map((t, i) => <li key={i} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500" /><span>{t.text}<SourceChips sources={t.sources} onJump={onJump} /></span></li>)}
          </ul>
        </Block>
      )}

      {c.decisions.length > 0 && (
        <Block icon={CheckCircle2} title="Decisions made" tone="text-emerald-600">
          <ul className="space-y-1.5 text-sm text-slate-700">
            {c.decisions.map((d, i) => <li key={i} className="flex gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-500" /><span>{d.decision}<SourceChips sources={d.sources} onJump={onJump} /></span></li>)}
          </ul>
        </Block>
      )}

      {c.actionItems.length > 0 && (
        <Block icon={ListChecks} title={`Action items (${c.actionItems.length})`} tone="text-indigo-600">
          <div className="hidden overflow-hidden rounded-lg border border-slate-200 sm:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th className="px-3 py-2">Task</th><th className="px-3 py-2">Owner</th><th className="px-3 py-2">Deadline</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {c.actionItems.map((a, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 text-slate-800">{a.task}<SourceChips sources={a.sources} onJump={onJump} /></td>
                    <td className="px-3 py-2 text-slate-600">{a.owner || <span className="text-slate-400">Not stated</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">{a.deadline || <span className="text-slate-400">Not stated</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-2 sm:hidden">
            {c.actionItems.map((a, i) => (
              <div key={i} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div>{a.task}<SourceChips sources={a.sources} onJump={onJump} /></div>
                <div className="mt-1 text-xs text-slate-500">Owner: {a.owner || "Not stated"} · Deadline: {a.deadline || "Not stated"}</div>
              </div>
            ))}
          </div>
        </Block>
      )}

      {c.pendingDecisions.length > 0 && (
        <Block icon={HelpCircle} title="Pending decisions" tone="text-amber-600">
          <ul className="space-y-1.5 text-sm text-slate-700">
            {c.pendingDecisions.map((d, i) => <li key={i} className="flex gap-2"><HelpCircle size={15} className="mt-0.5 shrink-0 text-amber-500" /><span>{d.question}<SourceChips sources={d.sources} onJump={onJump} /></span></li>)}
          </ul>
          <p className="mt-2 text-xs text-slate-400">Not yet approved. These are open questions, not decisions.</p>
        </Block>
      )}

      {c.nextMeeting && (
        <section className="card flex items-center gap-3 p-4">
          <CalendarClock size={20} className="text-indigo-600" />
          <div className="text-sm"><div className="font-semibold text-slate-900">Next meeting: {c.nextMeeting.date}</div>{c.nextMeeting.description && <div className="text-slate-500">{c.nextMeeting.description}<SourceChips sources={c.nextMeeting.sources} onJump={onJump} /></div>}</div>
        </section>
      )}

      {mode === "detailed" && (
        <div className="space-y-2 pt-1">
          {c.keyInsights.length > 0 && (
            <Collapsible icon={Lightbulb} title="Key insights" count={c.keyInsights.length} defaultOpen>
              <ul className="space-y-2 text-sm">{c.keyInsights.map((t, i) => <li key={i}><span className="font-medium text-slate-900">{t.title}</span>{t.description && <span className="text-slate-600"> {t.description}</span>}<SourceChips sources={t.sources} onJump={onJump} /></li>)}</ul>
            </Collapsible>
          )}
          {c.keyTopics.length > 0 && (
            <Collapsible icon={Layers} title="Topics covered" count={c.keyTopics.length}>
              <ul className="space-y-1.5 text-sm">{c.keyTopics.map((t, i) => <li key={i}><span className="font-medium text-slate-900">{t.title}</span>{t.description && <span className="text-slate-600"> — {t.description}</span>}<SourceChips sources={t.sources} onJump={onJump} /></li>)}</ul>
            </Collapsible>
          )}
          {c.importantDates.length > 0 && (
            <Collapsible icon={CalendarDays} title="Important dates" count={c.importantDates.length} defaultOpen>
              <ul className="space-y-1.5 text-sm">{c.importantDates.map((d, i) => <li key={i} className="flex gap-3"><span className="w-36 shrink-0 font-semibold text-slate-900">{d.date}</span><span className="text-slate-600">{d.description}<SourceChips sources={d.sources} onJump={onJump} /></span></li>)}</ul>
            </Collapsible>
          )}
          {c.executiveSummary && (
            <Collapsible icon={FileText} title="Full summary (earlier version)">
              <p className="text-sm leading-relaxed text-slate-600">{c.executiveSummary}</p>
            </Collapsible>
          )}
          {c.limitations.length > 0 && (
            <Collapsible icon={AlertTriangle} title="Limitations and missing context" count={c.limitations.length}>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">{c.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
            </Collapsible>
          )}
          <p className="px-1 text-xs text-slate-400">Page references (p.N) open that page in the original presentation.</p>
        </div>
      )}
      {mode === "quick" && (c.keyInsights.length > 0 || c.keyTopics.length > 0 || c.importantDates.length > 0 || c.limitations.length > 0) && (
        <button onClick={() => setMode("detailed")} className="w-full cursor-pointer rounded-lg border border-dashed border-slate-300 py-2 text-sm font-medium text-slate-600 hover:border-indigo-400 hover:text-indigo-700">
          Show detailed analysis: insights, topics, dates and limitations
        </button>
      )}
    </div>
  );
}
