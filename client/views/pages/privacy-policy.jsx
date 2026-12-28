// The page at /pages/privacy-policy.html, served by Express (services/platform/react-pages.js) from this file.
// About the clubs (mission, vision, live numbers), then a short policy for students: no lists of services, cookies or
// how the website works. Change UPDATED with the policy's text.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { icons, useLiveRefresh } from '../../components/content/public-content.jsx';
import { pageFrame, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

const UPDATED = 'December 24, 2026';

export const Head = () => (
  <SiteHead
    title="About & Privacy · MIU Activities"
    live
    features={false}
    meta={<meta name="description" content="The mission and vision of MIU’s student clubs, and the privacy policy of MIU Activities." />}
    styles={['pages/privacy-policy', 'modal-controls']}
  />
);

// The owner's number for the clubs' events. It stays until the website itself has more than that; then the real number shows.
const EVENTS_AT_LEAST = 100;

const SECTIONS = [
  ['Your information', 'We only ask for what is needed to join clubs, take part in events and use the website.'],
  ['How it is used', 'Your information helps us manage your activities, send you updates and improve your experience.'],
  ['Who can see it', 'Only the clubs you deal with, event organizers and authorized staff. We never sell your information.'],
  ['Trusted partners', 'Trusted providers help us run the website. We share information with others only when the law requires it.'],
  ['Security and cookies', 'We work to keep your information safe. Cookies keep you signed in and help us improve the website.'],
  ['Your rights', 'You can ask to see, correct or delete your information at any time.']
];

// The server draws the page without the clubs (and cannot run hooks); App draws it again with them.
const Content = ({ clubs, started }) => (
  <>
    <header className="miu-ref-hero">
      <div className="miu-ref-hero-copy">
        <span className="admin-eyebrow">Student clubs and activities at MIU</span>
        <h1 className="miu-ref-hero-title">
          About &amp; <em>Privacy</em>
        </h1>
      </div>
    </header>
    <div className="about-live">
      <About clubs={clubs} started={started} />
    </div>
    <article className="privacy-content" id="policy" aria-labelledby="policyTitle">
      <header>
        <h2 id="policyTitle">Privacy Policy</h2>
        <p>
          Misr International University respects your privacy and is committed to protecting your information. We may update this policy
          from time to time.
        </p>
        <p className="privacy-date">Effective {UPDATED}</p>
      </header>
      <div className="privacy-sections">
        {SECTIONS.map(([title, text]) => (
          <section key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </section>
        ))}
      </div>
      <div className="privacy-contact">
        <strong>Questions about your information?</strong>
        <a className="primary-btn" href="tel:19648">
          Call 19648
        </a>
      </div>
    </article>
  </>
);

export const Body = () => pageFrame('app-container privacy-page', true, <Content clubs={[]} />);

// The newest pictures of the clubs' own events and posts.
const newestPhotos = clubs =>
  clubs
    .flatMap(club =>
      [...(club.events || []), ...(club.posts || [])]
        .filter(item => item?.image)
        .map(item => ({
          src: (window.miuImage || String)(item.image, 800),
          alt: `${club.name}: ${item.title || ''}`,
          date: String(item.date || '')
        }))
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

const COUNT_MS = 1300;

// Counts up to the number once it is on the screen, then from the old number to the new one when the data changes.
// From 100 up it is rounded down to hundreds: 2,076 is "2,000+". more: every single one shows, "101+".
function CountUp({ value, more = false }) {
  const node = useRef(null),
    shown = useRef(0);
  const target = more || value < 100 ? value : Math.floor(value / 100) * 100;
  const [count, setCount] = useState(0);
  useEffect(() => {
    const show = number => {
      shown.current = number;
      setCount(number);
    };
    if (!window.IntersectionObserver || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      show(target);
      return undefined;
    }
    let frame;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const from = shown.current,
        start = performance.now();
      const step = now => {
        const part = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
        show(Math.round(from + (target - from) * (1 - (1 - part) ** 3)));
        if (part < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    });
    observer.observe(node.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [target]);
  return (
    <strong ref={node}>
      {count.toLocaleString('en')}
      {more || value > target ? '+' : ''}
    </strong>
  );
}

// Small copies, quick to load and to fit: shared.js fits every logo into its square, as in Explore Clubs.
const logoUrl = url =>
  String(url || '').replace(/(\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/, '$1f_auto,q_auto,w_320,c_limit/');

export const Icon = ({ children }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);
// Why join a club.
const WHY = [
  [
    'Learn new skills',
    <Icon>
      <path d="M9 18h6M10 21h4M9 18c0-2-3.5-3.5-3.5-8.5a6.5 6.5 0 0 1 13 0C18.5 14.5 15 16 15 18" />
    </Icon>
  ],
  [
    'Work in a team',
    <Icon>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6M16 4.800a3.5 3.5 0 0 1 0 6.400M18 14.5c2.200.8 3.5 2.800 3.5 5.5" />
    </Icon>
  ],
  [
    'Become a leader',
    <Icon>
      <path d="M5 21V4h13l-3 4.5 3 4.5H5" />
    </Icon>
  ],
  [
    'Meet new people',
    <Icon>
      <path d="M20.5 11.5a8 8 0 0 1-11.800 7L4 20l1.5-4.5a8 8 0 1 1 15-4Z" />
    </Icon>
  ],
  [
    'Serve the community',
    <Icon>
      <path d="M12 20.5S3.5 15.5 3.5 9.5A4.5 4.5 0 0 1 12 7.300a4.5 4.5 0 0 1 8.5 2.200c0 6-8.5 11-8.5 11Z" />
    </Icon>
  ],
  [
    'Have fun',
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 14.5a4.7 4.7 0 0 0 8 0M9 9.5v.01M15 9.5v.01" />
    </Icon>
  ]
];
const mission = (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1" />
  </Icon>
);
const vision = (
  <Icon>
    <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);

function About({ clubs, started }) {
  const photos = newestPhotos(clubs);
  const today = new Date().toLocaleDateString('en-CA');
  const numbers = [
    [clubs.length, 'Student Clubs', icons.company],
    [clubs.reduce((sum, club) => sum + (Number(club.members) || 0), 0), 'Members', icons.people],
    [
      Math.max(
        EVENTS_AT_LEAST,
        clubs.flatMap(club => club.events || []).filter(event => event?.date && String(event.date) <= today).length
      ),
      'Events',
      icons.calendar,
      true
    ]
  ];
  return (
    <>
      <section className="about-clubs" aria-labelledby="aboutClubsTitle">
        <div className="about-intro">
          <h2 id="aboutClubsTitle">MIU Clubs</h2>
          <p>Student clubs are where MIU students grow outside the classroom, in arts, sports, technology, health and community service.</p>
          <ul className="about-why" aria-label="Why join a club">
            {WHY.map(([item, icon]) => (
              <li key={item}>
                {icon}
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="about-goals">
          <div>
            <h3>{mission}Our mission</h3>
            <p>To give every student a place to learn, lead and serve through student activities.</p>
            {mission}
          </div>
          <div>
            <h3>{vision}Our vision</h3>
            <p>A campus where every student belongs to a community and makes a difference.</p>
            {vision}
          </div>
        </div>
      </section>
      {photos.length > 0 && (
        <div className="about-photos">
          {photos.map(photo => (
            <img key={photo.src} src={photo.src} alt={photo.alt} />
          ))}
        </div>
      )}
      {clubs.length > 0 && (
        <section className={`about-numbers${started ? ' is-started' : ''}`} aria-label="Clubs by the numbers">
          <div className="miu-home-stats">
            {numbers.map(([count, label, icon, more]) => (
              <div className="miu-home-stat" key={label}>
                {icon()}
                <CountUp value={started ? count : 0} more={more} />
                <span>{label}</span>
              </div>
            ))}
          </div>
          <ul className="about-logos">
            {clubs.map(club => (
              <li key={club.id}>
                <a href={`/?club=${club.id}`}>
                  <img src={logoUrl(club.image) || undefined} alt="" />
                  <strong>{club.name}</strong>
                  {club.members > 0 && <span>{club.members} members</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// The clubs, their logos, numbers and pictures come from the site's one live list: a club that is added, edited or
// removed shows here by itself, also while the page is open. If the list cannot be read, what is shown stays.
export function App() {
  const [clubs, setClubs] = useState([]);
  const load = () =>
    fetch('/api/clubs?media=links', { cache: 'no-cache' })
      .then(response => (response.ok ? response.json() : null))
      .then(list => {
        if (Array.isArray(list)) setClubs(list);
      })
      .catch(() => {});
  useEffect(() => {
    void load();
  }, []);
  useLiveRefresh(load);
  // The numbers and the logos start together, once shared.js has fitted the logos: fitting them during the count
  // made it stop and go. A slow connection does not hold them longer than two seconds.
  const loaded = clubs.length > 0;
  const [started, setStarted] = useState(false);
  // The clubs come in above the policy: a link to the policy still ends at it.
  useLayoutEffect(() => {
    if (loaded && window.location.hash === '#policy') document.getElementById('policy').scrollIntoView({ behavior: 'instant' });
  }, [loaded]);
  useEffect(() => {
    if (!loaded) return undefined;
    const until = Date.now() + 2000;
    const timer = setInterval(() => {
      if (Date.now() < until && document.querySelector('.about-logos img[src]:not([data-logo-ready])')) return;
      clearInterval(timer);
      setStarted(true);
    }, 80);
    return () => clearInterval(timer);
  }, [loaded]);
  return <Content clubs={clubs} started={started} />;
}
