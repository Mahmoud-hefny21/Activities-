// The page at /pages/help.html, served by Express (services/platform/react-pages.js) from this file.
// It shares its look with About & Privacy (privacy-policy.css).
import { icons } from '../../components/content/public-content.jsx';
import { pageFrame, SiteHead } from '../../components/shared/page-head.jsx';
import { Icon } from './privacy-policy.jsx';
export const htmlProps = { "lang": "en" };

export const Head = () => (
  <SiteHead title="Help & Contact · MIU Activities" features={false}
    meta={<meta name="description" content="Help using the MIU Student Clubs website and ways to get support." />}
    styles={['pages/privacy-policy', 'pages/help', 'modal-controls']} />
);

const LINKS = [
  ['Find a Club', '/clubs', icons.people()],
  ['My Forms', '/pages/applicant-login.html', icons.post()],
  ['Events', '/pages/events.html', icons.calendar()],
  ['MIU Hub', '/pages/miu-hub.html', icons.company()],
  ['Feed', '/pages/feed.html', <Icon><path d="M5 19h.01M5 12a7 7 0 0 1 7 7M5 5a14 14 0 0 1 14 14" /></Icon>],
  ['Privacy Policy', '/pages/privacy-policy.html#policy', <Icon><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6Z" /><path d="m9 12 2 2 4-4" /></Icon>]
];

const QUESTIONS = [
  ['How do I join a club?', <>Open the club from <a href="/clubs">Explore Clubs</a> and press Apply while it is recruiting.</>],
  ['Where is my application?', <>Your applications and their status are in <a href="/pages/applicant-login.html">My Forms</a>.</>],
  ['Can’t sign in?', <>Students sign in with their MIU Google email. For help with it, contact MIU: <a href="tel:19648">19648</a>.</>],
  ['A question about an event or attendance?', <>See the details in <a href="/pages/events.html">Events</a>, or ask the club that runs it.</>]
];

const phone = <Icon><path d="M6.5 3.5h3l1.5 4.5-2 1.5a12 12 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2.200 2A16.5 16.5 0 0 1 4.5 5.700a2 2 0 0 1 2-2.200Z" /></Icon>;

export const App = () => (
  <>
    <header className="miu-ref-hero">
      <div className="miu-ref-hero-copy">
        <span className="admin-eyebrow">Answers and ways to reach us</span>
        {' '}
        <h1 className="miu-ref-hero-title">Help &amp; <em>Contact</em></h1>
      </div>
    </header>
    {' '}
    <section className="about-clubs">
      <nav className="about-intro" aria-labelledby="helpLinksTitle">
        <h2 id="helpLinksTitle">Quick Links</h2>
        <ul className="about-why">{LINKS.map(([label, href, icon]) => <li key={href}><a href={href}>{icon}{label}</a></li>)}</ul>
      </nav>
      <div className="about-goals">
        <div><h3>{phone}Contact MIU</h3><p>Misr International University hotline.</p><a href="tel:19648">Call 19648</a>{phone}</div>
        <div><h3>{icons.people()}Your Club</h3><p>For applications, events and attendance.</p><a href="/clubs">Explore Clubs</a>{icons.people()}</div>
      </div>
    </section>
    {' '}
    <section className="privacy-content" aria-labelledby="faqTitle">
      <h2 id="faqTitle">Common Questions</h2>
      <div className="privacy-sections">
        {QUESTIONS.map(([question, answer]) => <section key={question}><h3>{question}</h3><p>{answer}</p></section>)}
      </div>
    </section>
  </>
);

export const Body = () => pageFrame('app-container privacy-page help-page', true, <App />);
