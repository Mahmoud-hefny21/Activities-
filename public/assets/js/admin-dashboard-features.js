(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const params = () => new URLSearchParams(location.search);
  const link = (tool, query = '') => `/admin/${tool}${query ? '?' + query : ''}`;
  const words = value => (window.MiuUI?.plainWords || (text => String(text || '').replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ')))(value);
  // Readable values on every detail page: Yes/No instead of true/false, dates instead of raw timestamps.
  const isoDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
  const valueText = value => value == null || value === '' ? '—' : typeof value === 'boolean' ? (value ? 'Yes' : 'No')
    : typeof value === 'string' && isoDate.test(value) && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
    : Array.isArray(value) ? value.map(valueText).join(', ') : typeof value === 'object' ? Object.entries(value).map(([key, item]) => `${words(key)}: ${valueText(item)}`).join(' · ') : String(value);
  const safeUrl = value => /^(https?:\/\/|\/(?!\/)|data:image\/(?:png|jpeg|webp);base64,)/i.test(String(value || '')) ? value : '';
  const safeDocumentUrl = value => /^(?:https:\/\/|\/(?!\/)|data:application\/(?:pdf|msword|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|presentationml\.presentation));base64,)/i.test(String(value || '')) ? value : '';
  window.renderAdminDashboardFeature = async ({ id, data, request, read, escape, list, record, saveForm }) => {
    const host = $('toolContent');
    const panel = (title, content) => `<section class="v2-feature-card"><h2>${escape(title)}</h2>${content}</section>`;
    const details = pairs => `<dl class="v2-details">${pairs.map(([key, value]) => `<div><dt>${escape(words(key))}</dt><dd>${escape(valueText(value))}</dd></div>`).join('')}</dl>`;
    const input = (name, label, value = '', type = 'text', extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${extra}></label>`;
    const filters = (extra = '') => `<form method="get" class="v2-filter-form">${input('q', 'Search', params().get('q') || '', 'search')}${extra}<button type="submit" class="v2-action secondary">Apply filters</button></form>`;
    const matches = (...values) => window.MiuSearch.matchesSearch(params().get('q') || '', values);
    const action = async (button, message, fn) => {
      if (!await window.miuConfirmAction(message)) return;
      button.disabled = true;
      try { await fn(); }
      catch (error) { $('toolFeedback').textContent = error.message; $('toolFeedback').classList.add('is-error'); }
      finally { button.disabled = false; }
    };
    if (['club-feedback', 'university-feedback'].includes(id)) {
      const rows = await read(`/api/feedback/results/${id === 'club-feedback' ? 'club' : 'university'}`);
      const selected = rows.find(row => String(row.id) === params().get('target'));
      if (selected) {
        host.innerHTML = panel(selected.title, details([['Question', selected.question], ['Responses', selected.count], ['Average', selected.average == null ? 'Not rated' : `${Number(selected.average).toFixed(2)} / 5`]])
          + (selected.interaction === 'poll' ? list((selected.counts || []).map(option => record(option.option, `${option.count} votes`))) : list((selected.responses || []).map(response => record(response.email || 'Anonymous student evaluation', `${response.value} / 5 · ${response.comment || 'No comment'}${response.updatedAt ? ' · ' + new Date(response.updatedAt).toLocaleString() : ''}`)))));
      } else {
        const rated = params().get('rated') || '';
        host.innerHTML = filters(`<label>Responses<select name="rated"><option value="">All items</option><option value="yes" ${rated === 'yes' ? 'selected' : ''}>Has responses</option><option value="no" ${rated === 'no' ? 'selected' : ''}>No responses yet</option></select></label>`)
          + list(rows.filter(row => matches(row.title, row.question) && (!rated || (row.count > 0) === (rated === 'yes'))).map(row => record(row.title, `${row.count} responses${row.average == null ? '' : ` · ${Number(row.average).toFixed(2)} / 5`}${row.question ? ` · ${row.question}` : ''}`, `<a href="${link(id, 'target=' + encodeURIComponent(row.id))}">View responses</a>`)));
      }
    } else if (id === 'club-analytics') {
      await window.mountAdminClubAnalytics(host, { read, query: params().get('q') || '', matches, words, valueText });
    } else if (id === 'event-analytics') {
      await window.mountAdminEventAnalytics(host, { read, query: params().get('q') || '', matches, words, valueText });
    } else if (id === 'account-passwords') {
      host.innerHTML = panel('Set club or dashboard password', '<p class="v2-panel-note">Saving signs the account out of other devices.</p>'
        + `<form id="directPasswordForm" class="v2-form">${input('email', 'Account email', params().get('email') || '', 'email', 'required maxlength="254"')}${input('password', 'New password', '', 'password', 'required minlength="12" maxlength="200" autocomplete="new-password"')}${input('confirmPassword', 'Confirm password', '', 'password', 'required minlength="12" maxlength="200" autocomplete="new-password"')}<button class="v2-action" type="submit">Save new password</button></form>`);
      $('directPasswordForm').addEventListener('submit', event => saveForm(event, async form => {
        if (form.elements.password.value !== form.elements.confirmPassword.value) throw new Error('The passwords do not match.');
        const result = await request('/api/admin/accounts/password', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
        form.elements.password.value = ''; form.elements.confirmPassword.value = '';
        return result.message;
      }));
    } else if (id === 'admin-settings') {
      const settings = await request('/api/admin/login-settings');
      host.innerHTML = panel('Administrator identity', details([['Current administrator', settings.email], ['Settings', settings.editable ? 'Login changes are permitted on this local server.' : settings.environmentManaged ? 'This login is managed by the server environment.' : 'Login changes are available only from localhost.']]))
        + (settings.editable ? panel('Change administrator login', `<form id="administratorLoginForm" class="v2-form">${input('email', 'New administrator email', settings.email, 'email', 'required maxlength="254"')}${input('password', 'New password', '', 'password', 'required minlength="12" maxlength="200" autocomplete="new-password"')}${input('confirmPassword', 'Confirm password', '', 'password', 'required minlength="12" maxlength="200" autocomplete="new-password"')}<button class="v2-action" type="submit">Save administrator login</button></form>`) : '');
      $('administratorLoginForm')?.addEventListener('submit', event => saveForm(event, async form => {
        if (form.elements.password.value !== form.elements.confirmPassword.value) throw new Error('The passwords do not match.');
        const result = await request('/api/admin/setup', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
        if (result.savedToDatabase !== true) throw new Error(result.message || 'Administrator login was not confirmed as saved.');
        form.elements.password.value = ''; form.elements.confirmPassword.value = '';
        return `Administrator login saved for ${result.email}. Previous sessions have been signed out.`;
      }));
    } else if (id === 'website-content') {
      const [clubs, university] = await Promise.all(['/api/admin/dashboard-content-clubs', '/api/admin/university-content'].map(read));
      const type = params().get('type') || '';
      const rows = clubs.flatMap(club => ['events', 'posts', 'booths', 'sponsors'].flatMap(kind => (club[kind] || []).map((item, index) => ({ ...item, clubName: club.name, clubId: club.id, index, kind }))));
      rows.push(...university.map(item => ({ ...item, clubName: 'MIU', kind: 'university' })));
      const shown = rows.filter(item => (!type || item.kind === type) && matches(item.title, item.sponsorCompany, item.boothName, item.clubName, item.description));
      const shownTitle = item => item.title || item.sponsorCompany || item.boothName || '';
      const kindLabels = { events: 'Event', posts: 'Feed post', booths: 'Booth', sponsors: 'Sponsor', university: 'MIU update' };
      const audienceLabels = { all_students: 'All students', members: 'Club members only', club_members: 'Club members only' };
      const formatValue = (key, value) => key === 'attendanceAudience' ? (audienceLabels[value] || words(value)) : valueText(value);
      const editable = ['title', 'sponsorCompany', 'sponsorName', 'boothName', 'date', 'time', 'location', 'boothLocation', 'description', 'sponsorDescription', 'boothDescription'];
      const controls = (item, at) => item.kind === 'university'
        ? `<div class="v2-content-footer"><a class="v2-content-btn" href="${link('publishing')}">Edit in University publishing</a><button type="button" class="v2-content-btn is-danger" data-content-delete="${at}">Delete</button></div>`
        : `<div class="v2-content-footer"><button type="button" class="v2-content-btn" data-content-edit="${at}" aria-expanded="false">Edit</button><button type="button" class="v2-content-btn is-danger" data-content-delete="${at}">Delete</button></div>`
          + `<form class="v2-form v2-content-edit-form" data-content-form="${at}" hidden>${editable.filter(key => item[key] != null).map(key => /description/i.test(key)
            ? `<label>${escape(words(key))}<textarea name="${key}" maxlength="2000">${escape(item[key])}</textarea></label>`
            : input(key, escape(words(key)), item[key], key === 'date' ? 'date' : key === 'time' ? 'time' : 'text', 'maxlength="140"')).join('')}<div class="v2-content-edit-actions"><button class="v2-action" type="submit">Save changes</button></div></form>`;
      const renderCard = (item, at) => {
        const title = shownTitle(item) || 'Published item';
        const media = safeUrl(item.image || item.sponsorLogo);
        const description = item.description || item.boothDescription || item.sponsorDescription || '';
        const metaPairs = [
          ['Date', item.date || item.boothOpenDate],
          ['Time', item.time],
          ['Location', item.location || item.boothLocation],
          ...['registrationEnabled', 'attendanceEnabled', 'attendanceAudience', 'budget', 'sponsorCompany', 'sponsorContact', 'sponsorEmail', 'sponsorPhone', 'sponsorType', 'sponsorAmount', 'sponsorBenefits', 'sponsorNotes', 'boothPurpose', 'boothSize', 'boothEquipment', 'boothSetupDate', 'boothCloseDate', 'boothContact', 'boothNotes']
            .filter(key => item[key] != null && item[key] !== '')
            .map(key => [key, formatValue(key, item[key])])
        ].filter(([, value]) => value != null && value !== '' && value !== '—');
        const statusText = item.status || 'Published';
        const kindText = kindLabels[item.kind] || words(item.kind);
        return `<article class="v2-feature-card v2-content-card">`
          + `<header class="v2-content-card-head">`
          + `<div class="v2-content-badges"><span class="v2-content-club">${escape(item.clubName)}</span><span class="v2-content-type is-${escape(item.kind)}">${escape(kindText)}</span><span class="v2-content-status">${escape(statusText)}</span></div>`
          + `<h2>${escape(title)}</h2>`
          + `</header>`
          + (media ? `<div class="v2-content-media">${window.FeedMedia.render(media, title, 'v2-content-image')}</div>` : '')
          + (description ? `<p class="v2-content-desc">${escape(description)}</p>` : '')
          + (metaPairs.length ? `<dl class="v2-details v2-content-meta">${metaPairs.map(([key, value]) => `<div><dt>${escape(words(key))}</dt><dd>${escape(valueText(value))}</dd></div>`).join('')}</dl>` : '')
          + (safeDocumentUrl(item.sponsorAttachment) ? `<div class="v2-content-attachment"><a class="v2-action secondary" href="${escape(item.sponsorAttachment)}" target="_blank" rel="noopener noreferrer">View sponsor attachment</a></div>` : '')
          + controls(item, at)
          + `</article>`;
      };
      host.innerHTML = filters(`<label>Content type<select name="type"><option value="">All content</option>${['events', 'posts', 'booths', 'sponsors', 'university'].map(kind => `<option value="${kind}" ${type === kind ? 'selected' : ''}>${kindLabels[kind] || kind}</option>`).join('')}</select></label>`)
        + `<div class="v2-feature-grid v2-website-content-grid">${shown.map(renderCard).join('') || '<p class="v2-panel-note">No matching published content.</p>'}</div>`;
      const rerender = () => window.renderAdminDashboardFeature({ id, data, request, read, escape, list, record, saveForm });
      const itemUrl = (item, includeExpected = false) => {
        const base = `/api/admin/published-content/${encodeURIComponent(item.clubId)}/${item.kind}/${item.index}`;
        return includeExpected ? `${base}?expectedTitle=${encodeURIComponent(shownTitle(item))}` : base;
      };
      const showNotice = (text, isError = false) => {
        const fb = $('toolFeedback');
        if (fb) { fb.classList.toggle('is-error', isError); fb.textContent = text; }
        let toast = document.getElementById('adminActionToast');
        if (!toast) { toast = document.createElement('div'); toast.id = 'adminActionToast'; toast.className = 'v2-action-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast); }
        toast.textContent = text;
        toast.classList.toggle('is-error', isError);
        toast.classList.add('is-visible');
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => toast.classList.remove('is-visible'), 3600);
      };
      host.querySelectorAll('[data-content-edit]').forEach(button => button.addEventListener('click', () => {
        const form = host.querySelector(`[data-content-form="${button.dataset.contentEdit}"]`);
        form.hidden = !form.hidden; button.setAttribute('aria-expanded', String(!form.hidden));
        if (!form.hidden) form.querySelector('input, textarea')?.focus();
      }));
      host.querySelectorAll('[data-content-form]').forEach(form => form.addEventListener('submit', event => saveForm(event, async () => {
        const item = shown[Number(form.dataset.contentForm)];
        await request(itemUrl(item), { method: 'PUT', body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), expectedTitle: shownTitle(item) }) });
        window.adminDashboardData?.invalidate?.(); await rerender();
        showNotice('Changes saved.');
        return 'Changes saved.';
      })));
      host.querySelectorAll('[data-content-delete]').forEach(button => button.addEventListener('click', () => {
        const item = shown[Number(button.dataset.contentDelete)];
        void action(button, `Delete "${shownTitle(item) || 'this item'}"? It will be permanently removed from the website.`, async () => {
          const url = item.kind === 'university' ? `/api/admin/university-content/${encodeURIComponent(item.id)}` : itemUrl(item, true);
          await request(url, { method: 'DELETE', body: item.kind === 'university' ? undefined : JSON.stringify({ expectedTitle: shownTitle(item) }) });
          window.adminDashboardData?.invalidate?.(); await rerender();
          showNotice('Deleted from the website.');
        });
      }));
    } else if (id === 'profile') {
      const [account, photo] = await Promise.all(['/api/site/account-session', '/api/site/account-photo'].map(read));
      host.innerHTML = panel('Administrator account', details([['Name', account.name || 'Administrator'], ['Email', account.email], ['Role', account.role || 'admin']]))
        + panel('Account photo', `<div class="v2-profile-preview">${safeUrl(photo?.url) ? `<img class="v2-profile-photo" src="${escape(photo.url)}" alt="Your account photo">` : `<span class="v2-avatar">${escape((account.name || account.email || 'A').slice(0, 1).toUpperCase())}</span>`}</div><form class="v2-form" id="accountPhotoForm"><label>New account photo<input name="photo" type="file" accept="image/png,image/jpeg,image/webp" required></label><button class="v2-action" type="submit">Add / change photo</button></form>${photo?.url ? '<button id="deleteAccountPhoto" type="button" class="v2-action secondary">Delete photo</button>' : ''}`);
      $('accountPhotoForm').addEventListener('submit', event => saveForm(event, async form => {
        const image = await window.uploadImageToCloudinary(form.elements.photo.files[0], 'applicant');
        await request('/api/site/account-photo', { method: 'PUT', body: JSON.stringify({ url: image.url, publicId: image.publicId }) });
        form.reset(); window.dispatchEvent(new Event('miu:account-session-changed'));
        await window.renderAdminDashboardFeature({ id, request, read, escape, list, record, saveForm });
        return 'Account photo saved.';
      }));
      $('deleteAccountPhoto')?.addEventListener('click', event => action(event.currentTarget, 'Delete your account photo and return to your initial?', async () => {
        await request('/api/site/account-photo', { method: 'DELETE' });
        window.dispatchEvent(new Event('miu:account-session-changed'));
        await window.renderAdminDashboardFeature({ id, request, read, escape, list, record, saveForm });
      }));
    }
  };
})();
