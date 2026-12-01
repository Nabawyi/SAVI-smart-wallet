import { createBrowserRouter } from 'react-router';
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
          { element: <RequireAuth />, children: [{ path: 'verify-email', element: <AccountPage verify /> }] },
          { element: <RequireAuth verified />, children: [{ path: 'dashboard', element: <AccountPage /> }] },
          { element: <RequireAuth verified destination="current" />, children: [
            { path: 'admin', element: <AdminAccessPage />, children: [
              { index: true, element: <AdminOverviewPage /> },
              { path: 'generate', element: <GenerateCardsPage /> },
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
