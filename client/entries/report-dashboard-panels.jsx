import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ReportDashboardPanels } from '../components/staff/report-dashboard-panels.jsx';

const root = createRoot(document.createDocumentFragment());
flushSync(() => root.render(<ReportDashboardPanels />));
