import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CalendarPopup } from '../components/content/calendar-popup.jsx';

const root = createRoot(document.createDocumentFragment());
flushSync(() => root.render(<CalendarPopup />));
