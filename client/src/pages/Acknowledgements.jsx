import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckSquare, ArrowLeft, Users, CheckCircle2, Clock, Percent } from "lucide-react";
import { api, fmtDate, fmtDateTime, audienceLabel } from "../services/api";
import { PageHeader, Skeleton, EmptyState, ErrorBox, ProgressBar, StatCard, Loading } from "../components/Common";

export default function Acknowledgements() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/hr/dashboard").then((d) => setRows(d.acknowledgements)).catch((e) => setError(e.message));
  }, []);
  if (error) return <ErrorBox message={error} />;
  return (
    <>
      <PageHeader title="Acknowledgements" subtitle="Who has confirmed reviewing each published meeting update" />
      {!rows ? <Skeleton /> : rows.length === 0 ? <EmptyState icon={CheckSquare} title="No published meetings yet" text="Acknowledgement tracking starts once you publish a meeting." /> : (
        <div className="card divide-y divide-slate-100">
          {rows.map((r) => (
            <Link key={r.id} to={`/hr/acknowledgements/${r.id}`} className="block p-5 hover:bg-slate-50">
              <div className="mb-2 flex justify-between gap-3"><span className="font-medium">{r.title}</span><span className="whitespace-nowrap text-sm text-slate-500">{r.acknowledged}/{r.total} · {r.percentage}%</span></div>
              <ProgressBar value={r.percentage} />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export function AcknowledgementDetails() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api.get(`/meetings/${id}/acknowledgements`).then(setData).catch((e) => setError(e.message)); }, [id]);
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Loading />;
  const { meeting, stats, acknowledged, pending } = data;
  const List = ({ title, rows, icon: Icon, tone, empty }) => (
    <div className="card p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold"><Icon size={18} className={tone} /> {title} ({rows.length})</h2>
      {rows.length === 0 ? <p className="text-sm text-slate-500">{empty}</p> : (
        <ul className="divide-y divide-slate-100">{rows.map((r) => (
          <li key={r.id} className="flex justify-between gap-3 py-2.5 text-sm">
            <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.email} · {r.department}</div></div>
            {r.acknowledgedAt && <span className="whitespace-nowrap text-xs text-slate-500">{fmtDateTime(r.acknowledgedAt)}</span>}
          </li>))}
        </ul>
      )}
    </div>
  );
  return (
    <>
      <Link to="/hr/acknowledgements" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} /> Acknowledgements</Link>
      <PageHeader title={meeting.title} subtitle={`${fmtDate(meeting.meetingDate)} · ${audienceLabel(meeting)} · ${meeting.status === "published" ? "Published " + fmtDateTime(meeting.publishedAt) : "Draft (not published)"}`}
        actions={<Link to={`/hr/meetings/${meeting.id}`} className="btn-secondary">View meeting</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Intended recipients" value={stats.total} icon={Users} />
        <StatCard label="Acknowledged" value={stats.acknowledged} icon={CheckCircle2} tone="emerald" />
        <StatCard label="Pending" value={stats.pending} icon={Clock} tone="amber" />
        <StatCard label="Acknowledgement rate" value={`${stats.percentage}%`} icon={Percent} tone="violet" />
      </div>
      <div className="card mb-6 p-5"><div className="mb-2 flex justify-between text-sm"><span className="font-medium">Progress</span><span>{stats.acknowledged} of {stats.total}</span></div><ProgressBar value={stats.percentage} /></div>
      <div className="grid gap-6 lg:grid-cols-2">
        <List title="Acknowledged" rows={acknowledged} icon={CheckCircle2} tone="text-emerald-600" empty="No acknowledgements yet." />
        <List title="Pending" rows={pending} icon={Clock} tone="text-amber-600" empty="Everyone has acknowledged." />
      </div>
      <p className="mt-4 text-xs text-slate-500">An acknowledgement confirms the employee reviewed the update. It does not prove comprehension or agreement.</p>
    </>
  );
}
