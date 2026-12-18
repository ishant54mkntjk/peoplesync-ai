import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LayoutDashboard, FileText, PlusCircle, CheckSquare, LogOut, Inbox, BadgeCheck, Sparkles, Menu, X } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";

const NAV = {
  hr: [
    { to: "/hr", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/hr/meetings", label: "Meetings", icon: FileText, end: true },
    { to: "/hr/meetings/new", label: "Create Meeting", icon: PlusCircle },
    { to: "/hr/acknowledgements", label: "Acknowledgements", icon: CheckSquare },
  ],
  employee: [
    { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/app/meetings", label: "Meeting Updates", icon: Inbox },
    { to: "/app/acknowledged", label: "Acknowledged", icon: BadgeCheck },
  ],
};

export function Sidebar({ onNavigate }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <aside className="flex h-full w-64 flex-col bg-slate-900 text-slate-300">
      <div className="flex items-center gap-2 px-5 py-5 text-white">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600"><Sparkles size={18} /></div>
        <div>
          <div className="font-bold leading-tight">PeopleSync AI</div>
          <div className="text-xs text-slate-400">Meeting intelligence</div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {NAV[user.role].map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} onClick={onNavigate}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? "bg-indigo-600 text-white" : "hover:bg-slate-800 hover:text-white"}`}>
            <Icon size={18} /> {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-800 p-4">
        <div className="text-sm font-semibold text-white">{user.name}</div>
        <div className="mb-3 text-xs text-slate-400">{user.role === "hr" ? "HR Administrator" : user.department}</div>
        <button onClick={async () => { await logout(); navigate("/login"); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-800 hover:text-white">
          <LogOut size={16} /> Logout
        </button>
      </div>
    </aside>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen">
      <div className="sticky top-0 hidden h-screen lg:block"><Sidebar /></div>
      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <Sidebar onNavigate={() => setOpen(false)} />
          <button aria-label="Close menu" className="flex-1 bg-black/40" onClick={() => setOpen(false)}><X className="ml-auto mr-4 text-white" /></button>
        </div>
      )}
      <main className="min-w-0 flex-1">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button aria-label="Open menu" onClick={() => setOpen(true)}><Menu /></button>
          <span className="font-bold">PeopleSync AI</span>
        </div>
        <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8"><Outlet /></div>
      </main>
    </div>
  );
}
