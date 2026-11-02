import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { ToastProvider } from './components/toast';
import { Layout } from './Layout';
import { AppDetailPage } from './pages/AppDetail';
import { AppsPage } from './pages/Apps';
import { HealthPage } from './pages/Health';
import { NotFound, RouteError } from './pages/NotFound';
import { OverviewPage } from './pages/Overview';
import { ResearchPage } from './pages/Research';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans-condensed/500.css';
import '@fontsource/ibm-plex-sans-condensed/600.css';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true },
  },
});

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <OverviewPage /> },
      { path: '/apps', element: <AppsPage /> },
      { path: '/apps/:id/*', element: <AppDetailPage /> },
      { path: '/research', element: <ResearchPage /> },
      { path: '/health', element: <HealthPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
