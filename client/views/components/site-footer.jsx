// The page at /components/site-footer.html, served by Express (services/platform/react-pages.js) from this file.
export const fragment = true;

export function Body() {
  return (
    <>
      <footer className="site-footer">
        <div className="footer-container">
          <div className="footer-main">
            <a className="footer-brand" href="/" aria-label="MIU Activities home">
              {' '}
              <span className="footer-logo-frame">
                {' '}
                <img className="footer-logo" data-light-logo-src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" data-dark-logo-src="/assets/img/brand/miu-logo-dark.webp?v=20261202small1" src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" width="1940" height="800" alt="" />
                {' '}
              </span>
              {' '}
              <span className="footer-brand-copy">
                {' '}
                <span className="footer-title">Misr International University</span>
                {' '}
                <span className="footer-subtitle">Student Clubs Portal</span>
                {' '}
              </span>
              {' '}
            </a>
            {' '}
            <nav className="footer-links" aria-label="Footer navigation">
              <a href="/pages/help.html" className="footer-author-link">{"Help & Contact"}</a>
              {' '}
              <a href="/pages/privacy-policy.html" className="footer-author-link">Privacy Policy</a>
            </nav>
          </div>
          {' '}
          <div className="footer-bottom">
            <p className="footer-copy">© 2026 Misr International University. All rights reserved.</p>
            {' '}
            <p className="footer-credit">
              <span>
                {"Designed & developed by"}
                <span className="footer-mobile-colon" aria-hidden="true">:</span>
              </span>
              {' '}
              <span className="footer-authors">
                <a href="https://www.linkedin.com/in/mahmoud-hefny-1264763b0" target="_blank" rel="noopener noreferrer" className="footer-author-link">
                  Mahmoud Mohamed Hefny
                </a>
                <span aria-hidden="true">{"&"}</span>
                <a href="https://www.linkedin.com/in/rozan-tarek/" target="_blank" rel="noopener noreferrer" className="footer-author-link">
                  Rozan Tarek Kotb
                </a>
              </span>
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}
