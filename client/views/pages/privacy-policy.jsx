// The page at /pages/privacy-policy.html, served by Express (services/platform/react-pages.js) from this file.
import { asset, AppIcons, CoreScripts, FontNoscript, FontPreconnect, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <meta name="description" content="Privacy information for the MIU Student Clubs website." />
      <title>{"Privacy Policy · MIU Activities"}</title>
      <FontPreconnect />
      <FontPreload weights="400;500;600;700;800" />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript weights="400;500;600;700;800" />
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/privacy-policy.css')} />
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
        <main className="app-container privacy-page">
          <header className="privacy-hero">
            <p className="privacy-eyebrow">MIU STUDENT CLUBS</p>
            {' '}
            <h1>Privacy Policy</h1>
            {' '}
            <p>
              This notice explains how the MIU Student Clubs website handles information when you browse clubs, apply, sign in, register for events, or use club services.
            </p>
            {' '}
            <p className="privacy-date">
              <strong>Effective date:</strong>
              {' '}
              October 9, 2026
              {' '}
              <span aria-hidden="true">·</span>
              {' '}
              <strong>Last updated:</strong>
              {' '}
              October 10, 2026
            </p>
          </header>
          {' '}
          <div className="privacy-layout">
            <nav className="privacy-toc" aria-label="Privacy policy contents">
              <h2>On this page</h2>
              {' '}
              <ol>
                <li><a href="#scope">About this policy</a></li>
                <li><a href="#information">Information collected</a></li>
                {' '}
                <li><a href="#collection">How information is collected</a></li>
                <li><a href="#use">How information is used</a></li>
                {' '}
                <li><a href="#sharing">Access and sharing</a></li>
                <li><a href="#cookies">Cookies and similar technologies</a></li>
                {' '}
                <li><a href="#services">External services</a></li>
                <li><a href="#storage">Storage and retention</a></li>
                {' '}
                <li><a href="#security">Security</a></li>
                <li><a href="#choices">Your choices</a></li>
                {' '}
                <li><a href="#children">{"Children's privacy"}</a></li>
                <li><a href="#updates">Policy updates</a></li>
                <li><a href="#contact">Contact and review</a></li>
              </ol>
            </nav>
            {' '}
            <article className="privacy-content">
              <section id="scope">
                <h2>1. About this policy</h2>
                <p>
                  This notice covers the MIU Student Clubs website, including club discovery, applications, event registration and attendance, student sign-in, and club services.
                </p>
              </section>
              {' '}
              <section id="information">
                <h2>2. Information collected</h2>
                {' '}
                <ul>
                  <li>
                    <strong>Student accounts:</strong>
                    {' '}
                    name, email address, university ID, major and phone number when provided, along with password-derived credentials for password accounts, the Google account subject identifier for linked accounts, and last sign-in time.
                  </li>
                  {' '}
                  <li>
                    <strong>Club applications:</strong>
                    {' '}
                    name, email, university ID, major, phone number, selected club and committee, interview slot, motivation, notes, photo reference, answers to configurable club questions, review status, ratings, and interview evaluations. Exact questions vary by club.
                  </li>
                  {' '}
                  <li>
                    <strong>Events and attendance:</strong>
                    {' '}
                    name and email for event registrations; signed-in student interest by event (event opens and registration status, linked to the student account); student identity, event or booth, attendance time, and an optional note for attendance records. A keyed hash of a persistent browser identifier is also stored with check-ins to prevent repeat attendance from the same browser for the same activity.
                  </li>
                  {' '}
                  <li>
                    <strong>Club and operational records:</strong>
                    {' '}
                    club member names, committee and role; club account email and password-derived data; content, sponsor and booth submissions (which may include contact details, email, phone, attachments and images); review comments and workflow history; and administrator action records that may include actor email, action details, target, timestamp, and IP address.
                  </li>
                  {' '}
                  <li>
                    <strong>Visit analytics:</strong>
                    {' '}
                    {"a generated visitor identifier, first and last seen times, estimated device and browser names derived from the browser's User-Agent, and signed-in account type and, when signed in, account email and display name. The raw User-Agent is not stored. Administrators see a short code derived from the anonymous visitor cookie; it identifies a browser cookie, not a person or a uniquely identifiable physical device, and changes if the cookie is cleared or the browser changes. The full IP address is stored in a separate short-lived presence record, is scheduled to expire after six minutes, and is shown only in the administrator's live visitor panel; database cleanup may take additional time. A keyed hash of the address is kept for historical network-level counts. Separate administrator audit entries may store an IP address."}
                  </li>
                  {' '}
                  <li>
                    <strong>Authentication and abuse prevention:</strong>
                    {' '}
                    password reset token hashes and expiry, and hashed source identifiers and counters for login or recovery rate limits. Some temporary records have database expiry settings.
                  </li>
                </ul>
                <p>
                  Published club content, event information, and some club roster details may be visible on public pages. Do not submit sensitive personal information unless a form specifically asks for it.
                </p>
              </section>
              {' '}
              <section id="collection">
                <h2>3. How information is collected</h2>
                <p>
                  Information is provided through student sign-in, configurable club application forms, event registration, attendance check-in, club or administrator dashboard forms, and Ask AI questions. Student profile details entered into application forms are saved to the signed-in account for future form prefill. Google sign-in, when enabled, supplies verified account identity from Google and can create a student account. The site periodically sends a visit signal while a page is visible; the server derives the device category and network-address hash from the request.
                </p>
              </section>
              {' '}
              <section id="use">
                <h2>4. How information is used</h2>
                <p>
                  The application uses information to create and authenticate accounts, support password recovery, prefill future student forms, receive and review club applications, identify applicants, manage club membership, publish club and event content, record event registrations and attendance, administer approval workflows, and provide administrators with visit and event analytics. Signed-in event interest is used for aggregate per-event counts; the analysis view does not show student names or email addresses. Account identity and roles determine which dashboards and records are available.
                </p>
              </section>
              {' '}
              <section id="sharing">
                <h2>5. Access and sharing</h2>
                <p>
                  Application records are available to relevant club users and authorized administrators through protected dashboard routes. Club users can review applications for their club; committee roles receive records and actions according to assigned workflow permissions. Administrators have broader management and analytics access. Event registration and attendance details are available to the relevant club and designated review roles. Public pages expose published club, event, feed, and other approved content; some member roster details are included in site data.
                </p>
                <p>
                  Password-recovery messages are sent through the configured email provider. Uploaded images may be stored by Cloudinary when that service is enabled. Google processes identity data when Google sign-in is enabled. Database and hosting providers process information to operate the website.
                </p>
              </section>
              {' '}
              <section id="cookies">
                <h2>6. Cookies and similar technologies</h2>
                <p>
                  The site uses an HttpOnly visitor cookie with a one-year lifetime for visit analytics and an HttpOnly attendance device cookie with a one-year lifetime to prevent repeat check-ins from the same browser. Administrator and club session cookies last up to eight hours; the student session cookie persists for up to 400 days and is renewed during active use. Students can sign out from the site header, which also revokes that session on the server. Attendance scan proof and Google sign-in also use short-lived cookies. Cookies use SameSite protections, and the Secure flag is applied in production or secure contexts. The browser stores the selected visual theme in local storage. The application code contains no third-party advertising or analytics tag.
                </p>
              </section>
              {' '}
              <section id="services">
                <h2>7. External services</h2>
                <ul>
                  <li>
                    <strong>OpenAI:</strong>
                    {' '}
                    Ask AI sends your question, recent questions needed for context, and selected public club and event information to OpenAI when that feature is enabled. Chat messages are not stored by this website. If AI service is unavailable, the site may use published website information to answer without sending the question to an AI provider.
                  </li>
                  <li>
                    <strong>Google Sign-In:</strong>
                    {' '}
                    used for student authentication when enabled. Google Fonts may load the Inter typeface.
                  </li>
                  <li>
                    <strong>Cloudinary:</strong>
                    {' '}
                    may host images uploaded to the website when enabled.
                  </li>
                  <li>
                    <strong>Email provider:</strong>
                    {' '}
                    sends password-recovery messages.
                  </li>
                  <li>
                    <strong>Database and hosting:</strong>
                    {' '}
                    providers store and process information needed to operate the website.
                  </li>
                </ul>
                <p>External providers handle information under their own privacy terms.</p>
              </section>
              {' '}
              <section id="storage">
                <h2>8. Storage and retention</h2>
                <p>
                  {"Information is stored using the database and hosting services configured for the website. Some temporary records, such as password-reset and rate-limit records, have automatic expiry. Account and application records do not all expire automatically; available update or deletion options depend on the record type. For questions about retention, use the Help & Contact page."}
                </p>
              </section>
              {' '}
              <section id="security">
                <h2>9. Security</h2>
                <p>
                  {"The website uses password hashing, signed session cookies, and role-based access checks to help protect account and application information. No online service can guarantee complete security. Contact MIU through Help & Contact if you have a security or privacy concern."}
                </p>
              </section>
              {' '}
              <section id="choices">
                <h2>10. Your choices</h2>
                <p>
                  {"Students can sign out at any time and can correct profile details by updating them in an application form; saved account details prefill future forms. Applicants can use the My Forms access flow to view or update an application and, where available, request its deletion. Authorized club and admin dashboards include deletion actions for certain application and account records. This website does not currently provide self-service student account deletion or data export. For other access, correction, or deletion requests, use the Help & Contact page."}
                </p>
              </section>
              {' '}
              <section id="children">
                <h2>{"11. Children's privacy"}</h2>
                <p>
                  {"This website supports MIU students and university club activities. For questions about age eligibility or information provided for a young person, use the Help & Contact page."}
                </p>
              </section>
              {' '}
              <section id="updates">
                <h2>12. Policy updates</h2>
                <p>
                  This notice may change when website practices change. The date above shows when it was last updated.
                </p>
              </section>
              {' '}
              <section id="contact">
                <h2>13. Contact</h2>
                <p>
                  For questions about this notice or requests concerning your information, visit the
                  {' '}
                  <a href="/pages/help.html">{"Help & Contact page"}</a>
                  .
                </p>
              </section>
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
