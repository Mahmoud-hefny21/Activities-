// Old and short addresses that lead to a page.
const { sendPage } = require('./react-pages');
const path = require('path');

const root = path.join(__dirname, '..', '..');

function registerPageRedirects(app) {
  // Old club addresses: open that club, or the club directory when the link names none.
  app.get(['/club.html', '/club-details.html'], (req, res) => {
    const clubId = Number(req.query.id);
    res.redirect(302, Number.isInteger(clubId) && clubId > 0 ? `/index.html?club=${clubId}` : '/clubs');
  });

  app.get('/apply.html', (req, res) => res.redirect(301, '/club-application.html'));

  app.get('/committee.html', (req, res) => res.redirect(301, '/committee-dashboard.html'));

  app.get('/home', (req, res) => res.redirect(301, '/'));

  // Club directory: the same SPA shell as Home, shown in clubs-only mode by /assets/js/clubs-page.js.
  app.get('/clubs', (req, res) => sendPage(res, '/index.html'));

  app.get('/club-login', (req, res) => res.set('Cache-Control', 'no-store').redirect(303, '/club-dashboard')); // the dashboard checks the session itself: signed-in clubs stay, others go to sign-in

  app.get('/club-dashboard', (req, res) => sendPage(res, '/index.html'));

  app.get('/club-application.html', (req, res) => {
    const clubId = Number(req.query.id);
    res.redirect(302, Number.isInteger(clubId) && clubId > 0 ? `/?apply=${clubId}` : '/');
  });

  app.get('/committee-dashboard.html', (req, res) => res.redirect(302, '/club-login'));

  app.get('/attendance', (req, res) => sendPage(res, '/attendance.html'));

  app.get('/assets/vendor/exceljs.min.js', (req, res) =>
    res.sendFile(path.join(root, 'node_modules', 'exceljs', 'dist', 'exceljs.min.js'))
  );
}

module.exports = { registerPageRedirects };
