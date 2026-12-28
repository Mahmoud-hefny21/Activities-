// The one design of the approval team (PR, English, Dean, Faculty Advisor, Security, SSO, MIU Events):
// the <head>, the page frame, the sidebar, the banner and the panels they have in common.
// ApprovalPage is the whole page; a dashboard gives it its menu, its panels and its dialogs.
// Its styles are in public/assets/css/staff-dashboard.css. Edit these two files to change all seven.
import { Slot } from '../../lib/slot.js';
import { asset, SiteHead } from './page-head.jsx';
import { MIU_SEAL } from '../../lib/brand.js';

export const approvalBodyProps = { className: 'staff-dashboard approval-dashboard' };

export function StaffHead({ title, ...rest }) {
  return (
    <SiteHead
      title={`${title} · MIU Activities`}
      late={['pages/club-dashboard', 'dashboard-sidebar', 'staff-dashboard', 'number-cards']}
      {...rest}
    />
  );
}

export function ApprovalHead({ styles = [], scripts = [], ...rest }) {
  return (
    <StaffHead
      {...rest}
      scripts={['feed-media', ...scripts]}
      styles={['pages/approval-dashboard', 'modal-controls', 'pages/event-reports', ...styles]}
    />
  );
}

// Same brand row as the club dashboard's sidebar (desktop only; the phone drawer has its own heading).
function StaffBrand({ name, note = 'Approval Dashboard' }) {
  return (
    <div className="president-sidebar-brand" aria-hidden="true">
      <img src={MIU_SEAL} alt="" />
      <span>
        <strong>{name}</strong>
        <small>{note}</small>
      </span>
    </div>
  );
}

// Logo, name, one short line, Home and Back (phones and tablets have those two in the bottom bar and menu).
export function StaffBanner({ title, note }) {
  return (
    <div className="committee-top">
      <span className="staff-banner-line" aria-hidden="true"></span>
      <div className="club-dashboard-identity">
        <span className="club-dashboard-logo">
          <img src={MIU_SEAL} alt="" />
        </span>
        <div>
          <h2 id="committeeTitle">{title}</h2>
          <p className="club-dashboard-subtitle">{note}</p>
          <div className="top-actions">
            <a className="secondary-btn" href="/">
              Home
            </a>{' '}
            <a className="secondary-btn" href="/" data-history-back="">
              Back
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function ApprovalScripts() {
  return (
    <>
      <Slot name="BUNDLE:dashboard-sidebar" />
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <Slot name="BUNDLE:report-dashboard-panels" />
      <Slot name="BUNDLE:staff-overview-card" />
    </>
  );
}

const Unread = ({ name }) => <span className="sidebar-unread-badge" data-unread-badge={name} hidden></span>;

// One line of the sidebar: a link (href) or a button that opens a panel. badge: its unread counter.
export function MenuItem({ panel, badge, active = false, children, ...rest }) {
  const Tag = rest.href ? 'a' : 'button';
  return (
    <Tag
      className={'committee-sidebar-link' + (active ? ' is-active' : '')}
      data-dashboard-panel={panel}
      type={rest.href ? undefined : 'button'}
      {...rest}
    >
      {children}
      {badge && (
        <>
          {' '}
          <Unread name={badge} />
        </>
      )}
    </Tag>
  );
}

// Opens the conversations (chats.jsx), which count what waits by themselves.
const ChatsMenuItem = props => (
  <MenuItem data-open-chats="" {...props}>
    Club messages <span className="sidebar-unread-badge" data-chat-badge="club" hidden></span>
  </MenuItem>
);

// The first lines of every menu.
export function MenuStart({ title = 'DASHBOARD', overview = 'committeeOverviewPanel', requests }) {
  return (
    <>
      <h2>{title}</h2>
      <MenuItem href={'#' + overview} panel={overview} active>
        Overview
      </MenuItem>
      {requests && (
        <MenuItem href="#pendingRequestsSection" panel="pendingRequestsSection" badge="requests">
          {requests}
        </MenuItem>
      )}
    </>
  );
}

// A number card on the Overview; it opens the panel it counts. count: the counter's name, or its own attributes.
export function NumberCard({ label, note, count, panel, ...rest }) {
  const counter = { children: '—', ...(typeof count === 'string' ? { 'data-overview-count': count, 'data-attention': count } : count) };
  return (
    <button className="overview-stat-card" type="button" data-dashboard-panel={panel} {...rest}>
      <span>{label}</span>
      <strong {...counter} />
      <small>{note}</small>
    </button>
  );
}

// What this office approved and may take back: a plain number, because nothing in it waits.
export const RestartCard = ({ note = 'Requests you approved' }) => (
  <NumberCard label="Restart review" note={note} count={{ 'data-overview-count': 'restarts' }} id="overviewRestartsBtn" />
);

export const ChatsCard = props => (
  <NumberCard
    label="Club messages"
    note="Chat with club leaders"
    count={{ 'data-chat-badge': 'club', children: '0' }}
    data-open-chats=""
    {...props}
  />
);

export function OverviewPanel({ id = 'committeeOverviewPanel', columns, after, chats = true, children }) {
  return (
    <section id={id} className="committee-overview-panel">
      <h2>Overview</h2>
      <div className={'committee-overview-stats number-cards' + (columns ? ' overview-grid-' + columns : '')}>
        {children}
        {chats && <ChatsCard />}
      </div>
      {after}
    </section>
  );
}

export function RequestsPanel({ title = 'Pending requests' }) {
  return (
    <section id="pendingRequestsSection" className="committee-requests-section" hidden>
      <h2>{title}</h2>
      <div id="requestsList"></div>
    </section>
  );
}

// Filled by FeedbackReview (client/components/content/student-feedback.jsx).
export function StudentFeedbackPanel() {
  return (
    <section
      id="studentFeedbackPanel"
      className="committee-inline-panel student-feedback-inline-panel"
      hidden
      aria-labelledby="studentFeedbackTitle"
    >
      <header className="student-feedback-inline-header">
        <div>
          <span className="committee-label">STUDENT FEEDBACK</span>
          <h2 id="studentFeedbackTitle">{'Club ratings & MIU results'}</h2>
        </div>
        <button id="refreshStudentFeedbackBtn" className="secondary-btn" type="button">
          Refresh results
        </button>
      </header>
      <div id="studentFeedbackResults" className="feedback-results student-feedback-results" aria-live="polite">
        Loading feedback…
      </div>
    </section>
  );
}

// The page of an approval dashboard. menu: the sidebar's lines; children: the content card; dialogs: what follows it.
export function ApprovalPage({ heading, scope, label, brand, brandNote, menu, dialogs, children }) {
  return (
    <>
      <div id="site-header"></div>
      <main className="app-container committee-dashboard-layout">
        <h1 className="visually-hidden">{heading}</h1>
        <aside className="committee-sidebar" data-unread-scope={scope} aria-label={`${label} navigation`}>
          <StaffBrand name={brand} note={brandNote} />
          {menu}
          <ChatsMenuItem hidden={scope === 'custom'} />
        </aside>{' '}
        {children}
      </main>{' '}
      {dialogs}
      <div data-react-root hidden></div>
      <div id="site-footer"></div>
      <ApprovalScripts />
    </>
  );
}

// The content card of the dashboards that review club requests.
export function ReviewCard({ title, note, children }) {
  return (
    <section id="committee-overview" className="committee-card">
      <StaffBanner title={title} note={note} />
      <p id="sessionMessage"></p> {children}
    </section>
  );
}
