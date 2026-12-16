(() => {
  // Admin already has its workflow card. Forms and login screens need no
  // dashboard shortcut, and sidebar layouts must keep their two direct columns.
  if (!/^(?:\/club-dashboard\/?|\/dashboards\/[^/]+-dashboard\.html)$/.test(location.pathname)) return;
  const isClubDashboard = /^\/club-dashboard\/?$/.test(location.pathname);
  async function mount() {
    try {
      const response = await fetch('/api/workflow/context', { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok || document.getElementById('workflowDashboardShortcut')) return;
      const context = await response.json().catch(() => ({}));
      if (isClubDashboard) {
        const role = String(context.role || '');
        const committee = String(context.committee || '');
        const alwaysAllowed = ['president', 'vice_president'].includes(role) || (role === 'head' && /media/i.test(committee));
        if (!alwaysAllowed) {
          const assignedRes = await fetch('/api/workflow/requests', { cache: 'no-store', credentials: 'same-origin' });
          if (!assignedRes.ok) return;
          const assigned = await assignedRes.json().catch(() => ({}));
          if (!(Number(assigned.total) > 0)) return; // the list answers { total, items }
        }
      }
      const sidebar = document.querySelector('.committee-sidebar');
      const host = sidebar || document.querySelector('#headDashboardView .top-actions');
      if (!host || host.querySelector('a[href="/pages/workflow.html"]')) return;
      const link = document.createElement('a');
      link.id = 'workflowDashboardShortcut';
      link.className = sidebar ? 'committee-sidebar-link' : 'secondary-btn';
      link.href = '/pages/workflow.html';
      link.textContent = 'Approval requests';
      host.append(link);
    } catch { /* Existing dashboards remain usable during a workflow outage. */ }
  }
  if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(mount); else void mount();
})();
