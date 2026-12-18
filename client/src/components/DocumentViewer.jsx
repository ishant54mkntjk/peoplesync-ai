import { Download, ExternalLink, FileText, Info } from "lucide-react";

/**
 * Shows the original presentation through the authenticated file endpoint.
 * PDF: browser PDF viewer, `page` jumps to a page. PPTX: labelled text preview + download of the original.
 */
export default function DocumentViewer({ meeting, page = 1 }) {
  const fileUrl = `/api/meetings/${meeting.id}/file`;
  return (
    <div className="card flex h-full min-h-[480px] flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-700">
          <FileText size={16} className="shrink-0 text-slate-400" />
          <span className="truncate">{meeting.originalFileName}</span>
          <span className="text-xs text-slate-400">({meeting.pageCount} {meeting.fileType === "pptx" ? "slides" : "pages"})</span>
        </div>
        <div className="flex gap-2">
          {meeting.fileType === "pdf" && (
            <a className="btn-secondary px-3 py-1.5 text-xs" href={fileUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>
          )}
          <a className="btn-secondary px-3 py-1.5 text-xs" href={`${fileUrl}?download=1`}><Download size={14} /> Download original</a>
        </div>
      </div>
      {meeting.fileType === "pdf" ? (
        // key forces reload so #page navigation works when a source chip is clicked
        <iframe key={page} title="Original presentation" src={`${fileUrl}#page=${page}&navpanes=0`} className="min-h-[560px] w-full flex-1 bg-slate-100" />
      ) : (
        <div className="flex-1 overflow-auto bg-slate-50 p-4">
          <div className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            <Info size={14} className="mt-0.5 shrink-0" />
            Text preview of the extracted slide content. This is not the original visual layout; download the original PPTX to see it.
          </div>
          {(meeting.extractedContent || []).map((s) => (
            <div key={s.sourceNumber} id={`slide-${s.sourceNumber}`} className={`mb-3 rounded-lg border bg-white p-4 text-sm whitespace-pre-wrap ${s.sourceNumber === page ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200"}`}>
              <div className="mb-1 text-xs font-bold text-indigo-600">SLIDE {s.sourceNumber}</div>
              {s.text || <i className="text-slate-400">No text on this slide</i>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
