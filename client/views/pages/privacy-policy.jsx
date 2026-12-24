// The page at /pages/privacy-policy.html, served by Express (services/platform/react-pages.js) from this file.
// About the clubs (mission, vision, live numbers), then a short policy for students: no lists of services, cookies or
// how the website works. Change UPDATED with the policy's text.
import { useEffect, useState } from 'react';
import { asset, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

const UPDATED = 'December 24, 2026';

export const Head = () => (
  <SiteHead title="About & Privacy · MIU Activities" features={false}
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
  ['Your Rights', 'You, or your guardian if you are under 18, may ask to access, correct or delete your information under Egyptian Law No. 151 of 2020.'],
  ['Contact', <>Email <a href="mailto:miu@miuegypt.edu.eg?subject=MIU%20Activities%20privacy">miu@miuegypt.edu.eg</a> or call <a href="tel:19648">19648</a>.</>]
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
          <section className="about-clubs" aria-labelledby="aboutClubsTitle">
            <h2 id="aboutClubsTitle">MIU Clubs</h2>
            <p>Student clubs are where MIU students grow outside the classroom, in arts, sports, technology, health and community service.</p>
            <ul className="about-why" aria-label="Why join a club">{WHY.map(item => <li key={item}>{item}</li>)}</ul>
            <div className="about-goals">
              <div><h3>Our Mission</h3><p>To give every student a place to learn, lead and serve through student activities.</p></div>
              <div><h3>Our Vision</h3><p>A campus where every student belongs to a community and makes a difference.</p></div>
            </div>
          </section>
          {' '}
          <div data-react-root></div>
          {' '}
          <article className="privacy-content" id="policy">
            <h2>Privacy Policy</h2>
            <p className="privacy-date">Effective {UPDATED}</p>
            <p>Misr International University respects your privacy. This policy explains how MIU Activities handles students’ information. We may update it at any time.</p>
            {SECTIONS.map(([title, text]) => <section key={title}><h3>{title}</h3><p>{text}</p></section>)}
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

// The clubs' numbers and logos, from the same list the home page reads. Without it the page is complete without them.
export function App() {
  const [clubs, setClubs] = useState([]);
  useEffect(() => {
    fetch('/api/clubs').then(response => response.ok ? response.json() : [])
      .then(list => setClubs(Array.isArray(list) ? list : [])).catch(() => {});
  }, []);
  if (!clubs.length) return null;
  const numbers = [
    [clubs.length, 'Student Clubs'],
    [clubs.reduce((sum, club) => sum + (Number(club.members) || 0), 0), 'Members'],
    [clubs.filter(club => club.status === 'open').length, 'Open for Applications']
  ];
  return (
    <section className="about-numbers" aria-label="Clubs by the numbers">
      <div className="miu-home-stats">
        {numbers.map(([count, label]) => <div className="miu-home-stat" key={label}><strong>{count.toLocaleString('en')}</strong><span>{label}</span></div>)}
      </div>
      <ul className="about-logos">
        {clubs.map(club => <li key={club.id}><a href={`/?club=${club.id}`}><img src={club.image} alt="" loading="lazy" /><span>{club.name}</span></a></li>)}
      </ul>
    </section>
  );
}
