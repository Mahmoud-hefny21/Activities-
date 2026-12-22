import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { MobileDrawers } from '../components/shared/mobile-drawers.jsx';

const root = createRoot(document.createDocumentFragment());
flushSync(() => root.render(<MobileDrawers />));
