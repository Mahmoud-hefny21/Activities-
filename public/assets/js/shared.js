// Shared browser primitives. Loaded synchronously before feature scripts.
// Policies stay explicit: no implicit headers, serialization, redirects or retries.
(() => {
  const escapeHtml = value =>
    String(value ?? '').replace(
      /[&<>"']/g,
      character =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;'
        })[character]
    );
  const createJsonClient =
    ({ defaults = {}, fallbackMessage, tolerateInvalidJson = true, includeStatus = false }) =>
    async (url, options) => {
      const response = await fetch(url, { ...defaults, ...options });
      const pending = response.json();
      const payload = await (tolerateInvalidJson ? pending.catch(() => ({})) : pending);
      if (!response.ok) {
        const error = new Error(payload.message || fallbackMessage);
        if (includeStatus) error.status = response.status;
        throw error;
      }
      return payload;
    };
  const button = (label, className, onClick) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.textContent = label;
    element.addEventListener('click', onClick);
    return element;
  };
  // Tapping outside any open <dialog> window closes it, like the calendar.
  // Kept open: windows marked data-keep-open, and windows where the person has
  // started typing, so a stray tap never loses a half-filled form.
  document.addEventListener('input', event => event.target.closest?.('dialog')?.setAttribute('data-edited', ''), true);
  document.addEventListener('close', event => event.target.removeAttribute?.('data-edited'), true);
  document.addEventListener('click', event => {
    const dialog = event.target;
    if (!(dialog instanceof HTMLDialogElement) || !dialog.open || !dialog.matches(':modal')) return;
    if (dialog.hasAttribute('data-keep-open') || dialog.hasAttribute('data-edited')) return;
    const box = dialog.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside && event.detail > 0) dialog.close();
  });
  // Visibility only. Feature owners retain focus, scroll locks and cleanup.
  // Existing CSS owns transitions; do not introduce timers or new animations.
  const modals = Object.freeze({
    open(element) {
      element.classList.remove('hidden');
    },
    close(element) {
      element.classList.add('hidden');
    }
  });
  function openListDialog(title, subtitle, content) {
    let dialog = document.getElementById('miuListDialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'miuListDialog';
      dialog.className = 'miu-list-dialog';
      dialog.setAttribute('aria-labelledby', 'miuListDialogTitle');
      dialog.innerHTML = `<header class="miu-list-dialog-header">
        <div><h2 id="miuListDialogTitle"></h2><p></p></div>
        <button type="button" class="miu-list-dismiss" aria-label="Close" autofocus>&times;</button>
      </header><div class="miu-list-dialog-body" tabindex="0" role="region" aria-labelledby="miuListDialogTitle"></div>`;
      dialog.querySelector('button').addEventListener('click', () => dialog.close());
      dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const bounds = dialog.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)
          dialog.close();
      });
      dialog.addEventListener('close', () => {
        if (!dialog.open) dialog.lastElementChild.replaceChildren();
      });
      document.body.append(dialog);
    }
    dialog.querySelector('h2').textContent = title;
    const caption = dialog.querySelector('p');
    caption.textContent = subtitle;
    caption.hidden = !subtitle;
    const body = dialog.lastElementChild;
    body.replaceChildren(content);
    body.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    return dialog;
  }
  // Plain words for internal codes, so pages never show values like "pending_pr" or "changes_requested".
  const PLAIN_WORDS = {
    draft: 'Draft',
    submitted: 'Submitted',
    pending: 'Pending',
    processing: 'Interviewed',
    new: 'New',
    review: 'Awaiting review',
    resubmitted: 'Resubmitted',
    supervisor: 'Faculty Advisor',
    pending_supervisor: 'Waiting for Faculty Advisor',
    pending_pr: 'Waiting for Public Relations',
    pending_english: 'Waiting for English Department',
    pending_security: 'Waiting for Security Office',
    pending_dean: 'Waiting for Dean of Student Life',
    pending_sso: 'Waiting for Student Support Office',
    pending_club: 'Waiting for the club',
    changes_requested: 'Needs corrections',
    approved: 'Approved',
    published: 'Published',
    scheduled: 'Approved & scheduled',
    rejected: 'Rejected',
    deleted: 'Deleted',
    removed: 'Removed',
    accepted: 'Accepted',
    reviewed: 'Reviewed',
    missing: 'Report required',
    open: 'Open',
    closed: 'Closed',
    full: 'Full',
    'opening-soon': 'Opening soon',
    unknown: 'Unknown',
    approve: 'Approved',
    reject: 'Rejected',
    request_changes: 'Corrections requested',
    request_edit: 'Edits requested',
    resubmit: 'Corrections resubmitted',
    comment: 'Comment added',
    forward: 'Escalated',
    assign: 'Reviewers assigned',
    automatic_forward: 'Moved on automatically',
    restarted_review: 'Review restarted',
    returned_to_pr: 'Returned to Public Relations',
    returned_to_english: 'Returned to English Department',
    returned_to_security: 'Returned to Security Office',
    draft_saved: 'Draft saved',
    all_students: 'All students',
    members: 'Club members only',
    entry_permit: 'Entry permit',
    year_plan: 'Year plan',
    speaker_miu: 'MIU speaker',
    speaker_public: 'External speaker'
  };
  const facultyAdvisorText = value =>
    String(value ?? '').replace(/\b(?:club )?supervisor(s)?\b/gi, (_word, plural) => (plural ? 'Faculty Advisors' : 'Faculty Advisor'));
  const plainWords = value => {
    const code = String(value ?? '').trim();
    if (!code) return '';
    if (PLAIN_WORDS[code]) return PLAIN_WORDS[code];
    const words = code
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .toLowerCase();
    return facultyAdvisorText(words.charAt(0).toUpperCase() + words.slice(1));
  };
  window.MiuUI = Object.freeze({
    escapeHtml,
    createJsonClient,
    button,
    modals,
    openListDialog,
    plainWords,
    facultyAdvisorText,
    attendanceEventRoleLabel(record) {
      return (
        { organizer: 'Organizer', usher: 'Usher', president: 'President', vice_president: 'Vice President', head: 'Head' }[
          record?.eventParticipation?.role
        ] || 'Attendee'
      );
    },
    initModalControls() {
      const closeButtonSelector =
        'button[aria-label*="close" i], button[aria-label*="exit" i], button[title*="close" i], button[class*="close" i], button[id*="close" i], .club-detail-close, .calendar-close-btn, .close-btn, .request-dialog-close, .club-feedback-dialog-close, .attachment-preview-close';
      const closeRailTargetSelector =
        '.request-dialog-inner, .calendar-panel, .modal-card, .event-modal-panel, .member-directory-inner, .member-dialog-inner, .status-overview-inner, .review-history-inner, .approval-checkpoint-more-inner, .attachment-preview-panel, .club-feedback-dialog, .attendance-review-panel, .committee-attendance-inner, .committee-availability-dialog, .attendance-review-dialog, .committee-sidebar, .president-sidebar, .student-dashboard-sidebar, .report-admin-sidebar';
      const moveCloseButtonToRail = button => {
        if (!(button instanceof HTMLElement) || button.closest('.modal-close-rail, .request-dialog-close-rail')) return;
        if (button.closest('.committee-inline-panel')) return;
        const panel = button.closest(closeRailTargetSelector);
        if (!panel) return;
        const rail = document.createElement('div');
        rail.className = 'modal-close-rail';
        panel.prepend(rail);
        rail.append(button);
      };
      const scanCloseButtons = root => {
        if (!(root instanceof Element)) return;
        if (root.matches(closeButtonSelector)) moveCloseButtonToRail(root);
        root.querySelectorAll(closeButtonSelector).forEach(moveCloseButtonToRail);
      };
      scanCloseButtons(document.documentElement);
      new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(scanCloseButtons))).observe(document.body, {
        childList: true,
        subtree: true
      });
    },
    initPasswordControls() {
      document.querySelectorAll('input[type="password"]').forEach(input => {
        if (input.dataset.passwordToggleInitialized === 'true') return;
        input.dataset.passwordToggleInitialized = 'true';
        const field = input.closest('.field-group, .modal-field') || input.parentElement;
        if (!field) return;
        field.classList.add('has-password-toggle');
        input.classList.add('password-toggle-input');
        const inputWrap = document.createElement('span');
        inputWrap.className = 'password-input-wrap';
        input.before(inputWrap);
        inputWrap.append(input);

        const toggle = document.createElement('button');
        toggle.className = 'password-visibility-toggle';
        toggle.type = 'button';
        toggle.setAttribute('aria-label', 'Show password');
        toggle.title = 'Show password';
        toggle.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
        toggle.addEventListener('click', () => {
          const reveal = input.type === 'password';
          const start = input.selectionStart;
          const end = input.selectionEnd;
          input.type = reveal ? 'text' : 'password';
          toggle.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
          toggle.title = reveal ? 'Hide password' : 'Show password';
          toggle.innerHTML = reveal
            ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a15.8 15.8 0 0 1-3.1 3.8"/><path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></svg>'
            : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
          input.focus();
          if (start !== null && end !== null) input.setSelectionRange(start, end);
        });
        inputWrap.append(toggle);
      });
    },
    initFormValidation() {
      const isAgeField = field => field.type !== 'hidden' && /(?:^|[-_ ])age(?:$|[-_ ])/i.test(`${field.name} ${field.id}`);
      const isMiuIdField = field => field.type !== 'hidden' && /universityid/i.test(`${field.name} ${field.id}`);
      const validateDataEntryForm = form => {
        if (!form) return true;
        let firstInvalid = null;
        for (const field of form.querySelectorAll('input, select, textarea')) {
          field.setCustomValidity('');
          const value = String(field.value || '');
          const trimmed = value.trim();
          let message = '';
          if (field.required && !trimmed && field.type !== 'file') message = 'This field is required.';
          if (!message && field.required && field.type === 'file' && !field.files.length) message = 'This field is required.';
          if (!message && trimmed && /(?:phone|tel)/i.test(`${field.name} ${field.id}`)) {
            const digits = value.replace(/\D/g, '');
            if (digits.length < 7 || digits.length > 15) message = 'Please enter a valid phone number.';
          }
          const studentFields = window.MiuStudentFields;
          if (!message && trimmed && isAgeField(field)) {
            const age = studentFields
              ? studentFields.normalizeAge(trimmed)
              : /^\d{1,3}$/.test(trimmed) && Number(trimmed) >= 16 && Number(trimmed) <= 100
                ? trimmed
                : null;
            if (age === null) message = studentFields?.AGE_HINT || 'Please enter a valid age between 16 and 100.';
            else field.value = age;
          }
          if (!message && trimmed && studentFields && isMiuIdField(field)) {
            const id = studentFields.normalizeMiuId(trimmed);
            if (!id) message = studentFields.MIU_ID_HINT;
            else field.value = id;
          }
          if (
            !message &&
            trimmed &&
            /(?:first.?name|last.?name|regName|contact)/i.test(`${field.name} ${field.id}`) &&
            !/^[\p{L}\p{M}\s.'’\-]+$/u.test(trimmed)
          )
            message = 'Numbers and inappropriate characters are not allowed in this field.';
          if (!message && trimmed && field.type === 'email' && !field.validity.valid) message = 'Please enter a valid email address.';
          if (message) {
            field.setCustomValidity(message);
            firstInvalid ||= field;
          }
        }
        const setupDate = form.querySelector('#boothSetupDateInput')?.value;
        const openDate = form.querySelector('#boothOpenDateInput')?.value;
        const closeDate = form.querySelector('#boothCloseDateInput')?.value;
        if (openDate && closeDate && closeDate < openDate) {
          const field = form.querySelector('#boothCloseDateInput');
          field.setCustomValidity('Closing date must be on or after the opening date.');
          firstInvalid ||= field;
        } else if (setupDate && openDate && openDate < setupDate) {
          const field = form.querySelector('#boothOpenDateInput');
          field.setCustomValidity('Opening date must be on or after the setup date.');
          firstInvalid ||= field;
        }
        if (firstInvalid) {
          firstInvalid.reportValidity();
          const feedback = form.querySelector('[aria-live], #formFeedback, #applicationFeedback');
          if (feedback) feedback.textContent = firstInvalid.validationMessage;
          return false;
        }
        if (!form.checkValidity()) {
          form.reportValidity();
          return false;
        }
        return true;
      };
      window.validateDataEntryForm = validateDataEntryForm;
      document.addEventListener(
        'input',
        event => {
          if (event.target.matches('input, textarea, select')) event.target.setCustomValidity('');
        },
        true
      );
      // Leaving an MIU ID or age field tidies it ("2406700" -> "2024/06700", "20 years" -> "20") or explains the format.
      document.addEventListener(
        'change',
        event => {
          const field = event.target,
            studentFields = window.MiuStudentFields;
          if (!studentFields || !field.matches?.('input') || !field.value.trim()) return;
          const miuId = isMiuIdField(field),
            age = isAgeField(field);
          if (!miuId && !age) return;
          const value = miuId ? studentFields.normalizeMiuId(field.value) : studentFields.normalizeAge(field.value);
          if (value) {
            field.value = value;
            field.setCustomValidity('');
            return;
          }
          field.setCustomValidity(miuId ? studentFields.MIU_ID_HINT : studentFields.AGE_HINT);
          field.reportValidity();
        },
        true
      );
      document.addEventListener(
        'submit',
        event => {
          if (!validateDataEntryForm(event.target)) event.preventDefault();
        },
        true
      );
    }
  });
})();
// Images that used to live in the code are now on Cloudinary; old records may still hold the local path.
window.MIU_LEGACY_IMAGES = {
  '/assets/img/brand/miu-campus-wide.webp': '/assets/img/brand/miu-campus-evening.webp',
  '/assets/img/brand/miu-campus.webp': '/assets/img/brand/miu-campus-evening.webp',
  '/assets/img/brand/miu-logo.webp':
    'https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp',
  '/assets/img/pics/acpc.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119898/miu-activities/static/pics/acpc.jpg',
  '/assets/img/pics/cdc.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119898/miu-activities/static/pics/cdc.jpg',
  '/assets/img/pics/dimas.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119900/miu-activities/static/pics/dimas.jpg',
  '/assets/img/pics/gamerslegacy.jpg':
    'https://res.cloudinary.com/dksecydgj/image/upload/v1796119901/miu-activities/static/pics/gamerslegacy.jpg',
  '/assets/img/pics/ieee.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119902/miu-activities/static/pics/ieee.jpg',
  '/assets/img/pics/ihepc.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119903/miu-activities/static/pics/ihepc.jpg',
  '/assets/img/pics/logo.svg.png': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png',
  '/assets/img/pics/msp.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119906/miu-activities/static/pics/msp.jpg',
  '/assets/img/pics/mun.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119909/miu-activities/static/pics/mun.jpg',
  '/assets/img/pics/tedx.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119913/miu-activities/static/pics/tedx.jpg',
  '/assets/img/pics/theater.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119915/miu-activities/static/pics/theater.jpg',
  '/assets/img/pics/tuners.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119917/miu-activities/static/pics/tuners.jpg',
  '/assets/img/pics/utopia.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119918/miu-activities/static/pics/Utopia.jpg'
};
// Smaller images for lists and cards: Cloudinary pictures are resized and compressed on the fly
// (f_auto,q_auto,w_N). Full-size views keep the original.
window.miuImage = function miuImage(value, width = 480) {
  if (typeof value !== 'string' || !value) return value;
  try {
    let url = new URL(value, location.origin);
    // The old campus photo was also saved with its Cloudinary address.
    const legacy = window.MIU_LEGACY_IMAGES[url.pathname.replace(/^.*\/static(?=\/brand\/miu-campus)/, `/assets/img`).toLowerCase()];
    if (legacy) url = new URL(legacy, location.origin);
    if (url.hostname === 'res.cloudinary.com' && /\/image\/upload\/v\d+\//.test(url.pathname)) {
      url.pathname = url.pathname.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width},c_limit/`);
      return url.href;
    }
    if (legacy) return legacy;
  } catch {
    /* keep the original */
  }
  return value;
};

window.isMiuEventLogo = function isMiuEventLogo(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const path = new URL(value, location.origin).pathname;
    return /\/(?:logo[.-]svg\.png|miu-logo(?:-dark)?\.(?:webp|png|svg))$/i.test(path);
  } catch {
    return false;
  }
};

// Club events use their upload or their own logo. Official events may use the red MIU logo.
window.miuEventPictures = function miuEventPictures(event, width = 480) {
  const clubLogo = event.clubImage;
  const miuLogo = window.MIU_LEGACY_IMAGES['/assets/img/brand/miu-logo.webp'];
  const cover = event.university && /\/logo[.-]svg\.png(?:[?#]|$)/i.test(event.image || '') ? miuLogo : event.image;
  const sources = [
    { value: cover, isLogo: event.image === clubLogo || event.image === event.organization?.image || window.isMiuEventLogo(event.image) },
    { value: event.university ? event.organization?.image || miuLogo : clubLogo, isLogo: true },
    { value: event.university ? miuLogo : null, isLogo: true }
  ];
  const seen = new Set();
  return sources.flatMap(({ value, isLogo }) => {
    if (typeof value !== 'string' || !value.trim() || (!event.university && window.isMiuEventLogo(value))) return [];
    const raw = value.trim();
    try {
      const url = new URL(raw, location.origin);
      if (!['http:', 'https:'].includes(url.protocol) && !/^data:image\//i.test(raw)) return [];
    } catch {
      return [];
    }
    const source = event.university && /\/logo[.-]svg\.png(?:[?#]|$)/i.test(raw) ? miuLogo : raw;
    const src = window.miuImage(source, width);
    if (seen.has(src)) return [];
    seen.add(src);
    return [{ src, isLogo }];
  });
};

window.openMiuEventPhoto = (() => {
  let viewer;
  return (picture, label) => {
    if (!picture?.src) return;
    if (!viewer) {
      viewer = document.createElement('dialog');
      viewer.className = 'event-photo-dialog';
      viewer.setAttribute('aria-label', 'Event image');
      viewer.innerHTML =
        '<form method="dialog"><button type="submit" aria-label="Close image" autofocus>&times;</button></form><img alt="">';
      viewer.addEventListener('click', event => {
        if (event.target === viewer) viewer.close();
      });
      document.body.append(viewer);
    }
    const image = viewer.querySelector('img');
    image.src = picture.src;
    image.alt = label || 'Event image';
    image.classList.toggle('is-logo', picture.isLogo);
    if (!viewer.open) viewer.showModal();
  };
})();

window.showMiuEventPicture = function showMiuEventPicture(image, event, width, frame = image) {
  const pictures = window.miuEventPictures(event, width);
  const show = index => {
    const picture = pictures[index];
    frame.hidden = !picture;
    image.classList.toggle('university-brand-image', picture?.isLogo === true);
    image.onerror = picture ? () => show(index + 1) : null;
    if (picture) image.src = picture.src;
    else image.removeAttribute('src');
  };
  show(0);
};

// Any popup picture (booth, sponsor, club logo) opens bigger in the same fixed-size viewer as event pictures.
document.addEventListener('click', event => {
  const image = event.target.closest?.(
    '#boothDetail .booth-sheet-logo img, #sponsorDetail .booth-sheet-logo img, #clubDetail .detail-logo-frame img'
  );
  if (!image?.getAttribute('src') || !window.openMiuEventPhoto) return;
  window.openMiuEventPhoto({ src: image.currentSrc || image.src, isLogo: true }, image.alt || 'Image');
});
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
// Keep the existing wide-cover treatment for unmarked posters with a plain backdrop.
document.addEventListener(
  'load',
  event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.matches('.miu-hub-cover > img.miu-hub-media')) return;
    const cover = img.parentElement;
    const src = img.currentSrc || img.src;
    if (img.dataset.coverChecked === src) return;
    if (img.classList.contains('university-brand-image')) return;
    img.dataset.coverChecked = src;
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(probe, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const edge = [];
        for (let k = 0; k < size; k += 1) {
          for (const [x, y] of [
            [k, 0],
            [k, size - 1],
            [0, k],
            [size - 1, k]
          ])
            edge.push(data.subarray((y * size + x) * 4, (y * size + x) * 4 + 4));
        }
        const seeThrough = edge.filter(c => c[3] < 200).length > edge.length / 4;
        const solid = edge.filter(c => c[3] >= 200);
        const avg = solid.length ? [0, 1, 2].map(i => Math.round(solid.reduce((sum, c) => sum + c[i], 0) / solid.length)) : [255, 255, 255];
        const spread = solid.length ? Math.max(...solid.map(c => Math.max(...[0, 1, 2].map(i => Math.abs(c[i] - avg[i]))))) : 0;
        if ((img.currentSrc || img.src) !== src) return;
        const boxRatio = cover.clientWidth / Math.max(1, cover.clientHeight);
        const imgRatio = probe.naturalWidth / Math.max(1, probe.naturalHeight);
        const cropped = Math.max(boxRatio / imgRatio, imgRatio / boxRatio) > 1.35;
        if (!cropped || !(seeThrough || spread < 20)) return;
        img.classList.add('university-brand-image');
        if (seeThrough) return; // see-through logo: keep white
        if (avg.every(v => v > 215)) return; // white or light edges: keep white
        let fill = avg;
        if (spread >= 30) {
          // Uneven background (e.g. a logo photographed on a blurry backdrop): use the logo's own main
          // colour from the middle of the image and fade the backdrop away (.is-uneven).
          const buckets = new Map();
          for (let y = 3; y < 21; y += 1) {
            for (let x = 3; x < 21; x += 1) {
              const o = (y * size + x) * 4;
              if (data[o + 3] < 200) continue;
              // Skip pixels that look like the backdrop, so the fill is the logo's own colour.
              if (Math.hypot(data[o] - avg[0], data[o + 1] - avg[1], data[o + 2] - avg[2]) < 45) continue;
              const key = [0, 1, 2].map(i => data[o + i] >> 5).join();
              const bucket = buckets.get(key) || { n: 0, sum: [0, 0, 0] };
              bucket.n += 1;
              [0, 1, 2].forEach(i => {
                bucket.sum[i] += data[o + i];
              });
              buckets.set(key, bucket);
            }
          }
          const top = [...buckets.values()].sort((p, q) => q.n - p.n)[0];
          if (top) fill = top.sum.map(v => Math.round(v / top.n));
          cover.classList.add('is-uneven');
        }
        cover.style.setProperty('background', `rgb(${fill.join(',')})`);
        cover.classList.add('has-logo-fill');
      } catch {
        /* image not readable: keep white */
      }
    };
    probe.src = src;
  },
  true
);
// Fixed-size cards (MIU Hub, Events, Booths, Sponsors): a description longer than its two lines gets
// a "Read more" button that opens the card's popup (or a text popup for cards without one).
(() => {
  const mark = () =>
    document.querySelectorAll('.miu-hub-card .miu-hub-description').forEach(text => {
      const more = text.querySelector('.miu-read-more');
      const over = text.scrollHeight > text.clientHeight + 2;
      if (over && !more) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'miu-read-more';
        button.setAttribute('aria-label', 'Read more');
        text.append(button);
      } else if (!over && more) more.remove();
    });
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      mark();
    });
  };
  const start = () => {
    new MutationObserver(records => {
      if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && !n.classList.contains('miu-read-more')))) schedule();
    }).observe(document.body, { childList: true, subtree: true });
    addEventListener('resize', schedule);
    schedule();
  };
  if (typeof MutationObserver !== 'function' || typeof document.addEventListener !== 'function') return;
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);

  document.addEventListener(
    'click',
    event => {
      const more = event.target.closest?.('.miu-read-more');
      if (!more) return;
      event.preventDefault();
      event.stopPropagation();
      const card = more.closest('.miu-hub-card');
      const open = card?.querySelector('.miu-hub-circle-btn');
      if (open) {
        open.click();
        return;
      }
      const dialog = document.createElement('dialog');
      dialog.className = 'miu-read-more-dialog';
      dialog.innerHTML = '<header><h2></h2><button type="button" aria-label="Close">×</button></header><p></p>';
      dialog.querySelector('h2').textContent = card?.querySelector('.miu-hub-title')?.textContent || '';
      dialog.querySelector('p').textContent = more.parentElement.textContent;
      dialog.querySelector('button').addEventListener('click', () => dialog.close());
      dialog.addEventListener('click', e => {
        if (e.target === dialog) dialog.close();
      });
      dialog.addEventListener('close', () => dialog.remove());
      document.body.append(dialog);
      dialog.showModal();
    },
    true
  );
})();

// Long lists: a container with data-collapse-after="N" shows its first N items and a
// "Show all (total)" button; pressing it shows the rest ("Show less" folds it again).
(() => {
  const apply = list => {
    const limit = Number(list.dataset.collapseAfter) || 5;
    const items = [...list.children].filter(child => !child.matches('.miu-collapse-toggle'));
    let toggle = list.nextElementSibling?.matches('.miu-collapse-toggle') ? list.nextElementSibling : null;
    if (items.length <= limit) {
      items.forEach(item => {
        item.hidden = false;
      });
      toggle?.remove();
      return;
    }
    const open = list.dataset.collapseOpen === 'true';
    items.forEach((item, index) => {
      item.hidden = !open && index >= limit;
    });
    if (!toggle) {
      toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'secondary-btn miu-collapse-toggle';
      toggle.addEventListener('click', () => {
        list.dataset.collapseOpen = String(list.dataset.collapseOpen !== 'true');
        apply(list);
      });
      list.after(toggle);
    }
    toggle.textContent = open ? 'Show less' : `Show all (${items.length})`;
    toggle.setAttribute('aria-expanded', String(open));
  };
  const scan = () => document.querySelectorAll('[data-collapse-after]').forEach(apply);
  let queued = false;
  const start = () => {
    new MutationObserver(records => {
      if (
        queued ||
        !records.some(
          record =>
            record.target.closest?.('[data-collapse-after]') ||
            [...record.addedNodes].some(
              node => node.nodeType === 1 && (node.matches('[data-collapse-after]') || node.querySelector?.('[data-collapse-after]'))
            )
        )
      )
        return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        scan();
      });
    }).observe(document.body, { childList: true, subtree: true });
    scan();
  };
  if (typeof MutationObserver !== 'function' || typeof document.addEventListener !== 'function') return;
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
// The header's bookmark is there only while something is saved (navigation.css). Remembered on the device, so it is right before the first paint.
(() => {
  if (typeof document === 'undefined' || !document.documentElement?.classList) return;
  const read = key => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const show = any => document.documentElement.classList.toggle('has-saved', any);
  show(read('miu:has-saved') === '1');
  window.miuShowSaved = inAccount => {
    const any = inAccount || ['miu-saved-posts', 'miu-saved-events'].some(key => (read(key) || '[]') !== '[]');
    show(any);
    try {
      localStorage.setItem('miu:has-saved', any ? '1' : '0');
    } catch {
      /* Storage is off: right until the next page. */
    }
  };
})();

// Selecting text in a popup and letting go outside it is not a click outside: the popup stays open.
(() => {
  if (typeof window.addEventListener !== 'function') return;
  let pressed = null;
  window.addEventListener(
    'pointerdown',
    event => {
      pressed = event.target;
    },
    true
  );
  window.addEventListener(
    'click',
    event => {
      const popup = event.target;
      if (pressed instanceof Node && pressed !== popup && popup.matches?.('dialog, [role="dialog"]') && popup.contains(pressed))
        event.stopImmediatePropagation();
      pressed = null;
    },
    true
  );
})();
// Every club logo on the site goes through here, so all of them, and any club added later, look the same:
// the artwork is trimmed, gets the same margin on every side, and its own background colour fills the tile.
// A new place that shows a club logo only needs its selector in `tiles` (and in the rule in 27-shared-page-parts.css).
(() => {
  const tiles = [
    '#clubGrid .club-image',
    '.miu-featured-image img',
    'img.miu-featured-image',
    '#clubDetail .detail-logo',
    '.club-profile-cover.is-logo',
    '.club-ref-mini-logo img',
    ':is(#boothDetail, #sponsorDetail) .booth-sheet-logo img',
    '.feed-story-logo img',
    'img.feed-author-image',
    '.miu-hub-publisher img',
    '.portal-club-publisher img',
    'img.university-brand-image',
    '.event-photo-dialog img.is-logo',
    '#applicationClubLogo',
    '#clubDashboardLogo',
    '#presidentSidebarLogo',
    '.collab-logos img',
    '.collab-mark img',
    '.feed-club-list img',
    '.fq-result img',
    '.my-form-logo',
    '.student-club-card img',
    '.req-card > img',
    '.supervisor-request-card > img',
    '.attendance-review-club-avatar img',
    '#requestDetailImage',
    '.about-logos img',
    '#supervisorRequestDetailImage',
    'img.ad-avatar:not(.is-photo)'
  ].join(', ');
  const MARGIN = 0.1,
    ROUND_MARGIN = 0.02; // a round logo already leaves the corners of its tile empty
  const sources = new WeakMap();
  // shortcut: unbounded per-page cache of data URLs, fine for the few dozen club logos a page shows.
  const fittedCache = new Map();
  // These two run for every pixel of a logo, so they build no lists; `from` is where the pixel starts in a long list of them.
  const distance = (a, b, from = 0) =>
    Math.max(Math.abs(a[from] - b[0]), Math.abs(a[from + 1] - b[1]), Math.abs(a[from + 2] - b[2]), Math.abs(a[from + 3] - b[3]));
  const white = (color, from = 0) => color[from + 3] > 240 && color[from] > 230 && color[from + 1] > 230 && color[from + 2] > 230;

  document.addEventListener(
    'load',
    ({ target: img }) => {
      if (!(img instanceof HTMLImageElement)) return;
      const src = img.currentSrc || img.src;
      const isLogo = img.matches(tiles);
      if (isLogo && (!src || sources.get(img) === src)) return;
      if (sources.has(img)) {
        img.style.removeProperty('--logo-tile-color');
        img.style.removeProperty('content');
        sources.delete(img);
      }
      if (!isLogo) return;
      sources.set(img, src);
      // Reuse the fitted artwork so re-rendered cards never show the raw image first.
      const apply = ({ color, content }) => {
        if (color) img.style.setProperty('--logo-tile-color', color);
        if (content) img.style.setProperty('content', content);
        img.dataset.logoReady = '';
      };
      if (fittedCache.has(src)) return apply(fittedCache.get(src));
      delete img.dataset.logoReady;

      const probe = new Image();
      probe.crossOrigin = 'anonymous';
      probe.onerror = () => {
        if ((img.currentSrc || img.src) === src) img.dataset.logoReady = '';
      };
      probe.onload = () => {
        if ((img.currentSrc || img.src) !== src || !img.matches(tiles)) return;
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 256 / Math.max(probe.naturalWidth, probe.naturalHeight));
          const w = (canvas.width = Math.max(1, Math.round(probe.naturalWidth * scale)));
          const h = (canvas.height = Math.max(1, Math.round(probe.naturalHeight * scale)));
          const ctx = canvas.getContext('2d', { willReadFrequently: true }); // read back at once: a GPU canvas stalls the page
          ctx.drawImage(probe, 0, 0, w, h);
          const pixels = ctx.getImageData(0, 0, w, h).data;
          const at = (x, y) => pixels.subarray((y * w + x) * 4, (y * w + x) * 4 + 4);
          const uniform = ([left, top, right, bottom]) => {
            const color = at(left, top);
            return [at(right, top), at(left, bottom), at(right, bottom)].every(sample => distance(sample, color) < 27) ? color : null;
          };
          const bounds = ([left, top, right, bottom], color) => {
            let minX = right,
              minY = bottom,
              maxX = left,
              maxY = top,
              count = 0;
            for (let y = top; y <= bottom; y++) {
              for (let x = left; x <= right; x++) {
                const pixel = (y * w + x) * 4;
                if (pixels[pixel + 3] < 32 || distance(pixels, color, pixel) < 36) continue;
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
                count++;
              }
            }
            return count >= 8 ? [minX, minY, maxX, maxY] : null;
          };

          // A soft smudge along an edge of the upload (a blurred frame) is not part of the logo: when clean rows or
          // columns separate it from the artwork, it is left out.
          const withoutFrame = (box, color) => {
            const [left, top, right, bottom] = box;
            const strongest = (x1, y1, x2, y2) => {
              let most = 0;
              for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) most = Math.max(most, distance(pixels, color, (y * w + x) * 4));
              return most;
            };
            // It starts at the very edge, stays pale, and ends in a clean line; real artwork is stronger than that.
            const skip = (size, line) => {
              if (line(0) < 8) return 0;
              for (let i = 0, seen = false; i < size * 0.15; i++) {
                const strength = line(i);
                if (strength > 130) return 0;
                if (strength >= 36) seen = true;
                else if (seen) return i;
              }
              return 0;
            };
            const t = top + skip(h, i => strongest(left, top + i, right, top + i));
            const b = bottom - skip(h, i => strongest(left, bottom - i, right, bottom - i));
            const inner = bounds([left, t, right, b], color);
            if (!inner) return null;
            const l = left + skip(w, i => strongest(left + i, inner[1], left + i, inner[3]));
            const r = right - skip(w, i => strongest(right - i, inner[1], right - i, inner[3]));
            return bounds([l, t, r, b], color);
          };

          // A circle: as wide as it is high, empty corners, and artwork all along its edge.
          const isRound = ([left, top, right, bottom], color) => {
            const rx = (right - left) / 2,
              ry = (bottom - top) / 2;
            if (Math.abs(rx / ry - 1) > 0.06) return false;
            const drawn = (angle, r) =>
              distance(at(Math.round(left + rx + rx * r * Math.cos(angle)), Math.round(top + ry + ry * r * Math.sin(angle))), color) >= 36;
            const angles = Array.from({ length: 48 }, (_, i) => (i * Math.PI) / 24);
            return (
              ![1, 3, 5, 7].some(i => drawn((i * Math.PI) / 4, 1.3)) &&
              angles.filter(angle => drawn(angle, 0.94) || drawn(angle, 0.97)).length >= 43
            );
          };

          const full = [0, 0, w - 1, h - 1];
          const outer = uniform(full);
          if (!outer) return;
          let crop = full;
          let fill = outer;
          // A badge's own colour, clearly apart from the upload's background: a cream background shaded a little is not one.
          const badge = color => color[3] > 240 && !white(color) && distance(color, outer) >= 36;
          if (white(outer) || outer[3] < 32) {
            crop = bounds(full, outer) || full;
            const [left, top, right, bottom] = crop;
            const insetX = Math.floor((right - left) * 0.12);
            const insetY = Math.floor((bottom - top) * 0.12);
            const inner = uniform([left + insetX, top + insetY, right - insetX, bottom - insetY]);
            if (inner && badge(inner)) fill = inner;

            if (white(outer) && fill === outer) {
              // A badge with rounded edges can still have white corners after trimming.
              const midX = Math.round((left + right) / 2);
              const midY = Math.round((top + bottom) / 2);
              const edges = [at(midX, top + insetY), at(midX, bottom - insetY), at(left + insetX, midY), at(right - insetX, midY)];
              const gray = edges.find(
                color =>
                  badge(color) &&
                  color[0] >= 85 &&
                  Math.max(...color.slice(0, 3)) - Math.min(...color.slice(0, 3)) < 20 &&
                  edges.filter(sample => distance(sample, color) < 24).length >= 3
              );
              if (gray) fill = gray;
            }

            if (white(outer) && h > w * 1.4) {
              // Some uploads include a square badge inside a tall white screenshot.
              const edge = Math.floor(w * 0.08);
              const middle = Math.floor(h / 2);
              const color = at(edge, middle);
              const saturated = Math.max(...color.slice(0, 3)) - Math.min(...color.slice(0, 3)) > 70;
              const matches = y => distance(at(edge, y), color) < 36 && distance(at(w - edge - 1, y), color) < 36;
              if (color[3] > 240 && saturated && matches(middle)) {
                let first = middle,
                  last = middle;
                while (first > 0 && matches(first - 1)) first--;
                while (last < h - 1 && matches(last + 1)) last++;
                const height = last - first + 1;
                if (height >= w * 0.75 && height <= w * 1.25) {
                  crop = [0, first, w - 1, last];
                  fill = color;
                }
              }
            }
          }

          if (fill[3] > 240) {
            img.style.setProperty('--logo-tile-color', `rgb(${fill.slice(0, 3).join(',')})`);
          } else if (outer[3] < 32) {
            let visible = 0,
              light = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              if (pixels[i + 3] < 160) continue;
              visible++;
              if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 200) light++;
            }
            if (visible && light / visible > 0.8) img.style.setProperty('--logo-tile-color', '#151d2d');
          }
          let margin = 0;
          if (fill === outer) {
            const artwork = withoutFrame(full, fill);
            if (!artwork) return;
            crop = artwork;
            margin = Math.ceil(Math.max(crop[2] - crop[0], crop[3] - crop[1]) * (isRound(crop, fill) ? ROUND_MARGIN : MARGIN));
          }
          const [x1, y1, x2, y2] = crop;
          const fitted = document.createElement('canvas');
          const sourceX = probe.naturalWidth / w;
          const sourceY = probe.naturalHeight / h;
          const cropWidth = (x2 - x1 + 1) * sourceX;
          const cropHeight = (y2 - y1 + 1) * sourceY;
          const outputScale = Math.min(1, 1600 / Math.max(cropWidth, cropHeight));
          const drawnWidth = Math.max(1, Math.round(cropWidth * outputScale));
          const drawnHeight = Math.max(1, Math.round(cropHeight * outputScale));
          const room = Math.round(margin * sourceX * outputScale);
          fitted.width = drawnWidth + room * 2;
          fitted.height = drawnHeight + room * 2;
          const fittedContext = fitted.getContext('2d', { willReadFrequently: true });
          fittedContext.imageSmoothingQuality = 'high';
          fittedContext.drawImage(probe, x1 * sourceX, y1 * sourceY, cropWidth, cropHeight, room, room, drawnWidth, drawnHeight);
          if (white(outer) && fill !== outer) {
            const image = fittedContext.getImageData(0, 0, fitted.width, fitted.height);
            for (let y = 0; y < fitted.height; y++) {
              for (const direction of [1, -1]) {
                let x = direction === 1 ? 0 : fitted.width - 1;
                while (x >= 0 && x < fitted.width) {
                  const offset = (y * fitted.width + x) * 4;
                  if (!white(image.data, offset)) break;
                  image.data[offset + 3] = 0;
                  x += direction;
                }
              }
            }
            fittedContext.putImageData(image, 0, 0);
          }
          img.style.setProperty('content', `url("${fitted.toDataURL()}")`);
        } catch {
          // Images that cannot be sampled still use centered contain sizing.
        } finally {
          const result = { color: img.style.getPropertyValue('--logo-tile-color'), content: img.style.getPropertyValue('content') };
          fittedCache.set(src, result);
          apply(result);
        }
      };
      probe.src = src;
    },
    true
  );
})();
// Easy date & time pickers: tap anywhere on a date/time input to open the native picker,
// plus compact 1-tap quick-select chips below form date/time inputs (works with React and classic forms).
(() => {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;

  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const setNativeValue = (input, val) => {
    if (valueSetter) valueSetter.call(input, val);
    else input.value = val;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const pad2 = n => String(n).padStart(2, '0');
  const isoDateOffset = days => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };

  const DATE_PRESETS = [
    { label: 'Today', value: () => isoDateOffset(0) },
    { label: 'Tomorrow', value: () => isoDateOffset(1) },
    { label: '+1 week', value: () => isoDateOffset(7) }
  ];
  const TIME_PRESETS = [
    { label: '10:00 AM', value: () => '10:00' },
    { label: '12:00 PM', value: () => '12:00' },
    { label: '2:00 PM', value: () => '14:00' },
    { label: '4:00 PM', value: () => '16:00' },
    { label: '6:00 PM', value: () => '18:00' }
  ];
  const formatLocalDateTime = d =>
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const DATETIME_PRESETS = [
    {
      label: 'In 1 hour',
      value: () => {
        const d = new Date(Date.now() + 3600000);
        d.setSeconds(0, 0);
        return formatLocalDateTime(d);
      }
    },
    {
      label: 'Tomorrow 10 AM',
      value: () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(10, 0, 0, 0);
        return formatLocalDateTime(d);
      }
    },
    {
      label: 'Tomorrow 2 PM',
      value: () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(14, 0, 0, 0);
        return formatLocalDateTime(d);
      }
    },
    {
      label: 'In 3 days',
      value: () => {
        const d = new Date();
        d.setDate(d.getDate() + 3);
        d.setHours(10, 0, 0, 0);
        return formatLocalDateTime(d);
      }
    }
  ];
  const isDateTimeType = type => type === 'date' || type === 'time' || type === 'datetime-local';

  // Close any open native date / time picker when clicking outside the input,
  // and open it only when clicking directly on the input (not its enclosing <label> or preset chips).
  document.addEventListener(
    'pointerdown',
    event => {
      const active = document.activeElement;
      if (!(active instanceof HTMLInputElement)) return;
      if (!isDateTimeType(active.type)) return;
      if (event.target === active) return;
      active.blur();
    },
    true
  );

  document.addEventListener('click', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (!isDateTimeType(input.type)) return;
    if (input.disabled || input.readOnly) return;
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker();
      } catch {
        /* Safari / unfocused fallback */
      }
    }
  });

  const bars = new WeakMap();
  const isEligible = input => {
    if (!(input instanceof HTMLInputElement)) return false;
    if (!isDateTimeType(input.type)) return false;
    if (input.closest('.report-filters')) return false; // reports look back: no "Tomorrow" there
    if (input.disabled || input.readOnly || input.hidden) return false;
    if (input.dataset.noPresets === 'true' || input.dataset.noPresets === '1') return false;
    if (input.closest('table, td, th, .filter-bar, .table-toolbar, .search-bar, .inline-filters')) return false;
    return true;
  };

  const syncBar = (input, bar) => {
    const current = input.value || '';
    const min = input.min || '';
    const max = input.max || '';
    bar.querySelectorAll('button[data-dt-preset]').forEach(btn => {
      const targetVal = btn.dataset.dtValue || '';
      const outOfRange = Boolean(targetVal && ((min && targetVal < min) || (max && targetVal > max)));
      btn.hidden = outOfRange;
      const active = Boolean(targetVal && current === targetVal);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const clearBtn = bar.querySelector('button[data-dt-clear]');
    if (clearBtn) clearBtn.hidden = !current || input.required;
  };

  const attach = input => {
    if (!isEligible(input)) return;
    const existing = bars.get(input);
    if (existing && existing.isConnected) {
      syncBar(input, existing);
      return;
    }
    const bar = document.createElement('div');
    bar.className = 'miu-dt-presets';
    bar.setAttribute('role', 'group');
    bar.setAttribute(
      'aria-label',
      input.type === 'date' ? 'Quick date choices' : input.type === 'datetime-local' ? 'Quick date and time choices' : 'Quick time choices'
    );
    const presets = input.type === 'date' ? DATE_PRESETS : input.type === 'datetime-local' ? DATETIME_PRESETS : TIME_PRESETS;
    presets.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'miu-dt-chip';
      btn.dataset.dtPreset = '1';
      btn.dataset.dtValue = item.value();
      btn.textContent = item.label;
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const val = item.value();
        btn.dataset.dtValue = val;
        setNativeValue(input, val);
        syncBar(input, bar);
        input.blur();
      });
      bar.append(btn);
    });
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'miu-dt-chip is-clear';
    clearBtn.dataset.dtClear = '1';
    clearBtn.textContent = 'Clear';
    clearBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      setNativeValue(input, '');
      syncBar(input, bar);
      input.blur();
    });
    bar.append(clearBtn);

    bar._miuInput = input;
    bars.set(input, bar);
    (input.closest('.date-time-picker, .entry-permit-picker') || input).after(bar);
    input.addEventListener('input', () => syncBar(input, bar));
    input.addEventListener('change', () => syncBar(input, bar));
    syncBar(input, bar);
  };

  const scan = () => {
    document.querySelectorAll('.miu-dt-presets').forEach(bar => {
      const linked = bar._miuInput;
      if (!linked || !linked.isConnected || !isEligible(linked)) bar.remove();
    });
    document.querySelectorAll('input[type="date"], input[type="time"], input[type="datetime-local"]').forEach(attach);
  };

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  };

  const start = () => {
    if (typeof MutationObserver === 'function') {
      new MutationObserver(records => {
        if (
          records.some(r => [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType === 1 && !n.classList?.contains('miu-dt-presets')))
        ) {
          schedule();
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
    scan();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
// Global custom MIU dropdown enhancer: turns native <select> controls across all pages into
// MIU-styled card dropdowns without moving the <select> out of React's DOM tree.
(function initMiuCustomSelects() {
  if (typeof document === 'undefined' || typeof HTMLSelectElement === 'undefined') return;
  const selectProtoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const enhanced = new WeakMap();
  let openState = null;

  const isEligible = select => {
    if (!(select instanceof HTMLSelectElement)) return false;
    if (select.multiple || Number(select.getAttribute('size')) > 1) return false;
    if (select.id === 'applicationSlot' || select.classList.contains('has-slot-picker')) return false;
    if (select.dataset.nativeSelect === 'true' || select.dataset.nativeSelect === '1') return false;
    if (select.hidden || select.classList.contains('hidden')) return false;
    return true;
  };

  const closeOpen = () => {
    if (!openState) return;
    const { ui, trigger, menu } = openState;
    ui.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    menu.remove();
    openState = null;
  };

  const syncSelect = select => {
    const state = enhanced.get(select);
    if (!state) return;
    const { ui, trigger, text } = state;
    const chosen = select.selectedOptions?.[0] || select.options?.[select.selectedIndex] || select.options?.[0];
    const label = chosen ? (chosen.textContent || '').trim() : 'Choose an option';
    const hasVal = Boolean(chosen && chosen.value !== '');
    text.textContent = label || 'Choose an option';
    trigger.classList.toggle('has-value', hasVal);
    trigger.disabled = Boolean(select.disabled);
    ui.hidden = Boolean(select.hidden || select.classList.contains('hidden'));
  };

  const positionMenu = (trigger, menu) => {
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 190), vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const flipUp = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(264, flipUp ? spaceAbove - 6 : spaceBelow - 6));
    menu.style.width = `${Math.round(width)}px`;
    menu.style.left = `${Math.round(left)}px`;
    menu.style.maxHeight = `${Math.round(maxHeight)}px`;
    if (flipUp) {
      menu.style.top = 'auto';
      menu.style.bottom = `${Math.round(vh - rect.top + 6)}px`;
    } else {
      menu.style.bottom = 'auto';
      menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    }
  };

  const openMenu = select => {
    const state = enhanced.get(select);
    if (!state || select.disabled) return;
    if (openState?.select === select) {
      closeOpen();
      return;
    }
    closeOpen();
    const { ui, trigger } = state;
    const menu = document.createElement('div');
    menu.className = 'miu-select-menu';
    menu.setAttribute('role', 'listbox');
    const currentValue = select.value;
    const options = [...select.options];
    options.forEach(opt => {
      if (opt.hidden) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'miu-select-option';
      btn.setAttribute('role', 'option');
      const selected = opt.value === currentValue && opt.index === select.selectedIndex;
      if (selected) btn.classList.add('is-selected');
      if (opt.value === '') btn.classList.add('is-placeholder');
      btn.setAttribute('aria-selected', String(selected));
      btn.disabled = Boolean(opt.disabled);
      const span = document.createElement('span');
      span.textContent = (opt.textContent || '').trim();
      btn.append(span);
      if (selected) {
        const check = document.createElement('span');
        check.className = 'miu-select-check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';
        btn.append(check);
      }
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        if (opt.disabled) return;
        const changed = select.selectedIndex !== opt.index || select.value !== opt.value;
        if (selectProtoDesc?.set) selectProtoDesc.set.call(select, opt.value);
        else select.value = opt.value;
        select.selectedIndex = opt.index;
        syncSelect(select);
        closeOpen();
        if (changed) {
          select.dispatchEvent(new Event('input', { bubbles: true }));
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      menu.append(btn);
    });
    const host = select.closest('dialog[open]') || document.body;
    host.append(menu);
    positionMenu(trigger, menu);
    ui.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    openState = { select, ui, trigger, menu };
    const activeEl = menu.querySelector('.miu-select-option.is-selected');
    // Scrolling a parent dialog would trigger the outside-scroll dismissal below.
    if (activeEl) {
      const bottom = activeEl.offsetTop + activeEl.offsetHeight;
      if (bottom > menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
    }
  };

  const attach = select => {
    if (!isEligible(select)) {
      const prev = enhanced.get(select);
      if (prev) {
        if (openState?.select === select) closeOpen();
        prev.ui.remove();
        prev.observer.disconnect();
        select.classList.remove('miu-select-native');
        enhanced.delete(select);
      }
      return;
    }
    if (enhanced.has(select)) {
      const prev = enhanced.get(select);
      if (prev.ui.isConnected) {
        syncSelect(select);
        return;
      }
      prev.observer.disconnect();
      enhanced.delete(select);
    }
    const ui = document.createElement('div');
    ui.className = 'miu-select-ui';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'miu-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const text = document.createElement('span');
    text.className = 'miu-select-trigger-text';
    const caret = document.createElement('span');
    caret.className = 'miu-select-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';
    trigger.append(text, caret);
    trigger.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      openMenu(select);
    });
    ui.append(trigger);
    ui._miuSelect = select;
    select.classList.add('miu-select-native');
    select.tabIndex = -1;
    select.after(ui);

    const observer = new MutationObserver(() => syncSelect(select));
    observer.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden', 'class', 'selected']
    });
    select.addEventListener('change', () => syncSelect(select));
    select.addEventListener('input', () => syncSelect(select));
    enhanced.set(select, { ui, trigger, text, observer });
    syncSelect(select);
  };

  // Keep trigger synced whenever JS sets select.value programmatically.
  if (selectProtoDesc?.set && selectProtoDesc.configurable) {
    Object.defineProperty(HTMLSelectElement.prototype, 'value', {
      configurable: true,
      enumerable: selectProtoDesc.enumerable,
      get: selectProtoDesc.get,
      set(val) {
        selectProtoDesc.set.call(this, val);
        if (enhanced.has(this)) syncSelect(this);
      }
    });
  }

  document.addEventListener(
    'click',
    event => {
      const label = event.target?.closest?.('label');
      if (!label || event.target.closest('.miu-select-ui, .miu-select-menu, .slot-picker-dropdown')) return;
      const ctrl = label.control;
      if (!(ctrl instanceof HTMLSelectElement)) return;
      if (enhanced.has(ctrl)) {
        event.preventDefault();
        openMenu(ctrl);
      } else if (ctrl.classList.contains('has-slot-picker')) {
        event.preventDefault();
        document.querySelector('#applicationSlotPicker .slot-picker-trigger')?.click();
      }
    },
    true
  );

  document.addEventListener(
    'pointerdown',
    event => {
      if (!openState) return;
      if (openState.menu.contains(event.target) || openState.ui.contains(event.target)) return;
      closeOpen();
    },
    true
  );
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && openState) closeOpen();
  });
  window.addEventListener(
    'resize',
    () => {
      if (openState) positionMenu(openState.trigger, openState.menu);
    },
    { passive: true }
  );
  window.addEventListener(
    'scroll',
    event => {
      if (!openState) return;
      if (openState.menu.contains(event.target)) return;
      closeOpen();
    },
    { capture: true, passive: true }
  );

  const scan = () => {
    document.querySelectorAll('.miu-select-ui').forEach(ui => {
      const linked = ui._miuSelect;
      if (!linked || !linked.isConnected) {
        if (openState?.ui === ui) closeOpen();
        ui.remove();
      }
    });
    document.querySelectorAll('select').forEach(attach);
  };

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  };

  const start = () => {
    if (typeof MutationObserver === 'function') {
      new MutationObserver(records => {
        if (
          records.some(r =>
            [...r.addedNodes, ...r.removedNodes].some(
              n => n.nodeType === 1 && !n.classList?.contains('miu-select-ui') && !n.classList?.contains('miu-select-menu')
            )
          )
        ) {
          schedule();
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
    scan();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
// Marks a page that is taller than the window (theme.css keeps the scrollbar's space only there).
(() => {
  const start = () => {
    const root = document.documentElement;
    // While the page is still filling, being short means nothing yet. A short page is only remembered: taking the
    // space away while someone reads would move the page.
    let settled = false;
    const mark = () => {
      const key = 'miu-short:' + location.pathname;
      const tall = root.scrollHeight > root.clientHeight;
      try {
        if (tall) localStorage.removeItem(key);
        else if (localStorage.getItem(key)) root.removeAttribute('data-scrolls');
        else if (settled) localStorage.setItem(key, '1');
      } catch {
        /* Not remembered. */
      }
      if (tall) root.setAttribute('data-scrolls', '');
    };
    const settle = () =>
      setTimeout(() => {
        settled = true;
        mark();
      }, 1500);
    if (document.readyState === 'complete') settle();
    else window.addEventListener('load', settle);
    if (typeof ResizeObserver === 'function') new ResizeObserver(mark).observe(document.body);
    window.addEventListener('resize', mark);
    mark();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
