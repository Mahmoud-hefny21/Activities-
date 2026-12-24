// The page at /pages/privacy-policy.html, served by Express (services/platform/react-pages.js) from this file.
// About the clubs (mission, vision, live numbers), then a short policy for students: no lists of services, cookies or
// how the website works. Change UPDATED with the policy's text.
import { useEffect, useRef, useState } from 'react';
import { useLiveRefresh } from '../../components/content/public-content.jsx';
import { asset, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

const UPDATED = 'December 24, 2026';

export const Head = () => (
  <SiteHead title="About & Privacy · MIU Activities" live features={false}
    meta={<meta name="description" content="The mission and vision of MIU’s student clubs, and the privacy policy of MIU Activities." />}
    styles={['pages/privacy-policy', 'modal-controls']} />
);

const WHY = ['Learn new skills', 'Work in a team', 'Become a leader', 'Meet new people', 'Serve the community', 'Have fun'];

const SECTIONS = [
  ['Information We Collect', 'We collect the information you give us, your activity on the platform, and basic device and visit data.'],
  ['How We Use Information', 'We use it to run student activities, contact you, and keep the platform secure.'],
  ['Sharing', 'Only the relevant clubs, event organizers and authorized staff can access it. We do not sell it. Service providers in or outside Egypt may process it for us, and we may disclose it when the law requires.'],
  ['Cookies', 'We use cookies for sign-in, attendance and visit statistics.'],
  ['Security and Retention', 'We use reasonable measures to protect your information and keep it until the University removes it.'],
  ['Your Rights', 'You, or your guardian if you are under 18, may ask to access, correct or delete your information under Egyptian Law No. 151 of 2020.']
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
              <span className="admin-eyebrow">Student clubs and activities at MIU</span>
              {' '}
              <h1 className="miu-ref-hero-title">About &amp; <em>Privacy</em></h1>
            </div>
          </header>
          {' '}
          <div data-react-root><About clubs={[]} /></div>
          {' '}
          <article className="privacy-content" id="policy" aria-labelledby="policyTitle">
            <header>
              <div>
                <h2 id="policyTitle">Privacy Policy</h2>
                <p>Misr International University respects your privacy. This policy explains how MIU Activities handles students’ information. We may update it at any time.</p>
                <p className="privacy-date">Effective {UPDATED}</p>
              </div>
              <a className="primary-btn" href="tel:19648">Call 19648</a>
            </header>
            <div className="privacy-sections">
              {SECTIONS.map(([title, text]) => <section key={title}><h3>{title}</h3><p>{text}</p></section>)}
            </div>
          </article>
        </main>
      </div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// The newest pictures of the clubs' own events and posts.
const newestPhotos = clubs => clubs.flatMap(club => [...club.events || [], ...club.posts || []]
  .filter(item => item?.image).map(item => ({ src: item.image, alt: `${club.name}: ${item.title || ''}`, date: String(item.date || '') })))
  .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);

// Counts up to the number once it is on the screen, then from the old number to the new one when the data changes.
// From 100 up it is rounded down to hundreds: 2,076 is "2,000+".
function CountUp({ value }) {
  const node = useRef(null), shown = useRef(0);
  const target = value < 100 ? value : Math.floor(value / 100) * 100;
  const [count, setCount] = useState(0);
  useEffect(() => {
    const show = number => { shown.current = number; setCount(number); };
    if (!window.IntersectionObserver || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { show(target); return undefined; }
    let frame;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const from = shown.current, start = performance.now();
      const step = now => {
        const part = Math.min(1, Math.max(0, (now - start) / 1800));
        show(Math.round(from + (target - from) * (1 - (1 - part) ** 3)));
        if (part < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    });
    observer.observe(node.current);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [target]);
  return <strong ref={node}>{count.toLocaleString('en')}{value > target ? '+' : ''}</strong>;
}

// Logos come in every shape. Cloudinary cuts the empty edges off each one and fills a square with the logo's own
// background, so all of them, and any new club's, have one size.
const logoUrl = url => String(url || '').replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/,
  '$1e_trim:12/c_pad,ar_1:1,w_340,b_auto:border/c_lpad,w_400,h_400,b_auto:border/f_auto,q_auto/');

// The server draws it without the clubs; App draws it again with them.
function About({ clubs }) {
  const photos = newestPhotos(clubs);
  const today = new Date().toLocaleDateString('en-CA');
  const numbers = [
    [clubs.length, 'Student Clubs'],
    [clubs.reduce((sum, club) => sum + (Number(club.members) || 0), 0), 'Members'],
    [clubs.filter(club => club.status === 'open').length, 'Open for Applications'],
    [clubs.flatMap(club => club.events || []).filter(event => String(event?.date || '') >= today).length, 'Upcoming Events']
  ].filter(([count]) => count);
  return (
    <>
      <section className="about-clubs" aria-labelledby="aboutClubsTitle">
        <div>
          <h2 id="aboutClubsTitle">MIU Clubs</h2>
          <p>Student clubs are where MIU students grow outside the classroom, in arts, sports, technology, health and community service.</p>
          <ul className="about-why" aria-label="Why join a club">{WHY.map(item => <li key={item}>{item}</li>)}</ul>
        </div>
        <div className="about-goals">
          <div><h3>Our Mission</h3><p>To give every student a place to learn, lead and serve through student activities.</p></div>
          <div><h3>Our Vision</h3><p>A campus where every student belongs to a community and makes a difference.</p></div>
        </div>
      </section>
      {photos.length > 0 && <div className="about-photos">{photos.map(photo => <img key={photo.src} src={photo.src} alt={photo.alt} />)}</div>}
      {clubs.length > 0 && (
        <section className="about-numbers" aria-label="Clubs by the numbers">
          <div className="miu-home-stats">
            {numbers.map(([count, label]) => <div className="miu-home-stat" key={label}><CountUp value={count} /><span>{label}</span></div>)}
          </div>
          <ul className="about-logos">
            {clubs.map(club => (
              <li key={club.id}>
                <a href={`/?club=${club.id}`}>
                  <img src={logoUrl(club.image) || undefined} alt="" loading="lazy" />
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
  const load = () => fetch('/api/clubs?media=links', { cache: 'no-cache' }).then(response => response.ok ? response.json() : null)
    .then(list => { if (Array.isArray(list)) setClubs(list); }).catch(() => {});
  useEffect(() => { void load(); }, []);
  useLiveRefresh(load);
  return <About clubs={clubs} />;
}
