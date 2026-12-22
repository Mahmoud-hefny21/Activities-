// The admin dashboard (/admin and /admin/<tool>): the shared shell, then the open tool. The tools missing here are
// pages of other dashboards that the server puts into #toolContent (services/admin-dashboard-pages.js).
import { AdminCardLayout } from '../components/admin-card-layout.jsx';
import { AdminShell } from '../components/admin-shell.jsx';
import { mount } from '../mount.jsx';

// These merge new data into what is on screen.
const native = {
  '': () => import('../components/admin-overview.jsx').then(module => module.Overview),
  clubs: () => import('../components/admin-clubs.jsx').then(module => module.Clubs),
  archives: () => import('../components/admin-clubs.jsx').then(module => module.ArchivedClubs),
  'club-order': () => import('../components/admin-clubs.jsx').then(module => module.ClubOrder),
  committees: () => import('../components/admin-committees.jsx').then(module => module.Committees),
  'application-forms': () => import('../components/admin-questions.jsx').then(module => module.Questions),
  applications: () => import('../components/admin-applications.jsx').then(module => module.Applications),
  heads: () => import('../components/admin-people.jsx').then(module => module.Heads),
  members: () => import('../components/admin-people.jsx').then(module => module.Members),
  staff: () => import('../components/admin-people.jsx').then(module => module.Staff),
  supervisors: () => import('../components/admin-people.jsx').then(module => module.Advisors),
  homepage: () => import('../components/admin-website.jsx').then(module => module.Homepage),
  'website-content': () => import('../components/admin-website.jsx').then(module => module.WebsiteContent),
  'club-feedback': () => import('../components/admin-insight.jsx').then(module => module.ClubFeedback),
  'university-feedback': () => import('../components/admin-insight.jsx').then(module => module.UniversityFeedback),
  'club-analytics': () => import('../components/admin-insight.jsx').then(module => module.ClubPerformance),
  'event-analytics': () => import('../components/admin-insight.jsx').then(module => module.EventPerformance),
  'quiz-points': () => import('../components/admin-insight.jsx').then(module => module.QuizPoints),
  analytics: () => import('../components/admin-insight.jsx').then(module => module.Visitors),
  data: () => import('../components/admin-insight.jsx').then(module => module.DataStatus),
  'all-activity-log': () => import('../components/admin-insight.jsx').then(module => module.ActivityLog),
  'developer-activity-log': () => import('../components/admin-insight.jsx').then(module => module.DeveloperLog),
  'account-passwords': () => import('../components/admin-account.jsx').then(module => module.AccountPassword),
  recovery: () => import('../components/admin-account.jsx').then(module => module.Recovery),
  'admin-settings': () => import('../components/admin-account.jsx').then(module => module.AdminLogin),
  profile: () => import('../components/admin-account.jsx').then(module => module.AccountPhoto)
};

// These are drawn again instead, or ask first while something is being edited.
const hosted = name => () => import('../components/admin-hosted.jsx').then(module => module[name]);
const redrawn = {
  'student-attendance': () => import('../components/student-attendance.jsx').then(module => module.StudentAttendance),
  workflows: () => import('../components/workflow.jsx').then(module => module.AdminWorkflows),
  'blocked-requests': () => import('../components/workflow.jsx').then(module => module.BlockedRequests),
  'custom-roles': hosted('CustomRoles')
};
const imports = { 'excel-review': hosted('ClubImport'), 'member-import': hosted('MemberImport') };

const tool = document.body.dataset.tool, load = native[tool] || redrawn[tool] || imports[tool];
document.addEventListener('DOMContentLoaded', () => {
  mount(document.getElementById('adminShell'), <><AdminShell tool={tool} native={Boolean(native[tool])} />{!tool && <AdminCardLayout />}</>);
  if (!load) return void window.addEventListener('admin:embedded-reload', () => location.reload());
  const shown = Promise.all([load(), redrawn[tool] && hosted('Redrawn')()]).then(([Tool, Redrawn]) => mount(document.getElementById(tool ? 'toolContent' : 'overviewContent'), Redrawn ? <Redrawn Tool={Tool} /> : <Tool />));
  window.siteStartup?.track(shown);
});
