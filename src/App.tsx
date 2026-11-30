import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { RequireAuth } from '@/components/auth/RouteGuards';
import { LiveEventNotifications } from '@/components/domain/LiveEventNotifications';
import { SiteNoticeNotifications } from '@/components/domain/SiteNoticeNotifications';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { LoadingScreen } from '@/components/ui/Feedback';

// Pages are loaded on demand; the shells and guards stay in the initial bundle.
const HomePage = lazy(() => import('@/pages/public/HomePage').then((m) => ({ default: m.HomePage })));
const TournamentsPage = lazy(() => import('@/pages/public/TournamentsPage').then((m) => ({ default: m.TournamentsPage })));
const TournamentDetailPage = lazy(() => import('@/pages/public/TournamentDetailPage').then((m) => ({ default: m.TournamentDetailPage })));
const RegisterPage = lazy(() => import('@/pages/public/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const PlayerDashboardPage = lazy(() => import('@/pages/public/PlayerDashboardPage').then((m) => ({ default: m.PlayerDashboardPage })));
const RegistrationConfirmationPage = lazy(() => import('@/pages/public/RegistrationConfirmationPage').then((m) => ({ default: m.RegistrationConfirmationPage })));
const StatusLookupPage = lazy(() => import('@/pages/public/StatusLookupPage').then((m) => ({ default: m.StatusLookupPage })));
const LiveMatchesPage = lazy(() => import('@/pages/public/LiveMatchesPage').then((m) => ({ default: m.LiveMatchesPage })));
const AboutPage = lazy(() => import('@/pages/public/AboutPage').then((m) => ({ default: m.AboutPage })));
const LoginPage = lazy(() => import('@/pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const SignupPage = lazy(() => import('@/pages/auth/SignupPage').then((m) => ({ default: m.SignupPage })));
const PlayerSignupPage = lazy(() => import('@/pages/auth/PlayerSignupPage').then((m) => ({ default: m.PlayerSignupPage })));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const InviteAcceptancePage = lazy(() => import('@/pages/auth/InviteAcceptancePage').then((m) => ({ default: m.InviteAcceptancePage })));
const PendingApprovalPage = lazy(() => import('@/pages/auth/PendingApprovalPage').then((m) => ({ default: m.PendingApprovalPage })));
const AdminDashboardPage = lazy(() => import('@/pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const UsersPage = lazy(() => import('@/pages/admin/UsersPage').then((m) => ({ default: m.UsersPage })));
const InvitationsPage = lazy(() => import('@/pages/admin/InvitationsPage').then((m) => ({ default: m.InvitationsPage })));
const TournamentsAdminPage = lazy(() => import('@/pages/admin/TournamentsAdminPage').then((m) => ({ default: m.TournamentsAdminPage })));
const RegistrationsAdminPage = lazy(() => import('@/pages/admin/RegistrationsAdminPage').then((m) => ({ default: m.RegistrationsAdminPage })));
const OrganizerDeskPage = lazy(() => import('@/pages/admin/OrganizerDeskPage').then((m) => ({ default: m.OrganizerDeskPage })));
const AreasPage = lazy(() => import('@/pages/admin/AreasPage').then((m) => ({ default: m.AreasPage })));
const OrganizersPage = lazy(() => import('@/pages/admin/OrganizersPage').then((m) => ({ default: m.OrganizersPage })));
const PaymentsPage = lazy(() => import('@/pages/admin/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const RevenuePage = lazy(() => import('@/pages/admin/RevenuePage').then((m) => ({ default: m.RevenuePage })));
const TeamsPage = lazy(() => import('@/pages/admin/TeamsPage').then((m) => ({ default: m.TeamsPage })));
const PlayersPage = lazy(() => import('@/pages/admin/PlayersPage').then((m) => ({ default: m.PlayersPage })));
const FixturesPage = lazy(() => import('@/pages/admin/FixturesPage').then((m) => ({ default: m.FixturesPage })));
const FixtureBuilderPage = lazy(() => import('@/pages/admin/FixtureBuilderPage').then((m) => ({ default: m.FixtureBuilderPage })));
const MatchesPage = lazy(() => import('@/pages/admin/MatchesPage').then((m) => ({ default: m.MatchesPage })));
const MatchControlPage = lazy(() => import('@/pages/admin/MatchControlPage').then((m) => ({ default: m.MatchControlPage })));
const AnnouncementsPage = lazy(() => import('@/pages/admin/AnnouncementsPage').then((m) => ({ default: m.AnnouncementsPage })));
const ContentPage = lazy(() => import('@/pages/admin/ContentPage').then((m) => ({ default: m.ContentPage })));
const AuditPage = lazy(() => import('@/pages/admin/AuditPage').then((m) => ({ default: m.AuditPage })));
const SettingsPage = lazy(() => import('@/pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const ProfilePage = lazy(() => import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const MyAccessPage = lazy(() => import('@/pages/MyAccessPage').then((m) => ({ default: m.MyAccessPage })));
const ForbiddenPage = lazy(() => import('@/pages/errors/ForbiddenPage').then((m) => ({ default: m.ForbiddenPage })));
const NotFoundPage = lazy(() => import('@/pages/errors/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <LiveEventNotifications />
      <SiteNoticeNotifications />
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          {/* Public site */}
          <Route element={<PublicLayout />}>
            <Route index element={<HomePage />} />
            <Route path="tournaments" element={<TournamentsPage />} />
            <Route path="tournaments/:id" element={<TournamentDetailPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="register/:tournamentId" element={<RegisterPage />} />
            <Route path="status" element={<StatusLookupPage />} />
            <Route path="dashboard" element={<RequireAuth><PlayerDashboardPage /></RequireAuth>} />
            <Route path="registration/:id" element={<RequireAuth><RegistrationConfirmationPage /></RequireAuth>} />
            <Route path="live" element={<LiveMatchesPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
            <Route path="my-access" element={<RequireAuth><MyAccessPage /></RequireAuth>} />
            <Route path="forbidden" element={<ForbiddenPage />} />
          </Route>

          {/* Authentication */}
          <Route path="login" element={<LoginPage />} />
          <Route path="signup" element={<SignupPage />} />
          <Route path="join" element={<PlayerSignupPage />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="invite" element={<InviteAcceptancePage />} />
          <Route path="pending" element={<PendingApprovalPage />} />

          {/* Admin console — client guards control navigation; Postgres RLS enforces on the server. */}
          <Route
            path="admin"
            element={
              <RequireAuth permission="admin.access">
                <AdminLayout />
              </RequireAuth>
            }
          >
            <Route index element={<AdminDashboardPage />} />
            <Route path="tournaments" element={<RequireAuth permission="tournaments.view"><TournamentsAdminPage /></RequireAuth>} />
            <Route path="registrations" element={<RequireAuth permission="registrations.view"><RegistrationsAdminPage /></RequireAuth>} />
            <Route path="organizer-desk" element={<RequireAuth permission="organizer.access"><OrganizerDeskPage /></RequireAuth>} />
            <Route path="areas" element={<RequireAuth permission="areas.view"><AreasPage /></RequireAuth>} />
            <Route path="organizers" element={<RequireAuth permission="organizers.view"><OrganizersPage /></RequireAuth>} />
            <Route path="payments" element={<RequireAuth permission="payments.view"><PaymentsPage /></RequireAuth>} />
            <Route path="revenue" element={<RequireAuth permission="revenue.view"><RevenuePage /></RequireAuth>} />
            <Route path="teams" element={<RequireAuth permission="teams.view"><TeamsPage /></RequireAuth>} />
            <Route path="players" element={<RequireAuth permission="players.view"><PlayersPage /></RequireAuth>} />
            <Route path="fixtures" element={<RequireAuth permission="fixtures.view"><FixturesPage /></RequireAuth>} />
            <Route path="fixture-builder" element={<RequireAuth permission="fixtures.view"><FixtureBuilderPage /></RequireAuth>} />
            <Route path="matches" element={<RequireAuth permission="matches.view"><MatchesPage /></RequireAuth>} />
            <Route path="matches/:id/control" element={<RequireAuth permission="matches.operate"><MatchControlPage /></RequireAuth>} />
            <Route path="announcements" element={<RequireAuth permission="announcements.view"><AnnouncementsPage /></RequireAuth>} />
            <Route path="content" element={<RequireAuth permission="content.view"><ContentPage /></RequireAuth>} />
            <Route path="users" element={<RequireAuth permission="users.view"><UsersPage /></RequireAuth>} />
            <Route path="invitations" element={<RequireAuth permission="invitations.view"><InvitationsPage /></RequireAuth>} />
            <Route path="audit" element={<RequireAuth permission="audit.view"><AuditPage /></RequireAuth>} />
            <Route path="settings" element={<RequireAuth permission="settings.view"><SettingsPage /></RequireAuth>} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
