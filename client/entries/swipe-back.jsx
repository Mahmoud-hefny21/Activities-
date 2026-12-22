import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { SwipeBack } from '../components/shared/swipe-back.jsx';

const root = createRoot(document.createDocumentFragment());
flushSync(() => root.render(<SwipeBack />));
