import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { DashboardSidebar } from '../components/shared/dashboard-sidebar.jsx';

const root = createRoot(document.createDocumentFragment());
flushSync(() => root.render(<DashboardSidebar />));
