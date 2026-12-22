// The admin dashboard (/admin and /admin/<tool>): the shared shell, then the open tool. Tools listed here are
// React components; the others are drawn by their own scripts into #toolContent.
import { AdminCardLayout } from '../components/admin-card-layout.jsx';
import { AdminShell } from '../components/admin-shell.jsx';
import { mount } from '../mount.jsx';

const native = {
  '': () => import('../components/admin-overview.jsx').then(module => module.Overview)
};

const tool = document.body.dataset.tool, load = native[tool];
window.adminNativeTool = Boolean(load);
document.addEventListener('DOMContentLoaded', () => {
  mount(document.getElementById('adminShell'), <><AdminShell tool={tool} native={Boolean(load)} />{!tool && <AdminCardLayout />}</>);
  if (!load) return;
  const shown = load().then(Tool => mount(document.getElementById(tool ? 'toolContent' : 'overviewContent'), <Tool />));
  window.siteStartup?.track(shown);
});
