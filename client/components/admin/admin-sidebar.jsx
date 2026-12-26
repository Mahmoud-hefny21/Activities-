// The admin dashboard's sidebar and the directory on the overview, drawn by the server (no hooks). Phones hide the
// sidebar and list the same links in the bottom bar's Menu, which reads "#dashboardNavigation > nav > a" and the
// h3 headings (client/components/shared/bottom-bar.jsx).
import tools from '../../lib/admin-dashboard-tools.mjs';
import { Icon } from './admin-ui.jsx';

const pages = tools.pages.filter(page => page.section !== null), titles = new Map(tools.map(tool => [tool.id, tool.title]));
// Pages with work waiting show how much.
const COUNTS = { applications: 'applications', approvals: 'blocked-requests', support: 'support' };
const links = section => pages.filter(page => page.section === section).map(({ key, title, symbol, toolIds }) => <a key={key} href={`/admin/${toolIds[0]}`} data-nav-page={key}>
  <Icon name={symbol} /><span>{title}</span>{COUNTS[key] && <b data-unread-badge="" data-nav-count={COUNTS[key]} hidden></b>}
</a>);

export const Sidebar = () => <aside className="ad-sidebar" aria-label="Dashboard navigation">
  <div id="dashboardNavigation">
    <nav aria-label="Daily work"><a href="/admin" data-nav-page=""><Icon name="grid" /><span>Overview</span></a>{links('')}</nav>
    {['Manage', 'Insights'].map(section => <nav key={section} aria-label={section}><h3>{section}</h3>{links(section)}</nav>)}
  </div>
</aside>;

// One row for each page: its name, then its tools.
export const Directory = () => <ul className="ad-panel ad-directory">{pages.map(({ key, title, symbol, toolIds }) => <li key={key}>
  <h3><Icon name={symbol} />{title}</h3>
  <div>{toolIds.map(id => <a key={id} href={`/admin/${id}`}>{toolIds.length > 1 ? titles.get(id) : `Open ${title.toLowerCase()}`}</a>)}</div></li>)}</ul>;
