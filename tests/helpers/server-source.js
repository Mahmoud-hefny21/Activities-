const fs = require('node:fs');
const path = require('node:path');

// The code of server.js and of the modules it is made of, as one text, for the tests that cut a part out of it and run it alone:
// routes are not indented, shared values are plain names (clubs, not site.clubs) and every require starts at the project folder.
const root = path.join(__dirname, '..', '..');
const MODULES = [
  'platform/images',
  'platform/mail',
  'platform/public-reads',
  'platform/upload-routes',
  'platform/site-state',
  'workflow/background-jobs',
  'platform/app-version-routes',
  'platform/live-database',
  'clubs/club-records',
  'accounts/admin-session',
  'accounts/admin-guards',
  'accounts/club-cookie',
  'accounts/student-session',
  'clubs/interview-forms',
  'accounts/club-session',
  'admin/admin-identity',
  'platform/request',
  'accounts/sign-in-records',
  'admin/site-visitors',
  'staff/page-guards',
  'workflow/site-workflow',
  'platform/notifications',
  'staff/custom-dashboards',
  'accounts/google-sign-in-routes',
  'clubs/my-forms',
  'clubs/club-access',
  'accounts/site-session-routes',
  'platform/notification-routes',
  'accounts/club-session-routes',
  'clubs/club-status-routes',
  'accounts/profile-sync',
  'attendance/attendance-access',
  'content/university-registration-routes',
  'attendance/attendance-session-routes',
  'attendance/miu-attendance-task-routes',
  'attendance/attendance-device',
  'attendance/attendance-record-routes',
  'clubs/committee-availability-routes',
  'clubs/club-committee-list',
  'attendance/attendance-assignment-routes',
  'clubs/year-plan-routes',
  'clubs/club-role-routes',
  'clubs/club-member-list',
  'clubs/club-member-routes',
  'clubs/club-roles',
  'attendance/attendance-review-routes',
  'content/published-items',
  'workflow/committee-request-routes',
  'content/club-content-routes',
  'accounts/student-account-routes',
  'accounts/password-sign-in-routes',
  'accounts/admin-sign-in-routes',
  'admin/site-settings-routes',
  'admin/admin-club-people-routes',
  'admin/admin-club-routes',
  'admin/admin-application-routes',
  'clubs/application-routes',
  'platform/page-redirects',
  'platform/error-pages'
];

function moduleSource(name) {
  const file = path.join(root, 'services', `${name}.js`);
  const [, code] = /^(?:\/\/.*\n|const [^=]+ = require\([^\n]+\n|\n)*([\s\S]*?)\nmodule\.exports = [\s\S]*$/.exec(
    fs.readFileSync(file, 'utf8').replace(/\r/g, '')
  );
  return code
    .replace(/^function register\w+\(app\) \{\n([\s\S]*?)^\}$/m, (_, routes) => routes.replace(/^  /gm, ''))
    .replace(
      /require\('(\.[^']+)'\)/g,
      (_, to) => `require('./${path.relative(root, path.resolve(path.dirname(file), to)).replaceAll('\\', '/')}')`
    );
}

const serverSource = () =>
  [...MODULES.map(moduleSource), fs.readFileSync(path.join(root, 'server.js'), 'utf8').replace(/\r/g, '')]
    .join('\n')
    .replace(/\b(\w+): site\.\1\b/g, '$1')
    .replace(/\bsite\.(?=[a-z])/g, '')
    // A route whose first line was too long for one line starts like the others again: app.get('/path',
    .replace(/^(app\.\w+\()\n\s+/gm, '$1');

// The top-level statements that start with these words, one after another: serverPart('function a(', "app.get('/b'").
function serverPart(...starts) {
  const source = `\n${serverSource()}\n`;
  return starts
    .map(start => {
      const at = source.indexOf(`\n${start}`) + 1;
      if (!at) throw new Error(`The server has no statement that starts with ${start}`);
      return `${source.slice(at).split(/\n(?=[^\s)}\]])/, 1)[0]}\n`;
    })
    .join('');
}

module.exports = { serverSource, serverPart };
