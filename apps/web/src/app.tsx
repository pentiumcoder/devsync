import { Navigate, Route, Routes } from 'react-router';
import { AppLayout } from './components/app-layout';
import { NotFoundPage } from './components/not-found-page';
import { AccountPage } from './features/account/account-page';
import { AuditLogPage } from './features/audit/audit-log-page';
import { GuestOnly, RequireUser } from './features/auth/auth-guards';
import { LoginPage } from './features/auth/login-page';
import { RegisterPage } from './features/auth/register-page';
import { InvitePage } from './features/members/invite-page';
import { MembersPage } from './features/members/members-page';
import { HomeRedirect } from './features/organizations/home-redirect';
import { NewOrganizationPage } from './features/organizations/new-organization-page';
import {
  OrganizationLayout,
  RequirePermission,
} from './features/organizations/organization-layout';
import { SettingsPage } from './features/organizations/settings-page';
import { UserLayout } from './features/organizations/user-layout';
import { StatusPage } from './features/status/status-page';

export function App() {
  return (
    <Routes>
      <Route element={<RequireUser />}>
        <Route element={<UserLayout />}>
          <Route index element={<HomeRedirect />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="organizations/new" element={<NewOrganizationPage />} />
          <Route path="o/:slug" element={<OrganizationLayout />}>
            <Route index element={<Navigate to="members" replace />} />
            <Route path="members" element={<MembersPage />} />
            <Route element={<RequirePermission permission="audit:read" />}>
              <Route path="audit-log" element={<AuditLogPage />} />
            </Route>
            <Route element={<RequirePermission permission="organization:update" />}>
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Route>
      <Route element={<AppLayout />}>
        <Route element={<GuestOnly />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
        </Route>
        <Route path="invite" element={<InvitePage />} />
        <Route path="status" element={<StatusPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
