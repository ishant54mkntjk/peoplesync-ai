import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import HRDashboard from "./pages/HRDashboard";
import HRMeetings from "./pages/HRMeetings";
import CreateMeeting from "./pages/CreateMeeting";
import MeetingReview from "./pages/MeetingReview";
import Acknowledgements, { AcknowledgementDetails } from "./pages/Acknowledgements";
import EmployeeDashboard from "./pages/EmployeeDashboard";
import EmployeeMeetings from "./pages/EmployeeMeetings";
import MeetingDetails from "./pages/MeetingDetails";
import { useAuth } from "./context/AuthContext";

function Home() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={!user ? "/login" : user.role === "hr" ? "/hr" : "/app"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute role="hr" />}>
        <Route element={<Layout />}>
          <Route path="/hr" element={<HRDashboard />} />
          <Route path="/hr/meetings" element={<HRMeetings />} />
          <Route path="/hr/meetings/new" element={<CreateMeeting />} />
          <Route path="/hr/meetings/:id" element={<MeetingReview />} />
          <Route path="/hr/acknowledgements" element={<Acknowledgements />} />
          <Route path="/hr/acknowledgements/:id" element={<AcknowledgementDetails />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute role="employee" />}>
        <Route element={<Layout />}>
          <Route path="/app" element={<EmployeeDashboard />} />
          <Route path="/app/meetings" element={<EmployeeMeetings key="all" />} />
          <Route path="/app/acknowledged" element={<EmployeeMeetings key="ack" onlyAcknowledged />} />
          <Route path="/app/meetings/:id" element={<MeetingDetails />} />
        </Route>
      </Route>
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
