import { createBrowserRouter } from 'react-router';
import { SiteLayout } from '../components/SiteLayout';
import { AuthPage } from '../pages/AuthPage';
import { ActivationPage, CardPage } from '../pages/CardPage';
import { HomePage } from '../pages/HomePage';
import { ErrorPage, LegalPage, SupportPage } from '../pages/InfoPage';

export const router = createBrowserRouter([
  {
    element: <SiteLayout />,
    children: [
      {
        errorElement: <ErrorPage />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'login', element: <AuthPage view="login" /> },
          { path: 'register', element: <AuthPage view="register" /> },
          { path: 'forgot-password', element: <AuthPage view="forgot" /> },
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
