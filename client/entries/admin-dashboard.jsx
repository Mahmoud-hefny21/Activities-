// The admin dashboard (/admin and /admin/<tool>): the shared shell, then the open tool. Tools listed here are
// React components; the others are drawn by their own scripts into #toolContent.
import { AdminCardLayout } from '../components/admin-card-layout.jsx';
import { AdminShell } from '../components/admin-shell.jsx';
import { mount } from '../mount.jsx';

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

const tool = document.body.dataset.tool, load = native[tool];
window.adminNativeTool = Boolean(load);
document.addEventListener('DOMContentLoaded', () => {
  mount(document.getElementById('adminShell'), <><AdminShell tool={tool} native={Boolean(load)} />{!tool && <AdminCardLayout />}</>);
  if (!load) return;
  const shown = load().then(Tool => mount(document.getElementById(tool ? 'toolContent' : 'overviewContent'), <Tool />));
  window.siteStartup?.track(shown);
});
