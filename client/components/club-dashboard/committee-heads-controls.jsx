import { confirmAction } from '../shared/site-dialog.jsx';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { mountInHost } from '../../lib/mount.jsx';
import { ClubCommittees, CommitteeHeads, VicePresidents } from './committee-heads.jsx';

const headRoots = new WeakMap();
let revision = 0;

function setTabCount(id, count) {
  const badge = document.getElementById(id);
  if (!badge) return;
  badge.textContent = String(count);
  badge.hidden = !count;
}

export async function loadCommitteeHeads() {
  const [response] = await Promise.all([fetch('/api/club/heads'), loadCommitteeAvailability()]);
  if (!response.ok) throw new Error('Could not load committee heads.');
  const heads = await response.json();
  setTabCount('teamHeadsTabCount', heads.length);
  window.dashboardUnread?.update(
    'committeeHeads',
    heads.map(head => `${head.committee}:${head.email}`)
  );
  let root = headRoots.get(committeeHeadList);
  if (!root) {
    committeeHeadList.replaceChildren();
    root = createRoot(committeeHeadList);
    headRoots.set(committeeHeadList, root);
  }
  flushSync(() =>
    root.render(
      <CommitteeHeads
        key={++revision}
        heads={heads}
        onSave={saveCommitteeHead}
        onSavePermissions={saveHeadPermissions}
        onDelete={deleteCommitteeHead}
        onCancel={() => loadCommitteeHeads()}
      />
    )
  );
}

function vicePresidentFeedback(message, isError = false) {
  const feedback = document.getElementById('vicePresidentFeedback');
  feedback.textContent = message;
  feedback.classList.toggle('is-error', isError);
}

async function vicePresidentRequest(path, options, failure) {
  const response = await fetch('/api/club/vice-presidents' + path, options);
  const result = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(result.message || failure);
  return result;
}

export async function loadVicePresidents() {
  try {
    const people = await vicePresidentRequest('', { cache: 'no-store' }, 'Could not load vice presidents.');
    setTabCount('teamVpsTabCount', people.length);
    mountInHost(document.getElementById('vicePresidentList'), <VicePresidents people={people} onDelete={deleteVicePresident} />);
  } catch (error) {
    vicePresidentFeedback(error.message, true);
  }
}

async function deleteVicePresident(email) {
  if (
    !(await confirmAction({
      title: 'Remove this vice president?',
      message: `${email} loses the club dashboard. They stay in the club if they are a member.`,
      confirm: 'Remove',
      danger: true
    }))
  )
    return;
  try {
    await vicePresidentRequest('/' + encodeURIComponent(email), { method: 'DELETE' }, 'Could not remove this vice president.');
    vicePresidentFeedback('Vice president access removed.');
    await loadVicePresidents();
  } catch (error) {
    vicePresidentFeedback(error.message, true);
  }
}

async function loadCommitteeAvailability() {
  const list = document.getElementById('presidentCommitteeAvailability');
  const feedback = document.getElementById('committeeAvailabilityFeedback');
  if (!list || !feedback) return;
  try {
    const response = await fetch('/api/club/committees', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Could not load the committees.');
    mountInHost(
      list,
      <ClubCommittees committees={result.committees} general={result.general} onOffer={addCommittee} onRemove={removeCommittee} />
    );
    setTabCount('teamCommitteesTabCount', result.committees.length);
    document.getElementById('committeeHeadCount').textContent =
      `${result.committees.length} ${result.committees.length === 1 ? 'committee' : 'committees'}`;
    // The committees a new head can lead, kept on the one already chosen.
    const select = document.getElementById('committeeHeadName'),
      chosen = select.value;
    select.replaceChildren(
      new Option(result.committees.length ? 'Choose a committee' : 'Add a committee first', ''),
      ...result.committees.map(({ committee }) => new Option(committee, committee))
    );
    select.value = result.committees.some(({ committee }) => committee === chosen) ? chosen : '';
  } catch (error) {
    feedback.textContent = error.message;
    feedback.classList.add('is-error');
  }
}

function committeeFeedback(message, isError = false) {
  const feedback = document.getElementById('committeeAvailabilityFeedback');
  feedback.textContent = message;
  feedback.classList.toggle('is-error', isError);
}

// Everything on this dashboard that lists committees reads them again.
async function committeesChanged(message) {
  await loadCommitteeHeads();
  committeeFeedback(message);
  window.dispatchEvent(new CustomEvent('miu:committees-changed'));
}

async function committeeRequest(path, options, failure) {
  const response = await fetch('/api/club/committees' + path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || failure);
  return result;
}

async function addCommittee(name) {
  try {
    const { committee } = await committeeRequest(
      '',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ committee: name }) },
      'Could not add this committee.'
    );
    await committeesChanged(`${committee} was added. Students can choose it now; add its Head and Co-Head under “Committee heads”.`);
    document.getElementById('committeeHeadName').value = committee;
    return true;
  } catch (error) {
    committeeFeedback(error.message, true);
    return false;
  }
}

async function removeCommittee({ committee, heads, members }) {
  if (
    !(await confirmAction({
      title: `Remove the ${committee} committee?`,
      confirm: 'Remove committee',
      danger: true,
      list: [
        members
          ? `${members} ${members === 1 ? 'member stays' : 'members stay'} in the club as General members, marked “Needs committee assignment”.`
          : 'It has no members.',
        heads.length
          ? `${heads.map(head => head.email).join(', ')} ${heads.length === 1 ? 'loses' : 'lose'} the ${committee} dashboard.`
          : 'It has no head.',
        'Waiting applications stay with the club, and its questions leave the forms.'
      ]
    }))
  )
    return;
  try {
    const { moved } = await committeeRequest('/' + encodeURIComponent(committee), { method: 'DELETE' }, 'Could not remove this committee.');
    await committeesChanged(
      `${committee} was removed.${moved ? ` ${moved} ${moved === 1 ? 'member needs' : 'members need'} a new committee: open Club members to choose one.` : ''}`
    );
  } catch (error) {
    committeeFeedback(error.message, true);
  }
}

async function saveCommitteeHead(head, event) {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  try {
    const response = await fetch(`/api/club/heads/${encodeURIComponent(head.email)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        committee: formData.get('committee'),
        email: formData.get('email'),
        title: formData.get('title')
      })
    });
    const result = response.status === 204 ? {} : await response.json();
    if (!response.ok) throw new Error(result.message || 'Could not update this head.');
    committeeHeadFeedback.textContent =
      formData.get('committee') !== head.committee && result.applicationsMoved !== false
        ? 'Head account updated; existing applications moved to the new committee.'
        : 'Head account updated.';
    committeeHeadFeedback.classList.remove('is-error');
    await loadCommitteeHeads();
  } catch (error) {
    committeeHeadFeedback.textContent = error.message;
    committeeHeadFeedback.classList.add('is-error');
  }
}

// Answers with the reason when the permissions were not saved.
async function saveHeadPermissions(head, permissions) {
  try {
    const response = await fetch(`/api/club/heads/${encodeURIComponent(head.email)}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ permissions })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Could not save these permissions.');
    committeeHeadFeedback.textContent = `Permissions saved for ${head.email}. They apply right away.`;
    committeeHeadFeedback.classList.remove('is-error');
    await loadCommitteeHeads();
    return '';
  } catch (error) {
    return error.message;
  }
}

async function deleteCommitteeHead(head) {
  if (
    !(await confirmAction({
      title: `Remove this ${head.committee} ${head.title || 'Head'}?`,
      message: `${head.email} loses the committee dashboard. They stay in the club if they are a member.`,
      confirm: 'Remove',
      danger: true
    }))
  )
    return;
  try {
    const response = await fetch(`/api/club/heads/${encodeURIComponent(head.email)}`, { method: 'DELETE' });
    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.message || 'Could not delete this head.');
    }
    committeeHeadFeedback.textContent = 'Head account deleted. Existing applications remain with the club.';
    committeeHeadFeedback.classList.remove('is-error');
    await loadCommitteeHeads();
  } catch (error) {
    committeeHeadFeedback.textContent = error.message;
    committeeHeadFeedback.classList.add('is-error');
  }
}

export function initializeCommitteeHeads() {
  const manager = document.getElementById('presidentHeadManager');
  manager?.querySelectorAll('[data-team-tab-btn]').forEach(button => {
    button.addEventListener('click', () => {
      const tab = button.dataset.teamTabBtn;
      if (!tab) return;
      manager.dataset.teamTab = tab;
      manager.querySelectorAll('[data-team-tab-btn]').forEach(item => {
        if (item === button) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
    });
  });

  document.getElementById('createCommitteeForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget,
      button = form.querySelector('button');
    button.disabled = true;
    committeeFeedback('');
    if (await addCommittee(form.elements.committee.value)) form.reset();
    button.disabled = false;
  });

  document.getElementById('saveCommitteeAvailabilityBtn')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    const feedback = document.getElementById('committeeAvailabilityFeedback');
    button.disabled = true;
    feedback.textContent = '';
    feedback.classList.remove('is-error');
    try {
      const committees = [...document.querySelectorAll('#presidentCommitteeAvailability select[data-committee]')].map(select => ({
        committee: select.dataset.committee,
        status: select.value
      }));
      const response = await fetch('/api/club/committee-availability', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ committees })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not save committee availability.');
      feedback.textContent = 'Committee availability saved.';
    } catch (error) {
      feedback.textContent = error.message;
      feedback.classList.add('is-error');
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('createVicePresidentForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    button.disabled = true;
    vicePresidentFeedback('');
    try {
      const { email } = await vicePresidentRequest(
        '',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: new FormData(form).get('email') })
        },
        'Could not add this vice president.'
      );
      form.reset();
      vicePresidentFeedback(`${email} is now a vice president. They can sign in with their MIU Google account now.`);
      await loadVicePresidents();
    } catch (error) {
      vicePresidentFeedback(error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('createCommitteeHeadForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    committeeHeadFeedback.textContent = '';
    committeeHeadFeedback.classList.remove('is-error');
    const formData = new FormData(form);
    try {
      const response = await fetch('/api/club/heads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          committee: formData.get('committee'),
          email: formData.get('email'),
          title: formData.get('title')
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not create this committee head.');
      form.reset();
      const drawer = document.getElementById('addHeadDetails');
      if (drawer) drawer.open = false;
      committeeHeadFeedback.textContent = `${formData.get('title') === 'co_head' ? 'Co-head' : 'Head'} added for ${result.committee}. They can sign in with their MIU Google account now.`;
      await loadCommitteeHeads();
    } catch (error) {
      committeeHeadFeedback.textContent = error.message;
      committeeHeadFeedback.classList.add('is-error');
    }
  });
}
