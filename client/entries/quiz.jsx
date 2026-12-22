import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ClubQuiz } from '../components/clubs/club-quiz.jsx';

const root = createRoot(document.createDocumentFragment());
flushSync(() => root.render(<ClubQuiz />));
