import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Loader2, CalendarDays } from "lucide-react";
import { api, fmtDate, audienceLabel } from "../services/api";
import { ErrorBox, Loading } from "../components/Common";
import DocumentViewer from "../components/DocumentViewer";
import InsightSection from "../components/InsightSection";
import { useToast } from "../components/Toast";

export default function MeetingDetails() {
  const { id } = useParams();
  const toast = useToast();
  const [meeting, setMeeting] = useState(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/meetings/${id}`).then((d) => setMeeting(d.meeting)).catch((e) => setError(e.message)); }, [id]);

  const acknowledge = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/meetings/${id}/acknowledge`);
      setMeeting((m) => ({ ...m, acknowledgedAt: r.acknowledgedAt }));
      toast(r.alreadyAcknowledged ? "Already acknowledged" : "Thank you. Your acknowledgement was recorded.");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div><Link to="/app/meetings" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500"><ArrowLeft size={14} /> Meeting updates</Link><ErrorBox message={error === "Meeting not found" ? "This meeting doesn't exist or isn't shared with your department." : error} /></div>;
  if (!meeting) return <Loading />;
  const jump = (n) => { setPage(n); document.getElementById(`slide-${n}`)?.scrollIntoView({ behavior: "smooth" }); if (window.innerWidth < 1280) window.scrollTo({ top: 0, behavior: "smooth" }); };

  return (
    <>
      <Link to="/app/meetings" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} /> Meeting updates</Link>
      <h1 className="text-2xl font-bold text-slate-900">{meeting.title}</h1>
      <div className="mb-5 mt-1 flex flex-wrap gap-x-4 text-sm text-slate-500">
        <span className="flex items-center gap-1"><CalendarDays size={14} /> {fmtDate(meeting.meetingDate)}</span><span>{audienceLabel(meeting)}</span><span>Published {fmtDate(meeting.publishedAt)}</span>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="xl:sticky xl:top-6 xl:h-[calc(100vh-3rem)]"><DocumentViewer meeting={meeting} page={page} /></div>
        <div className="space-y-4">
          <InsightSection meeting={meeting} content={meeting.approvedContent} onJump={jump}
            ack={{ acknowledgedAt: meeting.acknowledgedAt, onAcknowledge: acknowledge, busy }} />
          <p className="px-1 text-xs text-slate-400">AI-generated from the presentation and reviewed by HR before publishing. Acknowledging confirms you reviewed the update.</p>
        </div>
      </div>
    </>
  );
}
