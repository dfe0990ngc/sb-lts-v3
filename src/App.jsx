import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth, RequireRole } from './auth/guards';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import { RESOURCES } from './lib/resources';

const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Tracker = lazy(() => import('./pages/Tracker'));
const MeasureDetail = lazy(() => import('./pages/MeasureDetail'));
const Documents = lazy(() => import('./pages/Documents'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Users = lazy(() => import('./pages/Users'));
const CrudPage = lazy(() => import('./pages/CrudPage'));
const LiveSession = lazy(() => import('./pages/LiveSession'));
const Settings = lazy(() => import('./pages/Settings'));
const NoticePage = lazy(() => import('./pages/NoticePage'));
const Parts = lazy(() => import('./pages/Parts'));
const Calendar = lazy(() => import('./pages/Calendar'));
const GlobalSearch = lazy(() => import('./pages/GlobalSearch'));

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="sessions/:id/live"
          element={(
            <RequireAuth>
              <RequireRole roles={['administrator', 'secretariat']}>
                <LiveSession />
              </RequireRole>
            </RequireAuth>
          )}
        />
        <Route element={<RequireAuth><Layout /></RequireAuth>}>
          <Route index element={<Dashboard />} />
          <Route path="measures" element={<Tracker key="all" />} />
          <Route path="ordinances" element={<Tracker key="ordinance" type="ordinance" />} />
          <Route path="resolutions" element={<Tracker key="resolution" type="resolution" />} />
          <Route path="measures/:id" element={<MeasureDetail />} />
          <Route path="documents" element={<Documents />} />
          <Route path="search" element={<GlobalSearch />} />
          <Route path="assistant" element={<Assistant />} />
          {RESOURCES.map((r) => <Route key={r.path} path={r.path.slice(1)} element={<RequireRole roles={r.roles.view}><CrudPage key={r.path} cfg={r} /></RequireRole>} />)}
          <Route path="calendar" element={<Calendar />} />
          {RESOURCES.filter((r) => r.parts).map((r) => <Route key={r.path} path={`${r.path.slice(1)}/:id`} element={<RequireRole roles={r.roles.view}><Parts res={r} /></RequireRole>} />)}
          <Route path="sessions/:id/notice" element={<NoticePage />} />
          <Route path="admin/settings" element={<RequireRole roles={['administrator']}><Settings /></RequireRole>} />
          <Route path="admin/users" element={<RequireRole roles={['administrator']}><Users /></RequireRole>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
