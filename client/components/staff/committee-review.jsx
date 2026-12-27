// Request review for the PR, English, Security Office and Dean dashboards (React port of committee-dashboard.js).
// The dialog frames, sidebar and hero stay server-rendered: the dashboard sidebar component moves the status panel into
// the dashboard content, and each page has its own dialog buttons (the Dean's return / delete buttons).
// React draws the request queue (#requestsList), the status list (#statusOverviewList), the request details
// (#requestDetails) and the review history (#reviewHistoryList); the frame buttons are set as before.
import ROLE_NAMES from '../../../services/staff/role-names.json';
import { confirmAction } from '../shared/site-dialog.jsx';
import { deleteRequest } from './requests-board.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';
import { el } from '../../lib/helpers.js';
import {
  FRESH_MS,
  isActive,
  isPending,
  typeLabel,
  itemLabel,
  keysOf,
  imageOf,
  jsonResponse,
  post,
  canRestartFor,
  QueueCard,
  StatusCard,
  RequestDetails,
  ReviewHistory
} from './committee-review-parts.jsx';

export function CommitteeReview() {
  const [queue, setQueue] = useState(null); // { items, key } | { text }
  const [status, setStatus] = useState(null); // { items, key } | { text }
  const [sort, setSort] = useState('newest');
  const [sortHost, setSortHost] = useState(null);
  const [details, setDetails] = useState(null); // { item, context, canReturn, canRestart, key }
  const [history, setHistory] = useState(null); // { item, focus } | { text }
  const s = useRef(null);
  if (!s.current)
    s.current = {
      role: '',
      clubId: '',
      active: null,
      historyItem: null,
      historyTarget: '',
      context: 'pending',
      requests: [],
      requestsSnapshot: null,
      statusMode: 'all',
      statusCache: null,
      statusLoadedAt: 0,
      lastStatusItems: null,
      sort: 'newest',
      unreadRefresh: null,
      unreadAt: 0,
      keys: 0
    };
  const st = s.current;
  const statusDialog = () => el('statusOverviewDialog');
  const statusKey = () => `miu:committee-status:${st.clubId}:${st.role}`;
  const requestsKey = () => `miu:committee-requests:${st.clubId}:${st.role}`;
  const showQueue = value => setQueue(value);
  const showStatus = value => setStatus(value);

  function restoreCache() {
    try {
      const requests = JSON.parse(sessionStorage.getItem(requestsKey()) || 'null');
      if (Array.isArray(requests?.items)) st.requestsSnapshot = requests.items;
      const snapshot = JSON.parse(sessionStorage.getItem(statusKey()) || 'null');
      if (Array.isArray(snapshot?.items)) {
        st.statusCache = snapshot.items;
        st.statusLoadedAt = Number(snapshot.savedAt) || 0;
      }
    } catch {
      /* A missing or invalid snapshot falls back to the database. */
    }
  }
  function clearStatusCache() {
    st.statusCache = null;
    st.statusLoadedAt = 0;
    try {
      sessionStorage.removeItem(statusKey());
    } catch {
      /* optional */
    }
  }
  function storeStatus(items) {
    st.statusCache = items;
    st.statusLoadedAt = Date.now();
    try {
      sessionStorage.setItem(statusKey(), JSON.stringify({ savedAt: st.statusLoadedAt, items }));
    } catch {
      /* optional */
    }
  }
  function storeRequests(items) {
    st.requestsSnapshot = items;
    try {
      sessionStorage.setItem(requestsKey(), JSON.stringify({ savedAt: Date.now(), items }));
    } catch {
      /* optional */
    }
  }
  function clearRequests() {
    st.requestsSnapshot = null;
    try {
      sessionStorage.removeItem(requestsKey());
    } catch {
      /* optional */
    }
  }
  const sync = (section, state, detail) => window.dashboardSync?.report(section, state, detail);

  async function ensureSession() {
    const session = el('sessionMessage');
    const fail = (message, detail) => {
      session.textContent = message;
      sync('requests', 'error', detail);
      sync('allRequests', 'error', detail);
      return false;
    };
    try {
      const data = await (await fetch('/api/club-auth/session')).json();
      if (!data.authenticated || !data.club) return fail('Please sign in with a committee account.', 'Sign in required');
      if (!['pr', 'english', 'security', 'dean'].includes(data.club.role))
        return fail(
          'This dashboard is for Public Relations, English Department, Security Office, or the Dean of Student Life.',
          'Access denied'
        );
      st.role = data.club.role;
      st.clubId = String(data.club.id || '');
      restoreCache();
      const directory = el('prMemberDirectoryBtn');
      if (directory) directory.hidden = st.role !== 'pr';
      el('committeeTitle').textContent = ROLE_NAMES[st.role];
      el('requestChangesBtn').hidden = !['pr', 'english', 'security'].includes(st.role);
      return true;
    } catch {
      return fail('Could not check your session.', 'Could not check session');
    }
  }

  async function loadRequests(sharedResponse = null, invalidateStatus = true) {
    if (invalidateStatus) {
      clearStatusCache();
      clearRequests();
    }
    sync('requests', 'loading');
    try {
      let responsePromise = sharedResponse;
      if (Array.isArray(st.requestsSnapshot)) {
        const saved = st.requestsSnapshot;
        const live = Promise.resolve(sharedResponse || fetch('/api/committee/requests', { cache: 'no-store' }));
        responsePromise = Promise.resolve(jsonResponse(saved));
        void live
          .then(async liveResponse => {
            const latest = await liveResponse.clone().json();
            if (liveResponse.ok && Array.isArray(latest) && JSON.stringify(latest) !== JSON.stringify(saved)) {
              storeRequests(latest);
              await loadRequests(liveResponse, false);
            }
          })
          .catch(() => {});
      }
      const response = await (responsePromise || fetch('/api/committee/requests', { cache: 'no-store' }));
      const items = await response.clone().json();
      if (!response.ok) throw new Error(items.message || 'Could not load requests.');
      if (!Array.isArray(items)) throw new Error('Unexpected pending requests response.');
      st.requests = items;
      storeRequests(items);
      sync('requests', 'success');
      window.dashboardUnread?.update('requests', keysOf(items));
      window.dashboardUnread?.setOverview('requests', items.length);
      showQueue(items.length ? { items, key: ++st.keys } : { text: 'No pending requests for your stage.' });
    } catch (error) {
      sync('requests', 'error', error.message);
      showQueue({ text: error.message });
    }
  }
  function refreshBadges(sharedPending = null) {
    if (!st.unreadRefresh)
      st.unreadRefresh = syncBadges(sharedPending).finally(() => {
        st.unreadRefresh = null;
      });
    return st.unreadRefresh;
  }
  async function syncBadges(sharedPending) {
    sync('requests', 'loading');
    sync('allRequests', 'loading');
    try {
      const [pendingResponse, statusResponse] = await Promise.all([
        sharedPending || fetch('/api/committee/requests', { cache: 'no-store', siteStartupNonBlocking: true }),
        fetch('/api/committee/status', { cache: 'no-store', siteStartupNonBlocking: true })
      ]);
      const [pending, statuses] = await Promise.all([pendingResponse.clone().json(), statusResponse.json()]);
      if (!pendingResponse.ok) throw new Error(pending.message || 'Could not sync pending requests.');
      if (!statusResponse.ok) throw new Error(statuses.message || 'Could not sync request status.');
      if (!Array.isArray(pending)) throw new Error('Unexpected pending requests response.');
      if (!Array.isArray(statuses)) throw new Error('Unexpected request status response.');
      const requestsChanged = JSON.stringify(st.requestsSnapshot) !== JSON.stringify(pending);
      storeRequests(pending);
      if (requestsChanged) await loadRequests(Promise.resolve(jsonResponse(pending)), false);
      const statusesChanged = JSON.stringify(st.statusCache) !== JSON.stringify(statuses);
      storeStatus(statuses);
      if (statusesChanged && statusDialog()?.open) await loadStatusOverview(statuses);
      document.querySelectorAll('[data-entry-permit-count]').forEach(node => {
        node.textContent = String(statuses.filter(item => item.type === 'entry_permit' && (st.role !== 'pr' || isPending(item))).length);
      });
      sync('requests', 'success');
      window.dashboardUnread?.update('requests', keysOf(pending));
      window.dashboardUnread?.setOverview('requests', pending.length);
      sync('allRequests', 'success');
      if (['pr', 'security'].includes(st.role))
        window.dashboardUnread?.update('entryPermits', keysOf(statuses.filter(item => item.type === 'entry_permit' && isPending(item))));
      const relevant = ['pr', 'security'].includes(st.role)
        ? statuses.filter(isActive)
        : st.role === 'english'
          ? statuses.filter(item => !['draft', 'changes_requested', 'pending_english'].includes(item.status))
          : statuses;
      window.dashboardUnread?.update('allRequests', keysOf(relevant));
      st.unreadAt = Date.now();
    } catch (error) {
      sync('requests', 'error', error.message);
      sync('allRequests', 'error', error.message);
    }
  }

  async function openOverview(mode, title, loadingText) {
    st.statusMode = mode;
    el('statusOverviewTitle').textContent = title;
    window.dashboardPanels?.show('statusOverviewDialog');
    if (Array.isArray(st.statusCache)) {
      await loadStatusOverview(st.statusCache);
      void refreshStatusInBackground();
    } else {
      showStatus({ text: loadingText });
      await loadStatusOverview();
    }
  }
  async function fetchStatusItems(force = false) {
    if (!force && Array.isArray(st.statusCache) && Date.now() - st.statusLoadedAt < FRESH_MS) return st.statusCache;
    const response = await fetch('/api/committee/status', { cache: 'no-store' });
    const items = await response.json();
    if (!response.ok) throw new Error(items.message || 'Could not load request statuses.');
    if (!Array.isArray(items)) throw new Error('Unexpected request status response.');
    storeStatus(items);
    return st.statusCache;
  }
  async function refreshStatusInBackground() {
    if (Array.isArray(st.statusCache) && Date.now() - st.statusLoadedAt < FRESH_MS) return;
    try {
      const previous = JSON.stringify(st.statusCache);
      const items = await fetchStatusItems(true);
      if (previous !== JSON.stringify(items) && statusDialog()?.open) await loadStatusOverview(items);
    } catch {
      /* Keep showing the last saved status list when refresh is unavailable. */
    }
  }
  async function loadStatusOverview(snapshot = null) {
    const list = el('statusOverviewList');
    if (!list) return;
    try {
      // "Sort by" pill above the list, the same control as the All Events list.
      if (!sortHost && !document.getElementById('statusOverviewSort') && !st.sortLabel) {
        st.sortLabel = document.createElement('label');
        st.sortLabel.className = 'miu-events-sort status-overview-sort';
        list.before(st.sortLabel);
        setSortHost(st.sortLabel);
      }
      const loaded = [...(snapshot || (await fetchStatusItems()))];
      st.lastStatusItems = loaded;
      const time = item => Date.parse(item.updatedAt || item.createdAt || item.date || '') || 0;
      const waiting = item => (String(item.status || '').startsWith('pending_') ? 0 : 1);
      let items = [...loaded].sort((a, b) =>
        st.sort === 'oldest' ? time(a) - time(b) : st.sort === 'status' ? waiting(a) - waiting(b) || time(b) - time(a) : time(b) - time(a)
      );
      const mode = st.statusMode,
        role = st.role;
      if (mode === 'restartable')
        items = items.filter(
          item =>
            !['draft', 'changes_requested', 'pending_english', 'pending_security'].includes(item.status) &&
            (role !== 'security' || item.type === 'entry_permit')
        );
      if (mode === 'entry_permits')
        items = items.filter(item => item.type === 'entry_permit' && (!['pr', 'security'].includes(role) || isPending(item)));
      if (mode === 'all')
        window.dashboardUnread?.update('allRequests', keysOf(['pr', 'security'].includes(role) ? items.filter(isActive) : items));
      if (mode === 'entry_permits' || (role === 'security' && mode === 'all'))
        window.dashboardUnread?.update('entryPermits', keysOf(items.filter(item => item.type === 'entry_permit' && isPending(item))));
      showStatus(
        items.length
          ? { items, key: ++st.keys }
          : {
              text:
                mode === 'restartable'
                  ? 'No requests to restart.'
                  : mode === 'entry_permits' && ['pr', 'security'].includes(role)
                    ? 'No entry permits waiting.'
                    : 'No requests yet.'
            }
      );
    } catch (error) {
      showStatus({ text: error.message });
    }
  }

  function openAttachmentPreview(src, alt) {
    const dialog = el('attachmentPreviewDialog'),
      picture = el('attachmentPreviewImage');
    if (!dialog || !picture || !src) return;
    dialog.querySelector('[data-video-attachment]')?.remove();
    picture.hidden = window.FeedMedia.isVideo(src);
    if (window.FeedMedia.isVideo(src)) {
      const container = document.createElement('div');
      container.dataset.videoAttachment = 'true';
      container.innerHTML = window.FeedMedia.render(src, alt, 'feed-attachment-media');
      picture.after(container);
    } else {
      picture.src = src;
      picture.alt = alt || 'Request attachment';
    }
    dialog.showModal();
  }

  // The request dialog: its frame buttons are set here as before; React draws the details grid.
  function openDetails(item, context = 'pending') {
    if (!item) return;
    if (item.workflow) {
      window.location.assign(`/pages/workflow.html?kind=content&id=${Number(item.id)}`);
      return;
    }
    const role = st.role,
      image = imageOf(item),
      statusContext = context === 'status';
    st.active = item;
    st.context = context;
    const canRestart = statusContext && canRestartFor(item, role);
    const canReturn = role === 'dean' && item.type !== 'entry_permit' && ['pending_dean', 'published'].includes(item.status);
    const approve = el('dialogApproveBtn');
    approve.hidden = statusContext;
    if (item.type === 'entry_permit' && role === 'security') approve.textContent = 'Approve & send back to Public Relations';
    else if (item.type === 'entry_permit' && role === 'pr') {
      const security = [...(item.workflowHistory || [])]
        .reverse()
        .find(event => event.role === 'security' && ['approve', 'request_edit', 'reject', 'restarted_review'].includes(event.action));
      approve.textContent =
        security?.action === 'approve' ? 'Final approval · Send to Dean of Student Life view' : 'Approve & send to Security';
    } else approve.textContent = 'Accept';
    el('dialogRejectBtn').hidden = statusContext;
    const changes = el('requestChangesBtn');
    changes.hidden = statusContext || !['pr', 'english', 'security'].includes(role);
    changes.textContent = 'Request edits';
    changes.dataset.dialogAction = 'request_edit';
    el('reopenRequestBtn').hidden = !canRestart;
    el('reopenRequestBtn').textContent = `Restart ${ROLE_NAMES[role] || ''} review`;
    const remove = el('deleteRequestBtn');
    if (remove) {
      remove.hidden = role !== 'dean' || item.type === 'entry_permit' || item.status === 'deleted';
      remove.textContent = `Delete ${typeLabel(item.type)}`;
    }
    const toPr = el('returnToPrBtn'),
      toEnglish = el('returnToEnglishBtn'),
      toSecurity = el('returnToSecurityBtn');
    if (toPr) {
      toPr.hidden = !canReturn;
      toPr.disabled = canReturn;
    }
    if (toEnglish) {
      toEnglish.hidden = !canReturn || item.type === 'entry_permit';
      toEnglish.disabled = canReturn;
    }
    if (toSecurity) {
      toSecurity.hidden = role !== 'dean' || !canReturn || item.type !== 'entry_permit';
      toSecurity.disabled = canReturn;
    }
    el('detailTitle').textContent = item.title || 'Untitled request';
    el('requestDialog').querySelector('.request-details-hero')?.classList.toggle('no-image', !image);
    const wrap = el('requestDetailImageWrap'),
      picture = el('requestDetailImage');
    if (wrap && picture) {
      wrap.hidden = !image;
      picture.alt = `${item.clubName || 'Club'} ${item.image || item.sponsorLogo ? 'request image' : 'logo'}`;
      if (image) picture.src = window.FeedMedia.poster(image);
    }
    flushSync(() => setDetails({ item, context, canReturn, canRestart, key: ++st.keys }));
    el('requestDialog').showModal();
  }
  async function deleteOwnComment(item) {
    if (!(await confirmAction('Delete your comment from this request?'))) return;
    try {
      const response = await fetch(`/api/committee/requests/${item.id}/comment`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not delete comment.');
      el('requestDialog').close();
      if (st.context === 'status') {
        await loadStatusOverview();
        await loadStatusDetails(item.id);
        return;
      }
      await loadRequests();
      const refreshed = st.requests.find(request => Number(request.id) === Number(item.id));
      if (refreshed) openDetails(refreshed);
    } catch (error) {
      alert(error.message);
    }
  }
  async function loadStatusDetails(id) {
    try {
      const response = await fetch(`/api/committee/status/${id}`, { cache: 'no-store' });
      const item = await response.json();
      if (!response.ok) throw new Error(item.message || 'Could not load request details.');
      openDetails(item, 'status');
    } catch (error) {
      alert(error.message);
    }
  }
  async function act(item, action, { fromDialog = false, source = 'queue', comment: typed = '', setBusy } = {}) {
    const comment = fromDialog ? el('dialogComment')?.value || '' : typed;
    if (item.workflow && action === 'request_edit') {
      openDetails(item);
      return;
    }
    if (action === 'request_edit' && !comment.trim()) {
      alert('Add a comment explaining the edits required.');
      return;
    }
    if (item.workflow && !new Set(item.workflowActions || []).has(action)) {
      alert('This action is not enabled for your current review stage.');
      return;
    }
    if (item.workflow && action === 'reject' && !comment.trim()) {
      alert('Add a comment explaining why you are rejecting this request.');
      return;
    }
    const dialogButtons = fromDialog ? [...el('requestDialog').querySelectorAll('[data-dialog-action], #sendCommentBtn')] : [];
    const busy = value => {
      setBusy?.(value);
      dialogButtons.forEach(button => {
        button.disabled = value;
      });
    };
    busy(true);
    try {
      const response = await fetch(
        item.workflow
          ? `/api/workflow/requests/content/${encodeURIComponent(item.id)}/decision`
          : `/api/committee/requests/${item.id}/action`,
        post(item.workflow ? { action, comment, revision: item.workflowRevision } : { action, comment })
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Action failed.');
      if (fromDialog && action === 'comment') {
        el('requestDialog').close();
        if (source === 'status') {
          await loadStatusDetails(item.id);
          return;
        }
        await loadRequests();
        const refreshed = st.requests.find(request => Number(request.id) === Number(item.id));
        if (refreshed) openDetails(refreshed);
      } else if (fromDialog) {
        el('requestDialog').close();
        st.active = null;
        await loadRequests();
      } else {
        await loadRequests();
        if (source === 'status') await loadStatusOverview();
      }
      await refreshBadges();
    } catch (error) {
      alert(error.message);
    } finally {
      busy(false);
    }
  }
  async function restartReview(item = st.active, typed = '', fromDialog = true, button = el('reopenRequestBtn')) {
    if (!item) return;
    const comment = fromDialog ? el('dialogComment')?.value.trim() : typed.trim();
    if (!comment) {
      alert('Add a comment before restarting review.');
      return;
    }
    button.disabled = true;
    try {
      const response = await fetch(`/api/committee/requests/${item.id}/reopen`, post({ comment }));
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not restart review.');
      if (fromDialog) {
        el('requestDialog').close();
        st.active = null;
      }
      await loadRequests();
      await loadStatusOverview();
    } catch (error) {
      alert(error.message);
    } finally {
      button.disabled = false;
    }
  }
  // Delete from the status list. (The old code reloaded the list with the text 'all', which drew junk rows.)
  async function deleteFromStatus(item) {
    if (!(await confirmAction(`Are you sure you want to delete this ${itemLabel(item)}? It will be removed from the published content.`)))
      return;
    fetch(`/api/committee/requests/${item.id}/action`, post({ action: 'delete', comment: '' }))
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Action failed');
        await loadRequests();
        if (['all', 'restartable'].includes(st.statusMode)) await loadStatusOverview();
      })
      .catch(error => alert(error.message));
  }
  async function deleteForGood(item) {
    try {
      if (!(await deleteRequest({ kind: 'content', id: item.id, title: item.title, type: item.type, revision: item.workflowRevision })))
        return;
      await loadRequests();
      if (statusDialog()?.open) await loadStatusOverview();
      await refreshBadges();
    } catch (error) {
      alert(error.message);
    }
  }
  async function returnToCommittee(target, button) {
    if (!st.active) return;
    const comment = el('dialogComment')?.value.trim() || '';
    if (!comment) {
      alert('Add a comment explaining why the request is being returned.');
      return;
    }
    button.disabled = true;
    try {
      const response = await fetch(`/api/committee/requests/${st.active.id}/return-to-committee`, post({ target, comment }));
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not return the request.');
      el('requestDialog').close();
      st.active = null;
      await loadRequests();
      if (statusDialog()?.open) await loadStatusOverview();
    } catch (error) {
      alert(error.message);
    } finally {
      button.disabled = false;
    }
  }
  async function deleteDeanContent() {
    if (!st.active) return;
    const item = st.active,
      label = itemLabel(item);
    if (
      !(await confirmAction(
        item.type === 'entry_permit'
          ? `Delete this ${label}? Its review history will be kept.`
          : `Delete this ${label}? It will be removed from the published content, and its review history will be kept.`
      ))
    )
      return;
    const button = el('deleteRequestBtn');
    button.disabled = true;
    try {
      const response = await fetch(`/api/committee/requests/${item.id}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not delete this content.');
      el('requestDialog').close();
      st.active = null;
      await loadRequests();
      if (statusDialog()?.open) await loadStatusOverview();
    } catch (error) {
      alert(error.message);
    } finally {
      button.disabled = false;
    }
  }

  // Review history (Dean): "Review All Edits" and sending an approved request back to a committee.
  async function loadReviewHistory(id) {
    const dialog = el('reviewHistoryDialog');
    if (!dialog || !el('reviewHistoryList')) return;
    setHistory({ text: 'Loading review history…' });
    el('reviewHistoryTitle').textContent = 'Review all edits';
    dialog.showModal();
    try {
      const response = await fetch(`/api/committee/status/${id}`, { cache: 'no-store' });
      const item = await response.json();
      if (!response.ok) throw new Error(item.message || 'Could not load review history.');
      st.historyItem = item;
      el('historyReturnPanel').hidden = true;
      el('reviewHistoryTitle').textContent = `Review All Edits · ${item.title || 'Untitled request'}`;
      setHistory({ item, focus: '' });
    } catch (error) {
      setHistory({ text: error.message });
    }
  }
  function openHistoryReturn(target) {
    st.historyTarget = target;
    flushSync(() => setHistory(current => (current?.item ? { ...current, focus: target } : current)));
    el('reviewHistoryList')
      .querySelector(`.review-history-entry[data-role="${target}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const name = ROLE_NAMES[target];
    const available = ['pending_dean', 'published', 'approved'].includes(st.historyItem?.status);
    el('historyReturnTitle').textContent = `Return request to ${name}`;
    el('historyReturnHelp').textContent = available
      ? `Write the required note for ${name}. The committee will see it; the club will only be notified that the request was returned.`
      : 'The request can be returned after it reaches Dean of Student Life review.';
    el('historyReturnComment').value = '';
    el('submitHistoryReturnBtn').textContent = `Send back to ${name}`;
    el('submitHistoryReturnBtn').disabled = true;
    const panel = el('historyReturnPanel');
    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  async function submitHistoryReturn() {
    const item = st.historyItem,
      comment = el('historyReturnComment')?.value.trim() || '';
    if (!item || !st.historyTarget) return;
    if (!comment) {
      alert('Write why the request is being returned to the department.');
      return;
    }
    const button = el('submitHistoryReturnBtn');
    button.disabled = true;
    try {
      const response = await fetch(`/api/committee/requests/${item.id}/return-to-committee`, post({ target: st.historyTarget, comment }));
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not return the request.');
      el('reviewHistoryDialog').close();
      st.historyItem = null;
      st.historyTarget = '';
      await loadRequests();
      if (statusDialog()?.open) await loadStatusOverview();
    } catch (error) {
      alert(error.message);
    } finally {
      button.disabled = false;
    }
  }

  const r = {
    role: () => st.role,
    act,
    openDetails,
    restartReview,
    loadStatusDetails,
    loadReviewHistory,
    deleteFromStatus,
    deleteForGood,
    deleteOwnComment,
    openAttachmentPreview,
    openHistoryReturn
  };

  useEffect(() => {
    const listeners = [];
    const on = (target, type, handler) => {
      if (!target) return;
      target.addEventListener(type, handler);
      listeners.push(() => target.removeEventListener(type, handler));
    };
    const dialog = el('requestDialog'),
      preview = el('attachmentPreviewDialog');
    on(el('detailsCancelBtn'), 'click', () => dialog.close());
    on(preview, 'click', event => {
      if (event.target === preview) preview.close();
    });
    on(preview, 'close', () =>
      preview.querySelectorAll('video').forEach(video => {
        video.pause();
        video.removeAttribute('src');
        video.load();
      })
    );
    dialog.querySelectorAll('[data-dialog-action]').forEach(button =>
      on(button, 'click', () => {
        if (st.active) act(st.active, button.dataset.dialogAction, { fromDialog: true });
      })
    );
    on(el('reopenRequestBtn'), 'click', () => restartReview(st.active));
    on(el('returnToPrBtn'), 'click', event => returnToCommittee('pr', event.currentTarget));
    on(el('returnToEnglishBtn'), 'click', event => returnToCommittee('english', event.currentTarget));
    on(el('returnToSecurityBtn'), 'click', event => returnToCommittee('security', event.currentTarget));
    on(el('deleteRequestBtn'), 'click', deleteDeanContent);
    on(el('openStatusOverviewBtn'), 'click', () => {
      if (st.role === 'security') window.dashboardUnread?.activate('entryPermits');
      return openOverview('all', 'All requests', 'Loading request statuses…');
    });
    on(el('openRestartOverviewBtn'), 'click', () => openOverview('restartable', 'Restart review', 'Loading requests…'));
    document.querySelectorAll('[data-entry-permit-overview]').forEach(button =>
      on(button, 'click', () => {
        const nav = document.querySelector('.committee-sidebar [data-entry-permit-overview]');
        if (nav && nav !== button) {
          nav.click();
          return undefined;
        } // the overview card opens the sidebar's own entry
        window.dashboardUnread?.activate('entryPermits');
        return openOverview('entry_permits', 'Entry permits', 'Loading entry permits…');
      })
    );
    on(el('overviewRestartsBtn'), 'click', () => el('openRestartOverviewBtn')?.click());
    on(el('closeStatusOverviewBtn'), 'click', () => window.dashboardPanels?.showOverview());
    on(el('closeReviewHistoryXBtn'), 'click', () => el('reviewHistoryDialog')?.close());
    on(el('cancelHistoryReturnBtn'), 'click', () => {
      el('historyReturnPanel').hidden = true;
      st.historyTarget = '';
    });
    on(el('submitHistoryReturnBtn'), 'click', submitHistoryReturn);
    on(el('historyReturnComment'), 'input', event => {
      el('submitHistoryReturnBtn').disabled =
        !['pending_dean', 'published', 'approved'].includes(st.historyItem?.status) || !event.currentTarget.value.trim();
    });
    on(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible' && st.role && Date.now() - st.unreadAt >= FRESH_MS) refreshBadges();
    });
    on(window, 'dashboard:refresh', () => {
      if (st.role) refreshBadges();
    });
    let timer = 0,
      stopped = false;
    whenReady(async () => {
      if (stopped || !(await ensureSession())) return;
      const pending = fetch('/api/committee/requests', { cache: 'no-store' });
      await Promise.all([loadRequests(pending, false), refreshBadges(pending)]);
      if (!stopped)
        timer = window.setInterval(() => {
          if (document.visibilityState === 'visible') refreshBadges();
        }, 30000);
    });
    return () => {
      stopped = true;
      window.clearInterval(timer);
      listeners.forEach(off => off());
    };
  }, []);

  const changeSort = event => {
    st.sort = event.target.value;
    setSort(st.sort);
    void loadStatusOverview(st.lastStatusItems);
  };
  const target = id => el(id);
  return (
    <>
      {queue &&
        target('requestsList') &&
        createPortal(
          queue.items ? queue.items.map(item => <QueueCard key={`${queue.key}:${item.id}`} item={item} r={r} />) : queue.text,
          target('requestsList')
        )}
      {sortHost &&
        createPortal(
          <>
            <span>Sort by:</span>
            <select id="statusOverviewSort" aria-label="Sort requests" value={sort} onChange={changeSort}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="status">Status</option>
            </select>
          </>,
          sortHost
        )}
      {status &&
        target('statusOverviewList') &&
        createPortal(
          status.items ? status.items.map(item => <StatusCard key={`${status.key}:${item.id}`} item={item} r={r} />) : status.text,
          target('statusOverviewList')
        )}
      {details &&
        target('requestDetails') &&
        createPortal(<RequestDetails key={details.key} open={details} r={r} />, target('requestDetails'))}
      {history &&
        target('reviewHistoryList') &&
        createPortal(
          history.item ? <ReviewHistory item={history.item} focus={history.focus} r={r} /> : history.text,
          target('reviewHistoryList')
        )}
    </>
  );
}
