import { Route, Routes } from 'react-router';
import { AppLayout } from './components/app-layout';
import { NotFoundPage } from './components/not-found-page';
import { StatusPage } from './features/status/status-page';

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<StatusPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
