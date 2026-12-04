import { createBrowserRouter } from 'react-router';
import { useTranslation } from 'react-i18next';
import { SiteLayout } from '../components/SiteLayout';
import { AuthProvider } from '../auth/AuthContext';
import { AccountPage, RequireAuth } from '../pages/AccountPage';
import { AuthPage } from '../pages/AuthPage';
import { AdminAccessPage } from '../pages/AdminAccessPage';
import { EmailActionPage } from '../pages/EmailActionPage';
import { ActivationPage, CardPage } from '../pages/CardPage';
import { HomePage } from '../pages/HomePage';
import { ErrorPage, LegalPage, SupportPage } from '../pages/InfoPage';
import { AdminOverviewPage, AdminSettingsPage, AdminWalletsPage, AdminWalletDetailsRoute } from '../admin/pages';
import { GenerateCardsPage } from '../admin/GenerateCardsPage';

function DashboardLoading() {
  const { t } = useTranslation();
  return <p className="shell customer-shell" role="status">{t('auth.working')}</p>;
}

export const router = createBrowserRouter([
  {
    element: <AuthProvider><SiteLayout /></AuthProvider>,
    children: [
      {
        errorElement: <ErrorPage />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'login', element: <AuthPage key="login" view="login" /> },
          { path: 'register', element: <AuthPage key="register" view="register" /> },
          { path: 'forgot-password', element: <AuthPage key="forgot" view="forgot" /> },
          { path: 'auth/action', element: <EmailActionPage /> },
          { element: <RequireAuth />, children: [{ path: 'verify-email', element: <AccountPage /> }] },
          { element: <RequireAuth verified destination="current" />, children: [
            { path: 'dashboard', hydrateFallbackElement: <DashboardLoading />,
              lazy: async () => ({ Component: (await import('../dashboard/Dashboard')).DashboardLayout }), children: [
              { index: true, lazy: async () => ({ Component: (await import('../dashboard/Dashboard')).DashboardOverview }) },
              { path: 'wallets', lazy: async () => ({ Component: (await import('../dashboard/Dashboard')).DashboardWallets }) },
              { path: 'wallets/:id', lazy: async () => ({ Component: (await import('../dashboard/Dashboard')).DashboardWalletDetails }) },
              { path: 'profile', lazy: async () => ({ Component: (await import('../dashboard/ProfileEditor')).PersonalEditorPage }) },
              { path: 'recovery', lazy: async () => ({ Component: (await import('../dashboard/ProfileEditor')).RecoveryEditorPage }) },
              { path: 'preview', lazy: async () => ({ Component: (await import('../dashboard/ProfilePreview')).ProfilePreviewPage }) },
              { path: 'settings', lazy: async () => ({ Component: (await import('../dashboard/Dashboard')).DashboardSettings }) },
            ] },
          ] },
          { element: <RequireAuth verified destination="current" />, children: [
            { path: 'admin', element: <AdminAccessPage />, hydrateFallbackElement: <DashboardLoading />, children: [
              { index: true, element: <AdminOverviewPage /> },
              { path: 'generate', element: <GenerateCardsPage /> },
              { path: 'orders', lazy: async () => ({ Component: (await import('../admin/Orders')).OrdersPage }) },
              { path: 'activation', lazy: async () => ({ Component: (await import('../admin/Orders')).ActivationPage }) },
              { path: 'orders/:id', lazy: async () => ({ Component: (await import('../admin/OrderDetails')).OrderDetailsRoute }) },
              { path: 'wallets', element: <AdminWalletsPage /> },
              { path: 'wallets/:id', element: <AdminWalletDetailsRoute /> },
              { path: 'settings', element: <AdminSettingsPage /> },
            ] },
          ] },
          { path: 'c/:id', element: <CardPage /> },
          { path: 'activate/:id', element: <ActivationPage /> },
          { path: 'support', element: <SupportPage /> },
          { path: 'privacy', element: <LegalPage document="privacy" /> },
          { path: 'terms', element: <LegalPage document="terms" /> },
          { path: '*', element: <ErrorPage missing /> },
        ],
      },
    ],
  },
]);
