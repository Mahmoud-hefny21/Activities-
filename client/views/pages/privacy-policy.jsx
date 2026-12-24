// The page at /pages/privacy-policy.html, served by Express (services/platform/react-pages.js) from this file.
// Every number and name here is what the code does today: change it here when the code changes (cookies and sessions in
// server.js, outside services in services/security/http-security.js), and change UPDATED too.
import { asset, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

const UPDATED = 'December 24, 2026';

export const Head = () => (
  <SiteHead title="Privacy Policy · MIU Activities" features={false}
    meta={<meta name="description" content="What MIU Activities keeps about you, why, who can see it, and your choices." />}
    styles={['pages/privacy-policy', 'modal-controls']} />
);

const SHORT = [
  ['We keep what clubs and events need', 'Your account, applications, registrations and attendance, plus basic visit statistics.'],
  ['We do not sell it', 'There are no ads and no advertising trackers on this website.'],
  ['Only the right people see it', 'Your clubs, the organizers of your events, and the university staff who review them.'],
  ['You can ask', 'See, correct or delete your information by contacting the university.']
];

const COLLECTED = [
  ['Your account', 'Name, MIU email, university ID, major, phone and photo if you add them, and your last sign-in. With Google we receive your name, email and Google account ID, never your Google password.'],
  ['Club applications', 'Your details, the club and committee, interview time, answers and photo, and the club’s rating, interview notes and decision.'],
  ['Events and attendance', 'Registrations, the events you opened, check-in and check-out times, your role in the event, and a scrambled code of the browser you checked in from.'],
  ['What you post', 'Likes, comments, saved items, club ratings, poll answers and club quiz results.'],
  ['Club and speaker requests', 'What clubs and speakers send for approval, such as contact details, biographies, CVs and files, with the reviewers’ comments.'],
  ['Graduates', 'Graduation date, past club roles and issued certificates. The university’s own system may tell us who graduated.'],
  ['Visits', 'Device type, browser, first and last visit, and the account if you are signed in. Your IP address is shown to administrators while you are online.'],
  ['Security', 'Failed sign-ins, password reset requests, and a record of important staff actions, which may include their IP address.']
];

const USES = [
  'Sign you in and fill in your forms',
  'Review applications and manage club membership',
  'Register you for events, record attendance and issue certificates',
  'Send you notifications and important emails',
  'Publish club news and events after approval',
  'Understand how the website is used, and keep it safe'
];

const VIEWERS = [
  ['Everyone', 'Published clubs, events and posts, and the number of members in each club. Member lists are not public.'],
  ['Signed-in users', 'Your name, photo and text on the comments you write.'],
  ['Your clubs', 'The president, vice president and committee heads see applications and members, each according to their role.'],
  ['Event organizers', 'Registrations and attendance. When several clubs run an event together, each of them sees its attendance.'],
  ['University staff', 'Faculty Advisors, PR, Security, SSO, the Dean and other reviewers see what their work needs. Administrators have wider access.'],
  ['Club ratings', 'Administrators, PR and the Dean see your rating with your email.']
];

const SERVICES = [
  ['Google', 'Sign-in and fonts', 'Your Google sign-in; your IP address when fonts load'],
  ['Cloudinary', 'Photos, videos and files', 'What you upload'],
  ['OneSignal', 'Notifications, if you allow them', 'Your device’s subscription, an account ID and the message'],
  ['OpenAI', 'Ask AI, when it is on', 'Your question, your recent questions in that chat, and public club information'],
  ['jsDelivr', 'Drawing QR codes', 'Your IP address when a page with a QR code loads'],
  ['Email, hosting and database', 'Running the website', 'The information needed to send, store and show it']
];

const COOKIES = [
  ['Student sign-in', 'Keeps you signed in', 'Up to 400 days'],
  ['Club, staff and admin sign-in', 'Keeps the dashboard open', '30 days, renewed while in use'],
  ['Google sign-in', 'Protects the sign-in step', '10 minutes'],
  ['Attendance scan', 'Confirms you scanned the code', '3 minutes'],
  ['Attendance device', 'Stops repeated check-ins from one browser', '1 year'],
  ['Visitor', 'Counts visits', '1 year']
];

const KEPT = [
  ['IP address of online visitors', 'Expires 6 minutes after your last activity'],
  ['Password reset links', '20 minutes'],
  ['Link between your account and your attendance phone', '30 days after it was last used'],
  ['Visit statistics', 'No automatic end date'],
  ['Accounts, applications, attendance and certificates', 'Kept as university activity records, with no automatic end date']
];

const CHOICES = [
  ['Profile', <>Update your details when you fill in a form. Change or remove your photo from your account menu.</>],
  ['Applications', <>Edit or delete a pending one in <a href="/pages/applicant-login.html">My Forms</a> until interviews start.</>],
  ['Events', <>Cancel a registration from the event’s page before it starts.</>],
  ['Comments and saved items', <>Edit or delete your comments, and remove saved items, at any time.</>],
  ['Notifications', <>Turn them off in the website or in your browser.</>],
  ['Sign out', <>Signing out as a student ends your session on every device.</>],
  ['Everything else', <>You cannot download your data or delete your account by yourself yet. <a href="#contact">Contact us</a> and ask.</>]
];

// Name and explanation, one under the other on phones.
const Pairs = ({ rows }) => (
  <dl className="privacy-pairs">
    {rows.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
  </dl>
);

const Table = ({ head, rows }) => (
  <table className="privacy-table">
    <thead><tr>{head.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
    <tbody>
      {rows.map(([name, ...cells]) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          {cells.map((cell, index) => <td key={index} data-label={head[index + 1]}>{cell}</td>)}
        </tr>
      ))}
    </tbody>
  </table>
);

const SECTIONS = [
  ['information', 'What we collect', <>
    <Pairs rows={COLLECTED} />
    <p>Please do not add sensitive information, such as health details, unless a form asks for it.</p>
  </>],
  ['use', 'Why we use it', <ul>{USES.map(item => <li key={item}>{item}</li>)}</ul>],
  ['sharing', 'Who can see it', <>
    <Pairs rows={VIEWERS} />
    <p>We may also share information when the law requires it.</p>
  </>],
  ['services', 'Services we use', <>
    <Table head={['Service', 'For', 'What it receives']} rows={SERVICES} />
    <p>These companies follow their own privacy policies and may process information outside Egypt. This website does not save your Ask AI chats.</p>
  </>],
  ['cookies', 'Cookies', <>
    <Table head={['Cookie', 'Why', 'Lasts']} rows={COOKIES} />
    <p>Your browser also remembers small things on your device, such as the dark theme, saved items and the access codes of your forms. Clearing the website’s data removes them.</p>
  </>],
  ['storage', 'How long we keep it', <>
    <Table head={['Information', 'Kept for']} rows={KEPT} />
    <p>Deleted information may stay in backups for some time.</p>
  </>],
  ['security', 'How we protect it', <p>Passwords are never stored as text, sign-in cookies cannot be read by page scripts, and every dashboard checks your role. No website is completely secure, so never share your password, and tell us if something looks wrong.</p>],
  ['choices', 'Your choices and rights', <>
    <Pairs rows={CHOICES} />
    <p>Egypt’s Personal Data Protection Law (No. 151 of 2020) gives you rights over your personal data, including to know about it, access it, correct it and ask for its deletion.</p>
  </>],
  ['updates', 'Changes to this policy', <p>When the website changes how it uses information, we update this page and the date at the top.</p>],
  ['contact', 'Contact us', <>
    <p>Misr International University, Km 28, Cairo–Ismailia Desert Road, Cairo.</p>
    <div className="privacy-contact">
      <a className="primary-btn" href="mailto:miu@miuegypt.edu.eg?subject=MIU%20Activities%20privacy">miu@miuegypt.edu.eg</a>
      <a className="secondary-btn" href="tel:19648">Hotline 19648</a>
      <a className="secondary-btn" href="/pages/help.html">Help &amp; Contact</a>
    </div>
  </>]
];

export function Body() {
  return (
    <>
      <div className="page-shell">
        <div id="site-header"></div>
        {' '}
        <main className="app-container privacy-page">
          <header className="miu-ref-hero">
            <div className="miu-ref-hero-copy">
              <span className="admin-eyebrow">Updated {UPDATED}</span>
              {' '}
              <h1 className="miu-ref-hero-title">Privacy <em>Policy</em></h1>
            </div>
          </header>
          {' '}
          <section className="privacy-short" aria-labelledby="privacyShortTitle">
            <h2 id="privacyShortTitle">In short</h2>
            <ul>
              {SHORT.map(([title, text]) => <li key={title}><strong>{title}</strong><span>{text}</span></li>)}
            </ul>
          </section>
          {' '}
          <div className="privacy-layout">
            <nav className="privacy-toc" aria-label="Privacy policy contents">
              <h2>On this page</h2>
              <ol>{SECTIONS.map(([id, title]) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}</ol>
            </nav>
            {' '}
            <article className="privacy-content">
              {SECTIONS.map(([id, title, content]) => <section key={id} id={id}><h2>{title}</h2>{content}</section>)}
            </article>
          </div>
        </main>
      </div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}
