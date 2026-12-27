// The page at /pages/club-content.html, served by Express (services/platform/react-pages.js) from this file.
import { ContentStudio, StudioHead } from '../../components/content/content-studio.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <StudioHead title="Club Content Studio" styles={['pages/club-content']} />;

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>. The studio hub lists every content type.
const MODULE_CARDS = [
  [
    'event-form',
    'Upcoming event',
    <>
      <rect x="3" y="4" width="18" height="17" rx="2"></rect>
      <path d="M8 2v4M16 2v4M3 10h18"></path>
    </>
  ],
  [
    'feed-form',
    'Latest Feed',
    <>
      <rect x="3" y="3" width="18" height="18" rx="2"></rect>
      <rect x="7" y="7" width="5" height="5" rx="1"></rect>
      <path d="M15 8h2M15 11h2M7 16h10"></path>
    </>
  ],
  [
    'sponsor-form',
    'Upcoming sponsor',
    <polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"></polygon>
  ],
  [
    'booth-form',
    'Booth opening soon',
    <>
      <path d="M3 10h18l-2-6H5l-2 6Z"></path>
      <path d="M4 10v10h16V10M9 20v-6h6v6"></path>
    </>
  ]
];
const YEAR_PLAN_ICON = (
  <>
    <path d="M9 6h11M9 12h11M9 18h11"></path>
    <path d="m3 6 1.2 1.2L6.5 5M3 12l1.2 1.2 2.3-2.2M3 18l1.2 1.2 2.3-2.2"></path>
  </>
);

// Only the kinds of content this person may create; no list means all of them.
const allowed = (types, file) => !types || types.includes(file.replace('-form', ''));

export function App() {
  return (
    <ContentStudio
      pageTitle="Content Studio"
      label="CLUB CONTENT"
      listTitle="Your content"
      summary
      panels={(role, { types, permissions }) => (
        <>
          <div className={'panel' + (role === 'head' ? ' hidden' : '')}>
            <h2>Create content</h2>
            <div className="module-cards">
              {MODULE_CARDS.filter(([file]) => allowed(types, file)).map(([file, title, icon]) => (
                <a key={file} className="module-card" href={`/pages/${file}.html`}>
                  <svg
                    className="module-card-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    {icon}
                  </svg>
                  <strong>{title}</strong>
                </a>
              ))}
              {(role === 'president' || permissions?.includes('events')) && (
                <a className="module-card" href="/pages/year-plan.html">
                  <svg
                    className="module-card-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    {YEAR_PLAN_ICON}
                  </svg>
                  <strong>Year plan</strong>
                </a>
              )}
            </div>
          </div>
        </>
      )}
    />
  );
}
