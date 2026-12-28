// Save & submit feedback, site-wide. A success toast appears only after the server confirms a
// write (2xx); a failed write shows its error and leaves the form as the person typed it.
// While a save is in flight the button that started it shows a loading state and repeat
// submissions are blocked; forms flag unsaved edits until a save of that form succeeds.
(() => {
  if (window.MiuSaveFeedback || typeof window.fetch !== 'function') return;
  const nativeFetch = window.fetch.bind(window);
  // Writes that are not "saving" something the person entered: sign-in, tracking, uploads, likes, previews.
  const SILENT = [
    /\/api\/uploads\//,
    /visitor-ping/,
    /\/view$/,
    /(?:\/|-)logout$/,
    /(?:\/|-)login$/,
    /\/register$/,
    /\/verify$/,
    /\/api\/admin\/setup$/,
    /\/student-auth\//,
    /switch-dashboard$/,
    /qr-challenge$/,
    /\/api\/qr\/resolve-circle$/,
    /\/api\/quiz-analytics/,
    /\/notifications\/[^/]+\/(read|retry)$/,
    /^\/api\/saved(?:\/|$)/,
    /\/like$/,
    /cv-upload$/,
    /\/upload$/,
    /\/my-forms\/access$/,
    /\/preview(?:\/|$)/,
    /\/lookup(?:\/|$)/,
    // The attendance scanner shows its own result card.
    /^\/api\/reverse-attendance\/.+\/(?:scan|checkout)$/
  ];
  function mutationHasFailed(result) {
    return (
      result &&
      typeof result === 'object' &&
      (['ok', 'success', 'savedToDatabase', 'saved'].some(key => result[key] === false) ||
        Boolean(result.error) ||
        ['duplicate', 'device_used', 'verification_required', 'rejected', 'failed'].includes(result.result))
    );
  }

  function hasRecordIdentity(record) {
    const id = record?.id ?? record?._id ?? record?.key;
    return (Number.isSafeInteger(id) && id > 0) || (typeof id === 'string' && Boolean(id.trim()));
  }

  function describeSavedMutation(path, method = 'POST', body = null, result = null, status = 200) {
    const cleanPath = String(path || '').split('?')[0];
    const verb = String(method || 'POST').toUpperCase();
    if (
      !cleanPath.startsWith('/api/') ||
      !['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb) ||
      status < 200 ||
      status >= 300 ||
      SILENT.some(pattern => pattern.test(cleanPath)) ||
      mutationHasFailed(result)
    )
      return null;

    if (/^\/api\/attendance\/[A-Za-z0-9_-]{43}$/.test(cleanPath)) {
      return result?.savedToDatabase === true ? 'Attendance recorded' : null;
    }
    if (/^\/api\/committee\/attendance-reviews\/[^/]+\/[^/]+\/[^/]+\/approve$/.test(cleanPath)) {
      if (result?.action !== body?.action || !Number.isSafeInteger(result?.recordsUpdated) || result.recordsUpdated < 1) return null;
      if (result.action === 'note') return 'Attendance note saved';
      if (result.action === 'reject') return 'Attendance rejected';
      return result.action === 'approve' && ['sso', 'dean', 'complete'].includes(result.nextStage) ? 'Attendance approval recorded' : null;
    }
    if (/\/registrations(?:\/|$)/.test(cleanPath)) {
      if (verb === 'DELETE') return result?.cancelled === true && result.registered === false ? 'Registration cancelled' : null;
      if (verb === 'POST') return result?.registered === true ? (result.alreadyRegistered ? 'Already registered' : 'Registered') : null;
    }
    if (status === 202) {
      if (cleanPath === '/api/admin/workflows/messages' && hasRecordIdentity(result)) {
        if (result.channel === 'notification') return 'In-app notification saved';
        if (result.emailStatus === 'unconfigured') return 'Message saved. Email delivery is unavailable.';
        if (result.emailStatus === 'sent') return 'Email sent';
        if (['pending', 'sending'].includes(result.emailStatus)) return 'Queued for delivery';
        return null;
      }
      return result?.queued === true ? 'Queued for delivery' : null;
    }
    if (/^\/api\/(?:admin\/university-content|miu-events\/content)(?:\/\d+)?$/.test(cleanPath) && verb !== 'DELETE') {
      // These forms report publication after checking the public read.
      return null;
    }
    if (/^\/api\/club\/content\/[^/]+$/.test(cleanPath) && ['POST', 'PUT'].includes(verb)) {
      if (!hasRecordIdentity(result)) return null;
      if (body?.submit === true) return /^pending_/.test(result.status || '') ? 'Submitted for review' : null;
      return result.status === 'draft' ? 'Saved as draft' : null;
    }
    const workflowAction = /^\/api\/workflow\/requests\/[^/]+\/([^/]+)\/(decision|resubmit)$/.exec(cleanPath);
    if (workflowAction) {
      if (
        String(result?.id).toLowerCase() !== workflowAction[1].toLowerCase() ||
        !Number.isSafeInteger(body?.revision) ||
        result?.workflow?.revision !== body.revision + 1
      )
        return null;
      if (workflowAction[2] === 'resubmit') return result.workflow.state === 'review' ? 'Resubmitted for review' : null;
      const labels = {
        approve: 'Approval recorded',
        reject: 'Request rejected',
        request_changes: 'Changes requested',
        comment: 'Comment posted',
        forward: 'Request forwarded',
        assign: 'Reviewers assigned',
        remove_media: 'Media removed'
      };
      return Object.hasOwn(labels, body?.action) ? labels[body.action] : null;
    }
    const workflowSettings = /^\/api\/admin\/workflows\/([^/]+)$/.exec(cleanPath);
    if (workflowSettings && verb === 'PUT') {
      return result?.type === workflowSettings[1] &&
        Number.isSafeInteger(body?.version) &&
        result.version === body.version + 1 &&
        Array.isArray(result.config?.stages)
        ? 'Workflow saved'
        : null;
    }

    if (cleanPath === '/api/applications' && verb === 'POST') {
      return status === 201 &&
        hasRecordIdentity(result?.application) &&
        typeof result.managementToken === 'string' &&
        result.managementToken.trim()
        ? 'Application submitted'
        : null;
    }

    if (/^\/api\/speaker-requests(?:\/[^/]+\/resubmit)?$/.test(cleanPath) && ['POST', 'PATCH'].includes(verb)) {
      return hasRecordIdentity(result) && /^pending_/.test(result.status || '') ? 'Submitted for review' : null;
    }
    if (/^\/api\/public\/speaker-invites\/[^/]+\/submit$/.test(cleanPath)) {
      return result?.saved === true ? 'Response submitted' : null;
    }
    if (/^\/api\/post-event-reports\/reports\/[^/]+\/[^/]+(?:\/decision)?$/.test(cleanPath)) {
      const report = result?.report;
      if (!Number.isSafeInteger(body?.revision) || report?.revision !== body.revision + 1) return null;
      if (verb === 'PUT') {
        if (body.submit === true) return report.status === 'pending_dean' ? 'Report submitted for review' : null;
        return report.status === 'draft' ? 'Report saved as draft' : null;
      }
      if (body.action === 'request_changes') return report.status === 'changes_requested' ? 'Changes requested' : null;
      if (body.action === 'approve')
        return report.status === 'approved' || /^pending_/.test(report.status) ? 'Report approval recorded' : null;
      return null;
    }

    const form = /^\/api\/club\/(application|interview)-form$/.exec(cleanPath);
    if (form) return result?.version === undefined ? null : form[1] === 'application' ? 'Application form saved' : 'Interview form saved';

    const confirmed =
      status === 204 ||
      (result &&
        (['ok', 'success', 'savedToDatabase', 'saved', 'deleted', 'deletedFromDatabase', 'updated', 'sent', 'accepted'].some(
          key => result[key] === true
        ) ||
          hasRecordIdentity(result) ||
          ['application', 'assignment', 'comment', 'member', 'record', 'request', 'report', 'role', 'story', 'club'].some(key =>
            hasRecordIdentity(result[key])
          ) ||
          (Array.isArray(result) && result.length > 0 && result.every(hasRecordIdentity))));
    if (!confirmed) return null;

    if (/\/return\/answer$/.test(cleanPath)) return body?.accept ? 'Accepted' : 'Declined';
    if (/\/requests\/content\/[^/]+\/return$/.test(cleanPath)) return result?.waiting ? 'Sent' : 'Review restarted';
    if (/\/archive(?:\/|$)/.test(cleanPath)) return 'Archived';
    if (/\/restore(?:\/|$)/.test(cleanPath)) return 'Restored';
    if (/\/settings(?:\/|$)/.test(cleanPath) || /\/homepage(?:\/|$)/.test(cleanPath) || /\/club-order(?:\/|$)/.test(cleanPath))
      return 'Settings saved';
    if (/\/approve(?:\/|$)/.test(cleanPath)) return 'Approval recorded';
    if (/\/reject(?:\/|$)/.test(cleanPath)) return 'Rejected';
    if (/\/publish(?:\/|$)/.test(cleanPath)) return result?.public === true ? 'Published' : null;
    if (/\/status(?:\/|$)/.test(cleanPath)) return 'Status updated';
    if (/\/feedback(?:\/|$)/.test(cleanPath) && ['POST', 'PUT'].includes(verb)) return 'Feedback submitted';
    if (/\/comments(?:\/|$)/.test(cleanPath))
      return verb === 'DELETE' ? 'Comment deleted' : verb === 'PATCH' ? 'Comment updated' : 'Comment posted';
    if (/\/profile(?:\/|$)/.test(cleanPath)) return 'Profile saved';
    if (verb === 'DELETE') return 'Deleted';
    if (verb === 'PATCH') return 'Updated';
    if (verb === 'PUT') return 'Saved';
    if (body && typeof body === 'object' && body.id) return 'Updated';
    if (
      /\/(clubs|events|posts|booths|sponsors|roles|staff|supervisors|requests|invites|workflows)(?:\/|$)/.test(cleanPath) &&
      verb === 'POST'
    )
      return 'Created';
    return 'Saved';
  }

  const ICONS = {
    ok: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
    error:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    undo: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
    close:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'
  };
  let region,
    timer,
    hovered = false,
    undoing = false,
    currentToast = null;

  function clearToastTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
  }
  function hide() {
    clearToastTimer();
    undoing = false;
    currentToast = null;
    if (region) region.replaceChildren();
  }
  function scheduleHide(opts) {
    clearToastTimer();
    if (!opts || hovered || undoing) return;
    timer = setTimeout(hide, 3000);
  }

  // Keeps the message above every popup, also one that opens or closes while it shows. A modal <dialog> covers and
  // disables all that is outside it, so the message moves into the open one (its Undo and × work there) and out again.
  let onTop = null;
  function keepToastOnTop(node) {
    onTop?.disconnect();
    onTop = null;
    if (typeof node?.showPopover !== 'function') return;
    const place = first => {
      const shows = Boolean(node.querySelector('.saved-toast'));
      const modals = shows ? [...document.querySelectorAll('dialog:modal')].filter(dialog => dialog.getClientRects().length) : [];
      const home = modals.find(dialog => dialog === document.activeElement?.closest('dialog')) || modals.at(-1) || document.body;
      if (first || !node.isConnected || node.parentNode !== home) {
        if (node.isConnected && node.matches(':popover-open')) node.hidePopover();
        if (node.parentNode !== home) home.append(node);
        if (shows) {
          node.popover = 'manual';
          node.showPopover();
        }
      }
      if (!shows) {
        onTop?.disconnect();
        onTop = null;
      }
    };
    onTop = new MutationObserver(() => place(false));
    onTop.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    place(true);
  }
  window.miuKeepToastOnTop = keepToastOnTop;

  function showSavedToast(rawOptions) {
    const opts = typeof rawOptions === 'string' ? { title: rawOptions } : rawOptions && typeof rawOptions === 'object' ? rawOptions : {};
    const normalized = {
      title: typeof opts.title === 'string' && opts.title.trim() ? opts.title.trim() : 'Saved',
      variant: opts.variant === 'error' ? 'error' : 'ok',
      undoLabel: typeof opts.undoLabel === 'string' && opts.undoLabel.trim() ? opts.undoLabel.trim() : 'Undo',
      undoneTitle: typeof opts.undoneTitle === 'string' && opts.undoneTitle.trim() ? opts.undoneTitle.trim() : 'Undone',
      onUndo: typeof opts.onUndo === 'function' ? opts.onUndo : null,
      actionLabel: typeof opts.actionLabel === 'string' && opts.actionLabel.trim() ? opts.actionLabel.trim() : 'View',
      href: typeof opts.href === 'string' && opts.href.trim() ? opts.href.trim() : '',
      onAction: typeof opts.onAction === 'function' ? opts.onAction : null
    };
    if (window.__miuToastViewportActive) {
      hide();
      window.dispatchEvent(new CustomEvent('miu:saved-toast', { detail: normalized }));
      return;
    }
    if (!document.body) return;
    if (!region || !region.isConnected) {
      region = document.createElement('div');
      region.className = 'saved-toast-region';
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-atomic', 'true');
      document.body.append(region);
    }
    clearToastTimer();
    undoing = false;
    currentToast = normalized;

    const pill = document.createElement('div');
    pill.className = 'saved-toast' + (normalized.variant === 'error' ? ' is-error' : '');
    pill.setAttribute('role', 'status');
    pill.addEventListener('mouseenter', () => {
      hovered = true;
      clearToastTimer();
    });
    pill.addEventListener('mouseleave', () => {
      hovered = false;
      if (currentToast === normalized && !undoing) scheduleHide(normalized);
    });

    const icon = document.createElement('span');
    icon.className = 'saved-toast-icon';
    icon.innerHTML = normalized.variant === 'error' ? ICONS.error : ICONS.ok;
    const title = document.createElement('span');
    title.className = 'saved-toast-title';
    title.textContent = normalized.title;
    pill.append(icon, title);

    if (normalized.onUndo) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'saved-toast-undo';
      undoBtn.innerHTML = ICONS.undo;
      const undoText = document.createElement('span');
      undoText.textContent = normalized.undoLabel;
      undoBtn.append(undoText);
      undoBtn.addEventListener('click', async () => {
        if (undoing) return;
        undoing = true;
        clearToastTimer();
        undoBtn.disabled = true;
        undoText.textContent = 'Undoing…';
        try {
          await normalized.onUndo();
          undoing = false;
          showSavedToast({ title: normalized.undoneTitle || 'Undone', variant: 'ok' });
        } catch (error) {
          undoing = false;
          showSavedToast({ title: error?.message || 'Could not undo.', variant: 'error' });
        }
      });
      pill.append(undoBtn);
    } else if (normalized.href) {
      const link = document.createElement('a');
      link.className = 'saved-toast-action';
      link.href = normalized.href;
      link.textContent = normalized.actionLabel;
      link.addEventListener('click', hide);
      pill.append(link);
    } else if (normalized.onAction) {
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'saved-toast-action';
      actionBtn.textContent = normalized.actionLabel;
      actionBtn.addEventListener('click', () => {
        hide();
        normalized.onAction();
      });
      pill.append(actionBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'saved-toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', hide);
    pill.append(closeBtn);

    region.replaceChildren(pill);
    keepToastOnTop(region);
    scheduleHide(normalized);
  }

  // Backward-compatible wrapper for legacy callers.
  function toast(message, tone = 'success', action = null) {
    showSavedToast({
      title: message || 'Saved',
      variant: tone === 'error' ? 'error' : 'ok',
      actionLabel: action?.label,
      href: action?.href,
      onAction: action?.onAction,
      undoLabel: action?.undoLabel,
      undoneTitle: action?.undoneTitle,
      onUndo: action?.onUndo
    });
  }

  // The control that started the current action: a form submit or a button click.
  let trigger = null;
  const SAVE_WORDS =
    /\b(save|submit|update|publish|send|post|apply|confirm|approve|reject|create|add|delete|remove|register|request|resubmit|upload|import|archive|restore|end)\b/i;
  const busyForms = new WeakSet();
  document.addEventListener(
    'submit',
    event => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (busyForms.has(form)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      trigger = { form, button: event.submitter || form.querySelector('button[type="submit"], button:not([type])'), at: Date.now() };
    },
    true
  );
  document.addEventListener(
    'click',
    event => {
      const button = event.target.closest?.('button, [role="button"]');
      if (!button || button.type === 'submit') return;
      if (button.classList.contains('is-saving')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (SAVE_WORDS.test(button.textContent || button.getAttribute('aria-label') || ''))
        trigger = { form: button.closest('form'), button, at: Date.now() };
    },
    true
  );

  const active = new Map(); // button -> in-flight count
  function begin(current) {
    const { button, form } = current;
    if (form) busyForms.add(form);
    if (!button) return;
    const count = active.get(button) || 0;
    active.set(button, count + 1);
    if (count) return;
    button.dataset.miuWasDisabled = button.disabled ? '1' : '';
    button.disabled = true;
    button.classList.remove('is-saved');
    button.classList.add('is-saving');
    button.setAttribute('aria-busy', 'true');
  }
  function end(current, ok) {
    const { button, form } = current;
    if (form) {
      busyForms.delete(form);
      if (ok) markClean(form);
    }
    if (!button) return;
    const count = (active.get(button) || 1) - 1;
    if (count > 0) {
      active.set(button, count);
      return;
    }
    active.delete(button);
    button.classList.remove('is-saving');
    button.removeAttribute('aria-busy');
    if (button.dataset.miuWasDisabled !== '1') button.disabled = false;
    delete button.dataset.miuWasDisabled;
    if (ok && button.isConnected) {
      button.classList.add('is-saved');
      setTimeout(() => button.classList.remove('is-saved'), 1600);
    }
  }

  // Unsaved changes: only forms that save data (not search, sign-in or password forms).
  const tracksChanges = form =>
    form instanceof HTMLFormElement &&
    String(form.getAttribute('method') || '').toLowerCase() !== 'get' &&
    !form.matches('[role="search"], [data-no-unsaved]') &&
    !form.querySelector('input[type="password"], input[type="search"]') &&
    SAVE_WORDS.test(form.querySelector('button[type="submit"], button:not([type])')?.textContent || '');
  function markDirty(form) {
    if (form.dataset.miuUnsaved === '1') return;
    form.dataset.miuUnsaved = '1';
    const button = form.querySelector('button[type="submit"], button:not([type])');
    if (!button || form.querySelector('.miu-unsaved-flag')) return;
    const flag = document.createElement('span');
    flag.className = 'miu-unsaved-flag';
    flag.textContent = 'Unsaved changes';
    button.before(flag);
  }
  function markClean(form) {
    delete form.dataset.miuUnsaved;
    form.querySelectorAll('.miu-unsaved-flag').forEach(flag => flag.remove());
  }
  const onEdit = event => {
    const form = event.target.closest?.('form');
    if (event.isTrusted && tracksChanges(form) && !event.target.matches('[type="search"], [data-no-unsaved]')) markDirty(form);
  };
  document.addEventListener('input', onEdit, true);
  document.addEventListener('change', onEdit, true);
  document.addEventListener(
    'reset',
    event => {
      if (event.target instanceof HTMLFormElement) markClean(event.target);
    },
    true
  );

  function readSilentHeader(headers) {
    if (!headers) return false;
    if (headers instanceof Headers) return Boolean(headers.get('X-Miu-Silent'));
    return Boolean(headers['X-Miu-Silent'] || headers['x-miu-silent']);
  }

  window.fetch = async function saveAwareFetch(input, init) {
    let url, method;
    try {
      url = new URL(input instanceof Request ? input.url : input, location.href);
      method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    } catch {
      return nativeFetch(input, init);
    }
    const isSilent = readSilentHeader(init?.headers) || (input instanceof Request && readSilentHeader(input.headers));
    const watched =
      url.origin === location.origin &&
      url.pathname.startsWith('/api/') &&
      !['GET', 'HEAD', 'OPTIONS'].includes(method) &&
      !SILENT.some(pattern => pattern.test(url.pathname)) &&
      !isSilent;
    if (!watched) return nativeFetch(input, init);
    const current = trigger && Date.now() - trigger.at < 2500 ? trigger : { form: null, button: null };
    trigger = null;
    begin(current);
    let parsedBody = null;
    if (typeof init?.body === 'string') {
      try {
        parsedBody = JSON.parse(init.body);
      } catch {
        /* Not JSON. */
      }
    }
    let response;
    try {
      response = await nativeFetch(input, init);
    } catch (error) {
      end(current, false);
      if (error?.name !== 'AbortError') showSavedToast({ title: 'Not saved. Check your connection and try again.', variant: 'error' });
      throw error;
    }
    let payload = null;
    if (response.status !== 204) {
      try {
        payload = await response.clone().json();
      } catch {
        /* No confirmed JSON result. */
      }
    }
    const serverMessage = typeof payload?.message === 'string' ? payload.message.trim() : '';
    const title =
      response.ok && !response.redirected ? describeSavedMutation(url.pathname, method, parsedBody, payload, response.status) : null;
    end(current, Boolean(title));
    if (title) showSavedToast({ title, variant: 'ok' });
    else if ((!response.ok && response.status !== 401) || (mutationHasFailed(payload) && !/\/scan(?:\/|$)/.test(url.pathname))) {
      showSavedToast({ title: serverMessage && serverMessage.length <= 80 ? serverMessage : 'Not saved. Try again.', variant: 'error' });
    }
    return response;
  };
  window.showSavedToast = showSavedToast;
  window.MiuSaveFeedback = Object.freeze({ toast, showSavedToast, markClean, describeSavedMutation });
})();
