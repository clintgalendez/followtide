import type { RouteObject } from 'react-router';
import { Layout } from './components/layout.tsx';
import { LeadDetailPage } from './pages/lead-detail.tsx';
import { ImportLeadsPage } from './pages/lead-import.tsx';
import { NewLeadPage } from './pages/lead-new.tsx';
import { LeadsPage } from './pages/leads-list.tsx';
import { MessagesPage } from './pages/messages.tsx';
import { NotFoundPage, RouteErrorPage } from './pages/not-found.tsx';
import { OverviewPage } from './pages/overview.tsx';
import { SequenceDetailPage } from './pages/sequence-detail.tsx';
import { NewSequencePage } from './pages/sequence-new.tsx';
import { SequencesPage } from './pages/sequences-list.tsx';

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: Layout,
    ErrorBoundary: RouteErrorPage,
    children: [
      { index: true, Component: OverviewPage },
      { path: 'leads', Component: LeadsPage },
      { path: 'leads/new', Component: NewLeadPage },
      { path: 'leads/import', Component: ImportLeadsPage },
      { path: 'leads/:id', Component: LeadDetailPage },
      { path: 'sequences', Component: SequencesPage },
      { path: 'sequences/new', Component: NewSequencePage },
      { path: 'sequences/:id', Component: SequenceDetailPage },
      { path: 'messages', Component: MessagesPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];
