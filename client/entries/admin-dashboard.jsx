// The admin dashboard (/admin and /admin/<tool>): the shared shell, then the open tool. The tools missing here are
// pages of other dashboards that the server puts into #toolContent (services/admin/admin-dashboard-pages.js).
import { AdminShell } from '../components/admin/admin-shell.jsx';
import { mount } from '../lib/mount.jsx';

// These merge new data into what is on screen.
const native = {
  '': () => import('../components/admin/admin-overview.jsx').then(module => module.Overview),
  clubs: () => import('../components/admin/admin-clubs.jsx').then(module => module.Clubs),
  archives: () => import('../components/admin/admin-clubs.jsx').then(module => module.ArchivedClubs),
  'club-order': () => import('../components/admin/admin-clubs.jsx').then(module => module.ClubOrder),
  support: () => import('../components/admin/admin-support.jsx').then(module => module.Support),
  committees: () => import('../components/admin/admin-committees.jsx').then(module => module.Committees),
  'application-forms': () => import('../components/admin/admin-questions.jsx').then(module => module.Questions),
  applications: () => import('../components/admin/admin-applications.jsx').then(module => module.Applications),
  heads: () => import('../components/admin/admin-people.jsx').then(module => module.Heads),
  members: () => import('../components/admin/admin-people.jsx').then(module => module.Members),
  graduates: () => import('../components/admin/admin-graduates.jsx').then(module => module.Graduates),
  staff: () => import('../components/admin/admin-people.jsx').then(module => module.Staff),
  'club-leaders': () => import('../components/admin/admin-people.jsx').then(module => module.ClubLeaders),
  supervisors: () => import('../components/admin/admin-people.jsx').then(module => module.Advisors),
  homepage: () => import('../components/admin/admin-website.jsx').then(module => module.Homepage),
  'website-content': () => import('../components/admin/admin-website.jsx').then(module => module.WebsiteContent),
  'club-feedback': () => import('../components/admin/admin-insight.jsx').then(module => module.ClubFeedback),
  'university-feedback': () => import('../components/admin/admin-insight.jsx').then(module => module.UniversityFeedback),
  'club-analytics': () => import('../components/admin/admin-insight.jsx').then(module => module.ClubPerformance),
  'event-analytics': () => import('../components/admin/admin-insight.jsx').then(module => module.EventPerformance),
  'quiz-points': () => import('../components/admin/admin-insight.jsx').then(module => module.QuizPoints),
  analytics: () => import('../components/admin/admin-insight.jsx').then(module => module.Visitors),
  data: () => import('../components/admin/admin-insight.jsx').then(module => module.DataStatus),
  'all-activity-log': () => import('../components/admin/admin-insight.jsx').then(module => module.ActivityLog),
  'account-passwords': () => import('../components/admin/admin-account.jsx').then(module => module.Passwords),
  'admin-settings': () => import('../components/admin/admin-account.jsx').then(module => module.MyAccount),
  'custom-roles': () => import('../components/admin/admin-roles.jsx').then(module => module.Roles),
  workflows: () => import('../components/admin/admin-approvals.jsx').then(module => module.Stages),
  'miu-attendance': () => import('../components/admin/admin-attendance.jsx').then(module => module.EventTeams),
  'student-attendance': () => import('../components/admin/admin-attendance.jsx').then(module => module.Students),
  reports: () => import('../components/admin/admin-attendance.jsx').then(module => module.Downloads)
};

// Drawn again when its data changed, or asks first while something is being edited.
const hosted = name => () => import('../components/admin/admin-hosted.jsx').then(module => module[name]);
const redrawn = {
  'blocked-requests': () => import('../components/admin/admin-approvals.jsx').then(module => module.Requests)
};
const imports = { 'excel-review': hosted('ClubImport'), 'member-import': hosted('MemberImport') };

const tool = document.body.dataset.tool, load = native[tool] || redrawn[tool] || imports[tool];
document.addEventListener('DOMContentLoaded', () => {
  mount(document.getElementById('adminShell'), <AdminShell tool={tool} native={Boolean(native[tool])} />);
  if (!load) return void window.addEventListener('admin:embedded-reload', () => location.reload());
  const shown = Promise.all([load(), redrawn[tool] && hosted('Redrawn')()]).then(([Tool, Redrawn]) => mount(document.getElementById(tool ? 'toolContent' : 'overviewContent'), Redrawn ? <Redrawn Tool={Tool} /> : <Tool />));
  window.siteStartup?.track(shown);
});
