(() => {
  // Only staff/approval-team dashboards need the Approval requests sidebar link.
  // Club dashboards already show live approval status in their timeline checkpoints.
  if (!/^\/dashboards\/[^/]+-dashboard\.html$/.test(location.pathname)) return;
  async function mount() {
    try {
      const response = await fetch('/api/workflow/context', { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok || document.getElementById('workflowDashboardShortcut')) return;
      const sidebar = document.querySelector('.committee-sidebar');
      if (!sidebar || sidebar.querySelector('a[href="/pages/workflow.html"]')) return;
      const link = document.createElement('a');
      link.id = 'workflowDashboardShortcut';
      link.className = 'committee-sidebar-link';
      link.href = '/pages/workflow.html';
      link.textContent = 'Approval requests';
      sidebar.append(link);
    } catch {
      /* Existing dashboards remain usable during a workflow outage. */
    }
  }
  if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(mount);
  else void mount();
})();
