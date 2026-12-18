import { useEffect, useState } from "react";
import { Search, Inbox } from "lucide-react";
import { api } from "../services/api";
import { PageHeader, Skeleton, EmptyState, ErrorBox } from "../components/Common";
import MeetingCard from "../components/MeetingCard";

export default function EmployeeMeetings({ onlyAcknowledged = false }) {
  const [meetings, setMeetings] = useState(null);
  const [q, setQ] = useState("");
  const [ack, setAck] = useState(onlyAcknowledged ? "acknowledged" : "");
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      api.get(`/meetings?q=${encodeURIComponent(q)}&ack=${ack}`).then((d) => setMeetings(d.meetings)).catch((e) => setError(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [q, ack]);
  return (
    <>
      <PageHeader title={onlyAcknowledged ? "Acknowledged" : "Meeting updates"} subtitle={onlyAcknowledged ? "Updates you have confirmed reviewing" : "Published meetings for your department and company-wide"} />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative w-full max-w-xs"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input className="input pl-9" placeholder="Search by title" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search meetings" /></div>
        {!onlyAcknowledged && (
          <select className="input w-48" value={ack} onChange={(e) => setAck(e.target.value)} aria-label="Filter by acknowledgement">
            <option value="">All updates</option><option value="pending">Not acknowledged</option><option value="acknowledged">Acknowledged</option>
          </select>
        )}
      </div>
      {error && <ErrorBox message={error} />}
      {!meetings ? <Skeleton /> : meetings.length === 0 ? <EmptyState icon={Inbox} title="No meeting updates found" text={q ? "Try a different search." : onlyAcknowledged ? "You haven't acknowledged any updates yet." : "Nothing here yet."} />
        : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{meetings.map((m) => <MeetingCard key={m.id} meeting={m} />)}</div>}
    </>
  );
}
