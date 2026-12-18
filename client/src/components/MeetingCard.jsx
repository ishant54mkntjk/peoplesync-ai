import { Link } from "react-router-dom";
import { CalendarDays, ArrowRight } from "lucide-react";
import StatusBadge from "./StatusBadge";
import { fmtDate, audienceLabel } from "../services/api";

export default function MeetingCard({ meeting }) {
  return (
    <div className="card flex flex-col p-5">
      <div className="mb-2 flex items-start justify-between gap-3">
        <h3 className="font-semibold text-slate-900">{meeting.title}</h3>
        <StatusBadge status={meeting.acknowledgedAt ? "acknowledged" : "pending"} />
      </div>
      <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
        <span className="flex items-center gap-1"><CalendarDays size={12} /> {fmtDate(meeting.meetingDate)}</span>
        <span>{audienceLabel(meeting)}</span>
        <span>Published {fmtDate(meeting.publishedAt)}</span>
        {meeting.acknowledgeBy && !meeting.acknowledgedAt && <span className="font-medium text-amber-700">Acknowledge by {fmtDate(meeting.acknowledgeBy)}</span>}
      </div>
      <p className="mb-4 line-clamp-3 flex-1 text-sm text-slate-600">{meeting.approvedContent?.overview}</p>
      <Link to={`/app/meetings/${meeting.id}`} className="btn-primary self-start">View meeting <ArrowRight size={16} /></Link>
    </div>
  );
}
