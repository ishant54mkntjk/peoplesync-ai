import { Loader2 } from "lucide-react";

export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

export const StatCard = ({ label, value, icon: Icon, tone = "indigo" }) => {
  const tones = { indigo: "bg-indigo-50 text-indigo-600", amber: "bg-amber-50 text-amber-600", emerald: "bg-emerald-50 text-emerald-600", violet: "bg-violet-50 text-violet-600" };
  return (
    <div className="card flex items-center gap-4 p-5">
      <div className={`flex h-11 w-11 items-center justify-center rounded-lg ${tones[tone]}`}><Icon size={22} /></div>
      <div>
        <div className="text-2xl font-bold text-slate-900">{value}</div>
        <div className="text-sm text-slate-500">{label}</div>
      </div>
    </div>
  );
};

export const Loading = ({ label = "Loading…" }) => (
  <div className="flex items-center gap-2 p-10 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" /> {label}</div>
);

export const Skeleton = ({ rows = 3 }) => (
  <div className="space-y-3">{Array.from({ length: rows }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-200/70" />)}</div>
);

export const EmptyState = ({ icon: Icon, title, text, action }) => (
  <div className="card flex flex-col items-center px-6 py-14 text-center">
    {Icon && <Icon size={36} className="mb-3 text-slate-300" />}
    <div className="font-semibold text-slate-800">{title}</div>
    {text && <p className="mt-1 max-w-md text-sm text-slate-500">{text}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const ErrorBox = ({ message, action }) => (
  <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
    {message} {action}
  </div>
);

export const ProgressBar = ({ value }) => (
  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
    <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${value}%` }} />
  </div>
);
