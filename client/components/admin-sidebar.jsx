// The admin dashboard's sidebar and its "All tools" cards, drawn by the server (no hooks): every tool is one
// click away on every page. Phones hide the sidebar and list the same links in the bottom bar's Menu, which
// reads "#dashboardNavigation > nav > a" and the h3 headings (client/components/bottom-bar.jsx).
import tools from '../lib/admin-dashboard-tools.mjs';
import { Icon } from './admin-ui.jsx';

const byId = new Map(tools.map(tool => [tool.id, tool]));
// The two daily queues sit at the top with their counts, so their groups do not repeat them.
const QUEUES = ['applications', 'blocked-requests'];
const link = (tool, title = tool.title) => <a key={tool.id} href={`/admin/${tool.id}`} data-nav-tool={tool.id}>
  <Icon name={tool.symbol} /><span>{title}</span>{QUEUES.includes(tool.id) && <b data-unread-badge="" data-nav-count={tool.id} hidden></b>}
</a>;

export const Sidebar = () => <aside className="ad-sidebar" aria-label="Dashboard navigation">
  <div id="dashboardNavigation">
    <nav aria-label="Daily work">
      <a href="/admin" data-nav-tool=""><Icon name="grid" /><span>Overview</span></a>
      {QUEUES.map(id => link(byId.get(id), id === 'blocked-requests' ? 'Blocked approvals' : undefined))}
    </nav>
    <div id="adminPinned"></div>
    {tools.groups.map(group => <nav key={group.key} aria-label={group.title} data-nav-group={group.key}>
      <h3><button type="button" aria-expanded="true">{group.title}<Icon name="chevron" /></button></h3>
      {group.toolIds.filter(id => !QUEUES.includes(id)).map(id => link(byId.get(id)))}
    </nav>)}
  </div>
</aside>;

export const ToolCards = () => <div className="ad-groups" id="widgetGrid">{tools.groups.map(group =>
  <article key={group.id} className="ad-group" data-tool={group.id}>
    <h3><Icon name={group.symbol} />{group.title}</h3>
    <ul>{group.toolIds.map(id => byId.get(id)).map(tool => <li key={tool.id}><a href={`/admin/${tool.id}`}><strong>{tool.title}</strong><span>{tool.description}</span></a></li>)}</ul>
  </article>)}</div>;
