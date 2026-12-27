// The page at /pages/help.html, served by Express (services/platform/react-pages.js) from this file.
// It shares its look with About & Privacy (privacy-policy.css).
import { icons } from '../../components/content/public-content.jsx';
import { pageFrame, SiteHead } from '../../components/shared/page-head.jsx';
import { Icon } from './privacy-policy.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => (
  <SiteHead
    title="Help & Contact · MIU Activities"
    features={false}
    meta={<meta name="description" content="Help using the MIU Student Clubs website and ways to get support." />}
    styles={['pages/privacy-policy', 'pages/help', 'modal-controls']}
  />
);

// The same signs as the header and the menu.
const LINKS = [
  [
    'Find a club',
    '/clubs',
    <Icon>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6" />
    </Icon>
  ],
  [
    'My Forms',
    '/pages/applicant-login.html',
    <Icon>
      <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </Icon>
  ],
  [
    'Events',
    '/pages/events.html',
    <Icon>
      <path d="M4 5h16v14H4zM8 3v4M16 3v4M4 9h16" />
      <path d="m9 14 2 2 4-4" />
    </Icon>
  ],
  [
    'MIU Hub',
    '/pages/miu-hub.html',
    <Icon>
      <path d="M3 10 12 4l9 6M5 10v9M9.5 10v9M14.5 10v9M19 10v9M3 21h18" />
    </Icon>
  ],
  [
    'Feed',
    '/pages/feed.html',
    <Icon>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <rect width="5" height="5" x="7" y="7" rx="1" />
      <path d="M15 8h2M15 11h2M7 16h10" />
    </Icon>
  ],
  [
    'Privacy Policy',
    '/pages/privacy-policy.html#policy',
    <Icon>
      <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z" />
      <path d="m9 12 2 2 4-4" />
    </Icon>
  ]
];

const QUESTIONS = [
  [
    'How do I join a club?',
    <>
      Open the club from <a href="/clubs">Explore clubs</a> and press Apply while it is open.
    </>
  ],
  [
    'Where is my application?',
    <>
      Your applications and their status are in <a href="/pages/applicant-login.html">My Forms</a>.
    </>
  ],
  [
    'Can’t sign in?',
    <>
      Students sign in with their MIU Google email. For help with it, contact MIU: <a href="tel:19648">19648</a>.
    </>
  ],
  [
    'A question about an event or attendance?',
    <>
      See the details in <a href="/pages/events.html">Events</a>, or ask the club that runs it.
    </>
  ]
];

const phone = (
  <Icon>
    <path d="M6.5 3.5h3l1.5 4.5-2 1.5a12 12 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2.200 2A16.5 16.5 0 0 1 4.5 5.700a2 2 0 0 1 2-2.200Z" />
  </Icon>
);

export const App = () => (
  <>
    <header className="miu-ref-hero">
      <div className="miu-ref-hero-copy">
        <span className="admin-eyebrow">Answers and ways to reach us</span>
        <h1 className="miu-ref-hero-title">
          Help &amp; <em>Contact</em>
        </h1>
      </div>
    </header>
    <section className="about-clubs">
      <nav className="about-intro" aria-labelledby="helpLinksTitle">
        <h2 id="helpLinksTitle">Quick links</h2>
        <ul className="about-why">
          {LINKS.map(([label, href, icon]) => (
            <li key={href}>
              <a href={href}>
                {icon}
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="about-goals">
        <div>
          <h3>{phone}Contact MIU</h3>
          <p>Misr International University hotline.</p>
          <a href="tel:19648">Call 19648</a>
          {phone}
        </div>
        <div>
          <h3>{icons.people()}Your club</h3>
          <p>For applications, events and attendance.</p>
          <a href="/clubs">Explore clubs</a>
          {icons.people()}
        </div>
      </div>
    </section>
    <section className="privacy-content" aria-labelledby="faqTitle">
      <h2 id="faqTitle">Common questions</h2>
      <div className="privacy-sections">
        {QUESTIONS.map(([question, answer]) => (
          <section key={question}>
            <h3>{question}</h3>
            <p>{answer}</p>
          </section>
        ))}
      </div>
    </section>
  </>
);

export const Body = () => pageFrame('app-container privacy-page help-page', true, <App />);
