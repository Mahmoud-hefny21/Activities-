import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { InstallWelcome } from '../components/shared/install-welcome.jsx';

const root = createRoot(document.createDocumentFragment());
flushSync(() => root.render(<InstallWelcome />));
