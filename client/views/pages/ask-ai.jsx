// The page at /pages/ask-ai.html, served by Express (services/platform/react-pages.js) from this file.
import { Fragment, useEffect, useRef, useState } from 'react';
import { asset, AppIcons, CoreScripts, FontNoscript, FontPreconnect, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <meta name="description" content="Ask questions about MIU student clubs, events, announcements, and applications." />
      <title>{"Ask AI · MIU Activities"}</title>
      <FontPreconnect />
      <FontPreload weights="400;500;600;700;800" />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript weights="400;500;600;700;800" />
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/ask-ai.css')} />
      <AppIcons />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div className="page-shell">
        <div id="site-header"></div>
        {' '}
        <main className="app-container ask-ai-page" data-react-root></main>
      </div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>.
const GREETING = 'Hi! I can help you explore the clubs website. Ask me about joining a club, upcoming events, recent announcements, or finding an application.';
const SUGGESTIONS = [
  ['Which clubs are open to join?', 'Which clubs can I join?'],
  ['What events are happening this week?', 'Events this week'],
  ['How do I find my submitted application?', 'Find my application'],
  ['What announcements were published recently?', 'Recent announcements']
];
const safePath = value => typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/pages/help.html';
let nextId = 1;
const greeting = () => ({ id: nextId++, role: 'assistant', text: GREETING });

function Message({ message, onRetry }) {
  const { role, text, meta, notice, sources, retry, typing } = message;
  if (typing) {
    return (
      <article className="ask-message assistant-message" aria-label="Assistant is responding">
        <span className="message-avatar" aria-hidden="true">✦</span>
        <div className="message-body"><p className="message-meta">Thinking</p><span className="ask-ai-typing" aria-hidden="true"><span></span><span></span><span></span></span></div>
      </article>
    );
  }
  const user = role === 'user';
  return (
    <article className={'ask-message ' + (user ? 'user-message' : 'assistant-message')}>
      {!user && <span className="message-avatar" aria-hidden="true">✦</span>}
      <div className="message-body">
        {!user && meta && <p className="message-meta">{meta}</p>}
        <p>{text}</p>
        {notice && <p className="message-notice">{notice}</p>}
        {Array.isArray(sources) && sources.length > 0 && (
          <nav className="message-sources" aria-label="Related pages">
            {sources.slice(0, 5).map((source, index) => <a key={index} href={safePath(source.url)}>{source.label || 'Related page'}</a>)}
          </nav>
        )}
        {retry && <button type="button" className="message-retry" onClick={onRetry}>Try again</button>}
      </div>
    </article>
  );
}

export function App() {
  const [mode, setMode] = useState('Checking answer mode…');
  const [messages, setMessages] = useState(() => [greeting()]);
  const [pending, setPending] = useState(false);
  const [hasConversation, setHasConversation] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [question, setQuestion] = useState('');
  const state = useRef({ previous: [], lastFailed: '', pending: false });
  const logRef = useRef(null);
  const inputRef = useRef(null);
  const formRef = useRef(null);
  const focusAfter = useRef(false);

  useEffect(() => {
    fetch('/api/ask-ai/status', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(status => setMode(status?.aiConfigured ? 'AI assisted · published site data' : 'Website data mode · no API key needed'))
      .catch(() => setMode('Website data mode'));
  }, []);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [messages]);
  useEffect(() => { if (focusAfter.current && !pending) { focusAfter.current = false; inputRef.current?.focus(); } });

  const add = (...items) => setMessages(list => [...list.filter(item => !item.typing), ...items.map(item => ({ id: nextId++, ...item }))]);

  async function sendQuestion(value, addToChat = true) {
    value = String(value || '').trim();
    if (!value || state.current.pending) return;
    const context = state.current.previous.slice(-6);
    if (addToChat) {
      setHasConversation(true);
      add({ role: 'user', text: value });
      state.current.previous = [...state.current.previous, value].slice(-6);
    }
    state.current.lastFailed = value;
    state.current.pending = true;
    setPending(true);
    setShowSuggestions(false);
    add({ typing: true });
    try {
      const response = await fetch('/api/ask-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: value, context })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        add({ role: 'assistant', text: result.message || 'I could not send that question right now. Please try again.', retry: true });
      } else {
        setMode(result.mode === 'ai' ? 'AI assisted · published site data' : 'Website data mode');
        add({ role: 'assistant', text: result.answer || 'I could not find a verified answer in the published website information.',
          meta: result.mode === 'ai' ? 'AI answer' : 'Website data answer', notice: result.notice, sources: result.sources });
      }
    } catch {
      add({ role: 'assistant', text: 'I could not connect just now. Check your connection and try again.', retry: true });
    } finally {
      state.current.pending = false;
      focusAfter.current = true;
      setPending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const value = question;
    setQuestion('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    sendQuestion(value);
  }

  function clearChat() {
    if (state.current.pending) return;
    state.current.previous = [];
    state.current.lastFailed = '';
    setHasConversation(false);
    setMessages([greeting()]);
    setShowSuggestions(true);
    inputRef.current?.focus();
  }

  return (
    <>
      <header className="ask-ai-heading">
        <span className="ask-ai-mark" aria-hidden="true">✦</span>{' '}
        <div>
          <p className="ask-ai-eyebrow">YOUR CLUBS, MADE EASIER</p>{' '}
          <h1>Ask AI</h1>{' '}
          <p>Ask about clubs, events, announcements, and how to use the website.</p>
        </div>
      </header>{' '}
      <section className="ask-ai-card" aria-label="Ask AI chat">
        <div className="ask-ai-card-head">
          <div className="ask-ai-assistant-id">
            <span className="ask-ai-avatar" aria-hidden="true">✦</span>
            <span><strong>Club assistant</strong><small id="askAiMode">{mode}</small></span>
          </div>{' '}
          <button id="clearChatButton" className="ask-ai-clear" type="button" disabled={pending || !hasConversation} onClick={clearChat}>New chat</button>
        </div>{' '}
        <div id="askAiMessages" className="ask-ai-messages" role="log" aria-live="polite" aria-relevant="additions text" ref={logRef}>
          {messages.map(message => <Message key={message.id} message={message} onRetry={() => sendQuestion(state.current.lastFailed, false)} />)}
        </div>{' '}
        <div id="askAiSuggestions" className="ask-ai-suggestions" aria-label="Suggested questions" hidden={!showSuggestions}>
          {SUGGESTIONS.map(([ask, label], index) => <Fragment key={ask}>{index > 0 && ' '}<button type="button" data-question={ask} onClick={() => sendQuestion(ask)}>{label}</button></Fragment>)}
        </div>{' '}
        <form id="askAiForm" className="ask-ai-form" ref={formRef} onSubmit={submit}>
          <label className="visually-hidden" htmlFor="askAiInput">Your question</label>{' '}
          <textarea id="askAiInput" name="message" rows="1" maxLength="1000" placeholder="Ask a question about clubs, events, or applications…" required
            ref={inputRef} value={question} disabled={pending}
            onChange={event => {
              setQuestion(event.target.value);
              event.target.style.height = 'auto';
              event.target.style.height = `${Math.min(event.target.scrollHeight, 132)}px`;
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                formRef.current.requestSubmit();
              }
            }} />{' '}
          <button id="askAiSend" className="primary-btn ask-ai-send" type="submit" aria-label="Send question" disabled={pending}>
            <span>Send</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m22 2-7 20-4-9-9-4Z"></path>
              <path d="M22 2 11 13"></path>
            </svg>
          </button>
        </form>{' '}
        <p className="ask-ai-disclaimer">
          Answers use published club information. When AI mode is enabled, your question and selected public snippets are sent to OpenAI. Chat history is not saved by this site. Don’t share passwords or private application details.{' '}
          <a href="/pages/privacy-policy.html">Privacy Policy</a>
        </p>
      </section>
    </>
  );
}
