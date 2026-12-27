import { scrollToPageStart } from './page-scroll.mjs';
const pendingPanelScripts = new Map();
const panelScriptFailures = new Map();

export function connectReportDashboardPanels() {
  // This bundle is shared by the SPA shell, but public home never opens these panels.
  if (location.pathname === '/' || location.pathname === '/index.html' || location.pathname === '/clubs') return;
  const adminTabs = document.getElementById('adminTabs');
  const president = document.querySelector('.president-sidebar');
  const supervisor = document.getElementById('supervisorContent');
  const sidebar = document.querySelector('.committee-sidebar') || president || adminTabs;
  if (!sidebar) return;
  const scope = sidebar.dataset.unreadScope;
  // English, Security and the roles the administrator makes have no download lists; their Approval requests and Post-event reports still open inside the dashboard.
  const modes = ['english', 'security', 'custom'].includes(scope)
    ? []
    : scope === 'pr' || scope === 'sso'
      ? ['attendance', 'open_attendance']
      : ['reports', 'attendance', 'open_attendance'];
  let host =
    document.querySelector('.president-dashboard-main') || document.querySelector('#committee-overview, .sso-content, .supervisor-main');
  if (adminTabs) {
    const layout = document.createElement('div');
    layout.className = 'report-admin-layout';
    host = document.createElement('div');
    host.className = 'report-admin-content';
    adminTabs.before(layout);
    layout.append(adminTabs, host);
    document.querySelectorAll('main > .tab-panel').forEach(panel => host.append(panel));
    adminTabs.classList.add('report-admin-sidebar');
  }
  if (!host) return;
  const controller = new AbortController();
  const listenerOptions = { signal: controller.signal };
  // All entry points share these two native panels; no iframe or navigation.
  const panel = document.createElement('section');
  panel.id = 'reportInlinePanel';
  panel.className = 'committee-inline-panel event-reports';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Event reports and attendance sheets');
  host.append(panel);
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'secondary-btn report-panel-back';
  back.textContent = '← Back to dashboard';
  panel.append(back);
  const links = {};
  const hasReportEditor = Boolean(president || supervisor);
  const canManageMiuAttendance = scope !== 'miu_events' || location.pathname === '/dashboards/miu-events-dashboard.html';
  sidebar.querySelectorAll('a[href="/pages/event-reports.html"]').forEach(link => link.remove());
  if (scope === 'miu_events') sidebar.querySelectorAll('a[data-report-mode]').forEach(link => link.remove());
  for (const mode of modes) {
    const href =
      mode === 'open_attendance'
        ? '/pages/report-downloads.html?type=attendance&audience=all_students'
        : `/pages/report-downloads.html?type=${mode}`;
    let link = scope === 'miu_events' ? null : sidebar.querySelector(`a[href="${href}"]`);
    if (!link) {
      link = document.createElement('a');
      link.href = href;
      link.textContent =
        mode === 'reports' ? 'All event reports' : mode === 'open_attendance' ? 'Open event attendance' : 'Attendance sheets';
      link.className = president ? 'president-sidebar-action' : 'committee-sidebar-link';
      if (president) link.setAttribute('data-president-only', '');
      sidebar.append(link);
    }
    link.dataset.reportMode = mode;
    // Sidebars with icons keep the icon and only rename the label.
    const label = link.querySelector('.sidebar-label') || link;
    if (mode === 'reports') label.textContent = 'Event reports';
    if (mode === 'attendance') label.textContent = 'Attendance sheets';
    if (mode === 'open_attendance') label.textContent = 'Open event attendance';
    links[mode] = link;
  }
  let miuAttendancePromise,
    revision = 0,
    previousAdminTab = null,
    previousDashboardPanel = '',
    previousPresidentSection = '';
  let activeInlineLink = null;
  let backgroundPreloadStarted = false;
  const preloadedDownloadPanels = new Map();
  const reportStateKey = `miu-report-inline:${scope || location.pathname}`;
  const navEntry = window.performance?.getEntriesByType?.('navigation')?.[0];
  const isReloadNav = navEntry?.type === 'reload' || (!navEntry && window.performance?.navigation?.type === 1);
  const saveReportMode = mode => {
    try {
      if (mode) sessionStorage.setItem(reportStateKey, mode);
      else sessionStorage.removeItem(reportStateKey);
    } catch {}
  };
  function ensureStyle(href, marker) {
    if (document.querySelector(`link[data-${marker}="true"], link[href^="${href.split('?')[0]}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset[marker] = 'true';
    document.head.append(link);
  }
  async function ensureScript(globalName, src, marker, type = '') {
    if (window[globalName]) return;
    if (pendingPanelScripts.has(globalName)) return pendingPanelScripts.get(globalName);
    const pending = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const url = new URL(src, location.origin);
      if (type === 'module') url.searchParams.set('inline', '1');
      const failures = panelScriptFailures.get(globalName) || 0;
      if (failures) url.searchParams.set('retry', failures);
      if (type) script.type = type;
      script.dataset[marker] = 'true';
      script.src = url.href;
      const fail = () => {
        panelScriptFailures.set(globalName, failures + 1);
        script.remove();
        reject(new Error('The dashboard section could not be prepared.'));
      };
      script.onload = () => {
        if (!window[globalName]) return fail();
        panelScriptFailures.delete(globalName);
        resolve();
      };
      script.onerror = fail;
      document.head.append(script);
    }).finally(() => pendingPanelScripts.delete(globalName));
    pendingPanelScripts.set(globalName, pending);
    return pending;
  }
  function preloadDownloadPanel(mode) {
    if (!preloadedDownloadPanels.has(mode)) {
      const promise = (async () => {
        // React panel (client/views/pages/report-downloads.jsx): it renders its own controls.
        await loadReportDownloads();
        const root = document.createElement('div');
        root.className = 'report-preloaded-controls';
        root.hidden = true;
        const ready = window.mountReportDownloads(root, 'attendance', mode === 'open_attendance' ? 'all_students' : 'members');
        return { root, ready };
      })().catch(error => {
        preloadedDownloadPanels.delete(mode);
        throw error;
      });
      preloadedDownloadPanels.set(mode, promise);
    }
    return preloadedDownloadPanels.get(mode);
  }
  async function preloadMiuAttendancePanel() {
    if (!miuAttendancePromise)
      miuAttendancePromise = (async () => {
        // React panel (client/views/pages/miu-attendance.jsx): it renders its own markup, without the Back link.
        const root = document.createElement('div');
        root.className = 'miu-attendance-preloaded';
        root.hidden = true;
        await ensureScript('mountMiuAttendance', '/assets/react/pages/miu-attendance.js?v=20261206site1', 'inlineMiuAttendance', 'module');
        const ready = window.mountMiuAttendance(root);
        return { root, ready };
      })().catch(error => {
        miuAttendancePromise = null;
        throw error;
      });
    return miuAttendancePromise;
  }
  function startBackgroundPreload() {
    if (backgroundPreloadStarted || !sidebar.getClientRects().length || sidebar.closest('[hidden]')) return false;
    backgroundPreloadStarted = true;
    // Only warm what this role can open: a link hidden for the role (president-only for a committee head) would
    // only fetch data the server refuses (403).
    const usable = link =>
      Boolean(link) &&
      !(function hiddenUpTo(node) {
        for (; node && node !== sidebar.parentElement; node = node.parentElement)
          if (node.hidden || node.classList.contains('hidden')) return true;
        return false;
      })(link);
    const tasks = modes
      .filter(mode => (mode === 'attendance' || mode === 'open_attendance') && usable(links[mode]))
      .map(mode => async () => {
        const preloaded = await preloadDownloadPanel(mode);
        await preloaded.ready;
      });
    if (canManageMiuAttendance && usable(sidebar.querySelector('a[href="/pages/miu-attendance.html"]')))
      tasks.push(async () => {
        const preloaded = await preloadMiuAttendancePanel();
        await preloaded.ready;
      });
    // Keep requests bounded: load the common attendance list first, then the
    // open-student list and MIU usher form together in the background.
    const first = tasks.shift();
    void (async () => {
      if (first) {
        try {
          await first();
        } catch (error) {
          console.warn('Attendance data preload failed.', error);
        }
      }
      if (tasks.length) {
        const results = await Promise.allSettled(tasks.map(task => task()));
        results
          .filter(result => result.status === 'rejected')
          .forEach(result => console.warn('Dashboard data preload failed.', result.reason));
      }
    })();
    return true;
  }
  function scheduleBackgroundPreload() {
    const observer = new MutationObserver(() => {
      if (startBackgroundPreload()) observer.disconnect();
    });
    observer.observe(document.body, { attributes: true, childList: true, subtree: true, attributeFilter: ['class', 'hidden', 'style'] });
    const schedule = window.siteStartup?.afterStartup || (task => window.setTimeout(task, 0));
    schedule(() => {
      if (!controller.signal.aborted && startBackgroundPreload()) observer.disconnect();
    });
    return observer;
  }
  // JS assets are revalidated on every request (services/platform/static-assets.js), so a fixed ?v= is safe.
  const loadReportDownloads = () =>
    ensureScript('mountReportDownloads', '/assets/react/pages/report-downloads.js?v=20261206react2', 'preloadedReportDownloads', 'module');
  const closeInnerView = () => {
    window.miuInnerView = null;
    try {
      sessionStorage.removeItem('miu:open-event-report');
    } catch {
      /* Storage is optional. */
    }
  };
  function deactivate() {
    revision++;
    saveReportMode('');
    closeInnerView();
    panel.hidden = true;
    panel.classList.add('hidden');
    if (supervisor) supervisor.hidden = false;
    if (adminTabs && previousAdminTab) {
      host.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      sidebar.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      previousAdminTab.panel?.classList.add('active');
      previousAdminTab.button?.classList.add('active');
      previousAdminTab = null;
    }
    if (president && previousPresidentSection) {
      window.setPresidentDashboardSection?.(previousPresidentSection);
      previousPresidentSection = '';
    }
    if (!president && !supervisor && !adminTabs && previousDashboardPanel) {
      window.dashboardPanels?.show(previousDashboardPanel);
      previousDashboardPanel = '';
    }
    Object.values(links).forEach(link => {
      link.classList.remove('is-active');
      link.removeAttribute('aria-current');
    });
    activeInlineLink?.classList.remove('is-active');
    activeInlineLink?.removeAttribute('aria-current');
    activeInlineLink = null;
  }
  // The browser's Back closes an open report through one history entry. When a sidebar tool closed the report first, that
  // entry is left over: reaching it is not a step the visitor sees, so Back goes on.
  let leftOver = Boolean(history.state?.miuDashboardInline);
  back.addEventListener(
    'click',
    () => {
      if (history.state?.miuDashboardInline) history.back();
      else deactivate();
    },
    listenerOptions
  );
  window.addEventListener(
    'popstate',
    event => {
      const passed = leftOver && !event.state?.miuDashboardInline;
      if (passed) leftOver = false;
      if (passed && panel.hidden) {
        if (!window.miuDashboardGoBack?.()) history.back();
        return;
      }
      // The phone's own Back with one report open goes to the list of reports.
      if (!panel.hidden && window.miuInnerView) {
        history.pushState({ miuDashboardInline: true }, '');
        window.miuInnerView.back();
        return;
      }
      // One recorded step back, so a refresh or the next Back does not find this section still open.
      if (!panel.hidden && window.miuDashboardGoBack?.()) return;
      if (event.state?.miuDashboardInline || !panel.hidden) deactivate();
    },
    listenerOptions
  );
  document.addEventListener(
    'click',
    async event => {
      // The president's sidebar shows the chosen section itself; only the report's own marks are left to clear.
      if (president && activeInlineLink && sidebar.contains(event.target) && event.target.closest('[data-dashboard-section]')) {
        previousPresidentSection = '';
        deactivate();
        leftOver = Boolean(history.state?.miuDashboardInline);
        return;
      }
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest(
        'a[href*="/pages/report-downloads.html"], a[href="/pages/miu-attendance.html"], a[href*="/pages/post-event-reports.html"], a[href*="/pages/workflow.html"]'
      );
      if (!link) {
        if (
          sidebar.contains(event.target) &&
          event.target.closest('[data-panel], [data-tab], [data-dashboard-section], [data-dashboard-panel]')
        ) {
          deactivate();
          leftOver = Boolean(history.state?.miuDashboardInline);
        }
        return;
      }
      const url = new URL(link.href, location.origin);
      const isMiuAttendance = url.pathname === '/pages/miu-attendance.html';
      const isPostEventReports = url.pathname === '/pages/post-event-reports.html';
      const isWorkflow = url.pathname === '/pages/workflow.html';
      if (isMiuAttendance && !canManageMiuAttendance) return;
      if (isPostEventReports && (url.searchParams.has('club') || url.searchParams.has('event'))) return;
      if (isWorkflow && (url.searchParams.has('kind') || url.searchParams.has('id'))) return;
      const mode = isMiuAttendance
        ? 'miu_attendance'
        : isPostEventReports
          ? 'post_event_reports'
          : isWorkflow
            ? 'workflow'
            : url.searchParams.get('audience') === 'all_students'
              ? 'open_attendance'
              : url.searchParams.get('type') || 'reports';
      if (!isMiuAttendance && !isPostEventReports && !isWorkflow && !modes.includes(mode)) return;
      event.preventDefault();
      const current = ++revision;
      if (panel.hidden) {
        previousDashboardPanel =
          host.querySelector(
            '.committee-overview-panel:not([hidden]), .committee-requests-section:not([hidden]), .committee-inline-panel:not([hidden])'
          )?.id || '';
        previousPresidentSection = president?.querySelector('[data-dashboard-section].is-active')?.dataset.dashboardSection || '';
      }
      if (adminTabs && !previousAdminTab)
        previousAdminTab = { panel: host.querySelector('.tab-panel.active'), button: sidebar.querySelector('.tab-btn.active') };
      if (!history.state?.miuDashboardInline) history.pushState({ miuDashboardInline: true }, '', `${location.pathname}${location.search}`);
      leftOver = false;
      saveReportMode(mode);
      // After a refresh the page itself opens this section again, with the report that was open in it.
      if (event.isTrusted || !isPostEventReports) closeInnerView();
      else window.miuInnerView = null;
      if (president) window.setPresidentDashboardSection?.('reportInlinePanel');
      else if (supervisor) {
        supervisor.hidden = true;
        const speakerPanel = document.getElementById('deanSpeakerInvitePanel');
        if (speakerPanel) speakerPanel.hidden = true;
      } else if (adminTabs) {
        host.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        sidebar.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      } else window.dashboardPanels?.show('reportInlinePanel');
      panel.hidden = false;
      panel.classList.remove('hidden');
      scrollToPageStart();
      sidebar.querySelectorAll('.is-active').forEach(item => item.classList.remove('is-active'));
      sidebar.querySelectorAll('[aria-current="page"]').forEach(item => item.removeAttribute('aria-current'));
      Object.values(links).forEach(item => item.removeAttribute('aria-current'));
      activeInlineLink = links[mode] || sidebar.querySelector(`a[href="${url.pathname}"]`) || link;
      activeInlineLink.classList.add('is-active');
      activeInlineLink.setAttribute('aria-current', 'page');
      panel.replaceChildren(back, document.createTextNode('Loading…'));
      try {
        if (isPostEventReports) {
          ensureStyle('/assets/css/pages/post-event-reports.css?v=20261221dean1', 'inlinePostEventStyle');
          if (!window.MiuCloudinaryUpload) {
            await new Promise(resolve => {
              const script = document.createElement('script');
              script.src = '/assets/js/cloudinary-upload.js';
              script.onload = resolve;
              script.onerror = resolve;
              document.head.append(script);
            });
          }
          await ensureScript(
            'mountPostEventReports',
            '/assets/react/pages/post-event-reports.js?v=20261207inline1',
            'inlinePostEventReports',
            'module'
          );
          if (current !== revision) return;
          const root = document.createElement('div');
          root.className = 'per-page';
          panel.replaceChildren(back, root);
          window.mountPostEventReports(root);
          return;
        }
        if (isWorkflow) {
          ensureStyle('/assets/css/pages/workflow.css?v=20261225filters1', 'inlineWorkflowStyle');
          await ensureScript('mountWorkflowBoard', '/assets/react/pages/workflow.js?v=20261223staff2', 'inlineWorkflowBoard', 'module');
          if (current !== revision) return;
          const root = document.createElement('div');
          root.className = 'workflow-page';
          panel.replaceChildren(back, root);
          window.mountWorkflowBoard(root);
          return;
        }
        if (isMiuAttendance) {
          const preloaded = await preloadMiuAttendancePanel();
          if (current !== revision) return;
          preloaded.root.hidden = false;
          panel.replaceChildren(back, preloaded.root);
          return;
        }
        if (mode === 'attendance' || mode === 'open_attendance') {
          const preloaded = await preloadDownloadPanel(mode);
          if (current !== revision) return;
          preloaded.root.hidden = false;
          panel.replaceChildren(back, preloaded.root);
          return;
        }
        await loadReportDownloads();
        if (current !== revision) return;
        // The React panel owns its own root; the report editor sits beside it in controls.
        const controls = document.createElement('div'),
          root = document.createElement('div');
        controls.append(root);
        panel.replaceChildren(back, controls);
        window.mountReportDownloads(
          root,
          mode === 'open_attendance' ? 'attendance' : mode,
          mode === 'open_attendance' ? 'all_students' : 'members'
        );
        if (mode === 'reports' && hasReportEditor) {
          // Semester reports (client/views/pages/event-reports.jsx) come first, the Excel download under them.
          const editor = document.createElement('div');
          controls.prepend(editor);
          controls.className = 'report-parts';
          try {
            await ensureScript('mountEventReports', '/assets/react/pages/event-reports.js?v=20261206site1', 'inlineEventReports', 'module');
            window.mountEventReports(editor);
          } catch {
            editor.textContent = 'Could not load the semester reports. Open this section again to retry.';
          }
        }
      } catch (error) {
        if (current === revision) panel.replaceChildren(back, document.createTextNode(error.message));
      }
    },
    listenerOptions
  );
  const preloadObserver = scheduleBackgroundPreload();
  if (isReloadNav) {
    let savedReportMode = '';
    try {
      savedReportMode = sessionStorage.getItem(reportStateKey) || '';
    } catch {}
    if (savedReportMode) {
      window.setTimeout(() => {
        if (controller.signal.aborted) return;
        const targetLink =
          links[savedReportMode] ||
          (savedReportMode === 'post_event_reports' && sidebar.querySelector('a[href*="/pages/post-event-reports.html"]')) ||
          (savedReportMode === 'workflow' && sidebar.querySelector('a[href*="/pages/workflow.html"]')) ||
          (savedReportMode === 'miu_attendance' && sidebar.querySelector('a[href="/pages/miu-attendance.html"]'));
        if (targetLink && !targetLink.hidden) targetLink.click();
      }, 90);
    }
  }

  return () => {
    revision++;
    controller.abort();
    preloadObserver.disconnect();
  };
}
