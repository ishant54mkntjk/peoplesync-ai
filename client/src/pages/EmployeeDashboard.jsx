import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Inbox, Clock, BadgeCheck } from "lucide-react";
import { api } from "../services/api";
import { PageHeader, StatCard, Skeleton, EmptyState, ErrorBox } from "../components/Common";
import MeetingCard from "../components/MeetingCard";

export default function EmployeeDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api.get("/employee/dashboard").then(setData).catch((e) => setError(e.message)); }, []);
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Skeleton rows={4} />;
  const { user, totals, recent } = data;
  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} subtitle={`${user.name} · ${user.department}`} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Meeting updates" value={totals.total} icon={Inbox} />
        <StatCard label="To acknowledge" value={totals.pending} icon={Clock} tone="amber" />
        <StatCard label="Acknowledged" value={totals.acknowledged} icon={BadgeCheck} tone="emerald" />
      </div>
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Recent meeting updates</h2><Link to="/app/meetings" className="text-sm font-medium text-indigo-600">View all</Link></div>
      {recent.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{recent.map((m) => <MeetingCard key={m.id} meeting={m} />)}</div>
        : <EmptyState icon={Inbox} title="No meeting updates yet" text={`Meetings HR publishes to ${user.department} or company-wide will appear here.`} />}
    </>
  );
}
