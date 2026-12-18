import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PlusCircle, Search, FileText } from "lucide-react";
import { api, fmtDate, audienceLabel } from "../services/api";
import { PageHeader, Skeleton, EmptyState, ErrorBox } from "../components/Common";
import StatusBadge from "../components/StatusBadge";

export default function HRMeetings() {
  const [meetings, setMeetings] = useState(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => api.get(`/hr/meetings?q=${encodeURIComponent(q)}`).then((d) => setMeetings(d.meetings)).catch((e) => setError(e.message)), 200);
    return () => clearTimeout(t);
  }, [q]);
  const shown = (meetings || []).filter((m) => !status || m.status === status);
  return (
    <>
      <PageHeader title="Meetings" subtitle="All meeting records, drafts and published" actions={<Link to="/hr/meetings/new" className="btn-primary"><PlusCircle size={16} /> Create Meeting</Link>} />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative w-full max-w-xs"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input className="input pl-9" placeholder="Search by title" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input w-40" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="draft">Draft</option><option value="published">Published</option></select>
      </div>
      {error && <ErrorBox message={error} />}
      {!meetings ? <Skeleton /> : shown.length === 0 ? <EmptyState icon={FileText} title="No meetings found" text={q || status ? "Try a different search or filter." : "Create your first meeting to get started."} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Meeting</th><th className="px-4 py-3">Audience</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">AI</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead>
            <tbody className="divide-y divide-slate-100">{shown.map((m) => (
              <tr key={m.id} className="hover:bg-slate-50">
                <td className="px-4 py-3"><div className="font-medium text-slate-900">{m.title}</div><div className="text-xs text-slate-500">{m.originalFileName}</div></td>
                <td className="px-4 py-3">{audienceLabel(m)}</td>
                <td className="whitespace-nowrap px-4 py-3">{fmtDate(m.meetingDate)}</td>
                <td className="px-4 py-3"><StatusBadge status={m.processingStatus} /></td>
                <td className="px-4 py-3"><StatusBadge status={m.status} /></td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <Link to={`/hr/meetings/${m.id}`} className="font-medium text-indigo-600">{m.status === "draft" ? "Review" : "View"}</Link>
                  {m.status === "published" && <Link to={`/hr/acknowledgements/${m.id}`} className="ml-4 font-medium text-indigo-600">Acknowledgements</Link>}
                </td>
              </tr>))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
