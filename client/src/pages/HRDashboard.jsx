import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FileText, FilePen, Send, PieChart, PlusCircle, Sparkles } from "lucide-react";
import { api, fmtDate, audienceLabel } from "../services/api";
import { PageHeader, StatCard, Skeleton, EmptyState, ErrorBox, ProgressBar } from "../components/Common";
import StatusBadge from "../components/StatusBadge";

export default function HRDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api.get("/hr/dashboard").then(setData).catch((e) => setError(e.message)); }, []);
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Skeleton rows={4} />;
  const t = data.totals;
  return (
    <>
      <PageHeader title="HR overview" subtitle="Meeting knowledge distributed across departments"
        actions={<Link to="/hr/meetings/new" className="btn-primary"><PlusCircle size={16} /> Create Meeting</Link>} />
      {data.ai.provider === "none" && <div className="mb-4"><ErrorBox message="No AI provider is configured on the server. Set ANTHROPIC_API_KEY or GEMINI_API_KEY in server/.env and restart." /></div>}
      {data.ai.provider === "mock" && <div className="mb-4"><ErrorBox message="AI_PROVIDER=mock is a TEST stand-in, not real AI. Configure a real provider before a demo." /></div>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total meetings" value={t.meetings} icon={FileText} />
        <StatCard label="Draft meetings" value={t.drafts} icon={FilePen} tone="amber" />
        <StatCard label="Published meetings" value={t.published} icon={Send} tone="emerald" />
        <StatCard label={`Acknowledgement coverage (${t.acknowledged}/${t.recipients})`} value={`${t.coverage}%`} icon={PieChart} tone="violet" />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Recent meetings</h2><Link to="/hr/meetings" className="text-sm font-medium text-indigo-600">View all</Link></div>
          {data.recent.length ? (
            <div className="divide-y divide-slate-100">{data.recent.map((m) => (
              <Link key={m.id} to={`/hr/meetings/${m.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50">
                <div className="min-w-0"><div className="truncate font-medium text-slate-900">{m.title}</div><div className="text-xs text-slate-500">{fmtDate(m.meetingDate)} · {audienceLabel(m)}</div></div>
                <div className="flex gap-2"><StatusBadge status={m.processingStatus} /><StatusBadge status={m.status} /></div>
              </Link>))}
            </div>
          ) : <EmptyState icon={Sparkles} title="No meetings yet" text="Upload your first presentation to generate AI insights." action={<Link to="/hr/meetings/new" className="btn-primary">Create Meeting</Link>} />}
        </div>
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Acknowledgements</h2><Link to="/hr/acknowledgements" className="text-sm font-medium text-indigo-600">Details</Link></div>
          {data.acknowledgements.length ? data.acknowledgements.map((a) => (
            <Link to={`/hr/acknowledgements/${a.id}`} key={a.id} className="mb-4 block">
              <div className="mb-1 flex justify-between text-sm"><span className="truncate pr-2 font-medium">{a.title}</span><span className="text-slate-500">{a.acknowledged}/{a.total}</span></div>
              <ProgressBar value={a.percentage} />
            </Link>
          )) : <p className="text-sm text-slate-500">Publish a meeting to start tracking acknowledgements.</p>}
        </div>
      </div>
    </>
  );
}
