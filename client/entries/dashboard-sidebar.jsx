import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Chats } from '../components/shared/chats.jsx';
import { DashboardSidebar } from '../components/shared/dashboard-sidebar.jsx';

const root = createRoot(document.createDocumentFragment());
flushSync(() =>
  root.render(
    <>
      <DashboardSidebar />
      <Chats />
    </>
  )
);
