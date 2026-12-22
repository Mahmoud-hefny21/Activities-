// The page at /pages/help.html, served by Express (services/platform/react-pages.js) from this file.
import { asset, AppIcons, CoreScripts, FontNoscript, FontPreconnect, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <meta name="description" content="Help using the MIU Student Clubs website and ways to get support." />
      <title>{"Help & Contact · MIU Activities"}</title>
      <FontPreconnect />
      <FontPreload weights="400;500;600;700;800" />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript weights="400;500;600;700;800" />
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/help.css')} />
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
        <main className="app-container help-page">
          <header className="help-hero">
            <p className="help-eyebrow">MIU STUDENT CLUBS</p>
            {' '}
            <h1>How can we help?</h1>
            {' '}
            <p>
              Quick answers on club applications, events, and your account.
            </p>
            {' '}
            <a className="primary-btn help-hero-button" href="/#clubGrid">
              Explore clubs
              {' '}
              <span aria-hidden="true">→</span>
            </a>
          </header>
          {' '}
          <section className="help-section" aria-labelledby="quick-links-title">
            <div className="help-section-heading">
              <span className="help-kicker">QUICK LINKS</span>
              {' '}
              <h2 id="quick-links-title">Go straight to what you need</h2>
            </div>
            {' '}
            <div className="help-link-grid">
              <a className="help-link-card" href="/#clubGrid">
                <span className="help-link-icon" aria-hidden="true">01</span>
                <span>
                  <strong>Find a club</strong>
                  <small>Browse clubs and application details.</small>
                </span>
                <span className="help-arrow" aria-hidden="true">↗</span>
              </a>
              {' '}
              <a className="help-link-card" href="/pages/applicant-login.html">
                <span className="help-link-icon" aria-hidden="true">02</span>
                <span>
                  <strong>My Forms</strong>
                  <small>Access or update an application.</small>
                </span>
                <span className="help-arrow" aria-hidden="true">↗</span>
              </a>
              {' '}
              <a className="help-link-card" href="/pages/events.html">
                <span className="help-link-icon" aria-hidden="true">03</span>
                <span>
                  <strong>Events</strong>
                  <small>See club events and registration details.</small>
                </span>
                <span className="help-arrow" aria-hidden="true">↗</span>
              </a>
              {' '}
              <a className="help-link-card" href="/pages/forgot-password.html">
                <span className="help-link-icon" aria-hidden="true">04</span>
                <span>
                  <strong>Reset a password</strong>
                  <small>Request a password recovery email.</small>
                </span>
                <span className="help-arrow" aria-hidden="true">↗</span>
              </a>
            </div>
          </section>
          {' '}
          <div className="help-lower-grid">
            <section className="help-faq help-panel" aria-labelledby="faq-title">
              <div className="help-section-heading">
                <span className="help-kicker">COMMON QUESTIONS</span>
                {' '}
                <h2 id="faq-title">Frequently asked</h2>
              </div>
              {' '}
              <details>
                <summary>{"Where do I find a club's application requirements?"}</summary>
                {' '}
                <p>
                  Open the club from the
                  {' '}
                  <a href="/#clubGrid">clubs page</a>
                  . The club details show its current status, requirements, and application form when applications are available.
                </p>
              </details>
              {' '}
              <details>
                <summary>How do I check or edit an application I already submitted?</summary>
                {' '}
                <p>
                  Go to
                  {' '}
                  <a href="/pages/applicant-login.html">My Forms</a>
                  {' '}
                  and use the access details provided when you applied. Available actions depend on that application.
                </p>
              </details>
              {' '}
              <details>
                <summary>I did not receive a password recovery email. What should I do?</summary>
                {' '}
                <p>
                  {"Check your email address and spam folder. If the recovery email still doesn't arrive, contact your club's leadership."}
                </p>
              </details>
              {' '}
              <details>
                <summary>Where can I ask about an event or my attendance?</summary>
                {' '}
                <p>
                  Check event details on the
                  {' '}
                  <a href="/pages/events.html">events page</a>
                  , or reach out to the organizing club for attendance updates.
                </p>
              </details>
            </section>
            {' '}
            <aside className="help-contact help-panel" aria-labelledby="contact-title">
              <span className="help-contact-mark" aria-hidden="true">?</span>
              {' '}
              <span className="help-kicker">NEED MORE HELP?</span>
              {' '}
              <h2 id="contact-title">Contact the right team</h2>
              {' '}
              <p>
                Contact the organizing club directly for application, event, or attendance questions. Never share your account password.
              </p>
              {' '}
              <div className="help-contact-note">
                <strong>Website support contact</strong>
                <span>
                  A dedicated support email, phone number, and contact form are not configured on this website.
                </span>
              </div>
              {' '}
              <a className="help-policy-link" href="/pages/privacy-policy.html">
                Read the Privacy Policy
                {' '}
                <span aria-hidden="true">→</span>
              </a>
            </aside>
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
