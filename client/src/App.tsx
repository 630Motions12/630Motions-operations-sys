import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ProtectedRoute, RoleRoute } from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import DashboardPage from './pages/DashboardPage';
import FeedbackPage from './pages/FeedbackPage';
import PublicFeedbackPage from './pages/PublicFeedbackPage';
import ChecklistsPage from './pages/ChecklistsPage';
import ChecklistEditorPage from './pages/ChecklistEditorPage';
import TasksPage from './pages/TasksPage';
import ProjectsPage from './pages/ProjectsPage';
import ClientsPage from './pages/ClientsPage';
import QuotationsPage from './pages/QuotationsPage';
import InvoicesPage from './pages/InvoicesPage';
import InvoiceDetailPage from './pages/InvoiceDetailPage';
import ReceiptsPage from './pages/ReceiptsPage';
import FinancePage from './pages/FinancePage';
import OverheadsPage from './pages/OverheadsPage';
import InventoryPage from './pages/InventoryPage';
import HiresPage from './pages/HiresPage';
import PeoplePage from './pages/PeoplePage';
import AttendancePage from './pages/AttendancePage';
import LeavePage from './pages/LeavePage';
import PayrollPage from './pages/PayrollPage';
import PayrollRunPage from './pages/PayrollRunPage';
import ReportsPage from './pages/ReportsPage';
import AuditPage from './pages/AuditPage';
import TeamPage from './pages/TeamPage';
import SettingsPage from './pages/SettingsPage';
import ProfilePage from './pages/ProfilePage';
import PrintPage from './pages/PrintPage';
import ReportPrintPage from './pages/ReportPrintPage';
import ChecklistPrintPage from './pages/ChecklistPrintPage';
import ChecklistSummaryPrintPage from './pages/ChecklistSummaryPrintPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/feedback/:token" element={<PublicFeedbackPage />} />

      <Route element={<ProtectedRoute requirePasswordChange={false} />}>
        <Route path="/change-password" element={<ChangePasswordPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route path="/print/invoice/:id" element={<PrintPage kind="invoice" />} />
        <Route path="/print/quotation/:id" element={<PrintPage kind="quotation" />} />
        <Route path="/print/payslip/:runId/:recordId" element={<PrintPage kind="payslip" />} />
        <Route path="/print/checklist/:id" element={<ChecklistPrintPage />} />
        <Route element={<RoleRoute role="manager" />}>
          <Route path="/print/report" element={<ReportPrintPage />} />
          <Route path="/print/checklists" element={<ChecklistSummaryPrintPage />} />
        </Route>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />

          <Route path="checklists" element={<ChecklistsPage />} />
          <Route path="checklists/new" element={<ChecklistEditorPage />} />
          <Route path="checklists/:id" element={<ChecklistEditorPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="clients" element={<ClientsPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="hires" element={<HiresPage />} />
          <Route path="attendance" element={<AttendancePage />} />
          <Route path="leave" element={<LeavePage />} />
          <Route path="profile" element={<ProfilePage />} />

          <Route element={<RoleRoute role="manager" />}>
            <Route path="quotations" element={<QuotationsPage />} />
            <Route path="invoices" element={<InvoicesPage />} />
            <Route path="invoices/:id" element={<InvoiceDetailPage />} />
            <Route path="receipts" element={<ReceiptsPage />} />
            <Route path="finance" element={<FinancePage />} />
            <Route path="overheads" element={<OverheadsPage />} />
            <Route path="payroll" element={<PayrollPage />} />
            <Route path="payroll/:id" element={<PayrollRunPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="feedback" element={<FeedbackPage />} />
          </Route>

          <Route element={<RoleRoute role="admin" />}>
            <Route path="people" element={<PeoplePage />} />
            <Route path="team" element={<TeamPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="audit" element={<AuditPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
