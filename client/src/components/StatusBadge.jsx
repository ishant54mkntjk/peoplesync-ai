import { Loader2 } from "lucide-react";

const STYLES = {
  draft: "bg-amber-50 text-amber-700 ring-amber-200",
  published: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  uploaded: "bg-slate-100 text-slate-600 ring-slate-200",
  processing: "bg-violet-50 text-violet-700 ring-violet-200",
  completed: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  failed: "bg-red-50 text-red-700 ring-red-200",
  acknowledged: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
};
const LABELS = { uploaded: "Not generated", processing: "AI processing", completed: "AI ready", failed: "AI failed", draft: "Draft", published: "Published", acknowledged: "Acknowledged", pending: "Pending" };

export default function StatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STYLES[status] || STYLES.uploaded}`}>
      {status === "processing" && <Loader2 size={12} className="animate-spin" />}
      {LABELS[status] || status}
    </span>
  );
}
