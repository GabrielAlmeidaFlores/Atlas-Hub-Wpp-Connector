import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AuthContextProvider } from '@/lib/auth/AuthContext';
import { ConfirmProvider } from '@/components/ui/confirm-dialog';
import { ToastProvider } from '@/components/ui/toast-provider';
import { ApiKeysPage } from '@/pages/ApiKeysPage';
import { ConnectionPage } from '@/pages/ConnectionPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { JobsPage } from '@/pages/JobsPage';
import { WorkerHealthPage } from '@/pages/WorkerHealthPage';
import { EndpointsPage } from '@/pages/EndpointsPage';
import { LoginPage } from '@/pages/LoginPage';
import { QueuePage } from '@/pages/QueuePage';

export function App() {
  return (
    <AuthContextProvider>
      <ConfirmProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<Layout />}>
                <Route index element={<DashboardPage />} />
                <Route path="connection" element={<ConnectionPage />} />
                <Route
                  path="queue"
                  element={
                    <QueuePage
                      endpoint="/admin/queue"
                      title="Fila"
                      description="Mensagens aguardando processamento."
                    />
                  }
                />
                <Route
                  path="dlq"
                  element={
                    <QueuePage
                      endpoint="/admin/dlq"
                      title="DLQ"
                      description="Mensagens que falharam definitivamente."
                    />
                  }
                />
                <Route path="jobs" element={<JobsPage />} />
                <Route path="worker" element={<WorkerHealthPage />} />
                <Route path="endpoints" element={<EndpointsPage />} />
                <Route path="api-keys" element={<ApiKeysPage />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
        <ToastProvider />
      </ConfirmProvider>
    </AuthContextProvider>
  );
}
