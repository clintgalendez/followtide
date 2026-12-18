import { Navigate, type RouteObject } from 'react-router';
import { Layout } from './components/layout.tsx';
import { LeadDetailPage } from './pages/lead-detail.tsx';
import { ImportLeadsPage } from './pages/lead-import.tsx';
import { NewLeadPage } from './pages/lead-new.tsx';
import { LeadsPage } from './pages/leads-list.tsx';
import { NotFoundPage, RouteErrorPage } from './pages/not-found.tsx';

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: Layout,
    ErrorBoundary: RouteErrorPage,
    children: [
      { index: true, element: <Navigate to="/leads" replace /> },
      { path: 'leads', Component: LeadsPage },
      { path: 'leads/new', Component: NewLeadPage },
      { path: 'leads/import', Component: ImportLeadsPage },
      { path: 'leads/:id', Component: LeadDetailPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];
