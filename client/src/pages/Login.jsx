import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Sparkles, Loader2, FileText, ShieldCheck, CheckSquare } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const DEMO = [
  ["HR Administrator", "hr@peoplesync.demo"],
  ["Engineering", "aarav@peoplesync.demo"],
  ["Engineering", "neha@peoplesync.demo"],
  ["Product", "kabir@peoplesync.demo"],
  ["Marketing", "simran@peoplesync.demo"],
];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={user.role === "hr" ? "/hr" : "/app"} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const u = await login(email, password);
      navigate(u.role === "hr" ? "/hr" : "/app");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-slate-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-2 text-lg font-bold"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600"><Sparkles size={20} /></div> PeopleSync AI</div>
        <div>
          <h1 className="text-3xl font-bold leading-tight">Turn meeting presentations into knowledge every employee can act on.</h1>
          <ul className="mt-8 space-y-4 text-slate-300">
            <li className="flex gap-3"><FileText className="shrink-0 text-indigo-400" /> AI-generated summaries, decisions and action items with page references</li>
            <li className="flex gap-3"><ShieldCheck className="shrink-0 text-indigo-400" /> HR reviews every insight before it is published to a department</li>
            <li className="flex gap-3"><CheckSquare className="shrink-0 text-indigo-400" /> Employees acknowledge updates and HR tracks coverage</li>
          </ul>
        </div>
        <p className="text-xs text-slate-500">Prototype with fictional demo data.</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-bold text-slate-900">Sign in</h2>
          <p className="mb-6 mt-1 text-sm text-slate-500">Use your PeopleSync account.</p>
          <form onSubmit={submit} className="space-y-4">
            <div><label className="label" htmlFor="email">Email</label><input id="email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            <div><label className="label" htmlFor="password">Password</label><input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
            {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
            <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Sign in</button>
          </form>
          <div className="mt-8 rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-2 text-xs font-semibold uppercase text-slate-500">Demo accounts · password Demo@1234</div>
            {DEMO.map(([role, mail]) => (
              <button key={mail} type="button" onClick={() => { setEmail(mail); setPassword("Demo@1234"); }} className="flex w-full cursor-pointer justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">
                <span className="text-slate-700">{mail}</span><span className="text-xs text-slate-400">{role}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
