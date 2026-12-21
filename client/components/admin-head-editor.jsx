import { useState } from 'react';

const headUrl = head => '/api/admin/club-heads/' + encodeURIComponent(head.email);

function HeadChoice({ head, request, onRemove }) {
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!await window.miuConfirmAction('Remove this committee head role? Their other clubs and roles stay.')) return;
    setBusy(true);
    try {
      await request(headUrl(head) + '?clubId=' + encodeURIComponent(head.clubId), { method: 'DELETE' });
      onRemove(head);
    } catch (error) {
      document.getElementById('toolFeedback').textContent = error.message;
    } finally {
      setBusy(false);
    }
  }

  return <article className="v2-record">
    <div><strong>{head.email}</strong><p>{head.clubName}{' \u00b7 '}{head.committee}</p></div>
    <div className="v2-record-actions">
      <a href={`/admin/heads?email=${encodeURIComponent(head.email)}&club=${head.clubId}`}>Edit head</a>
      <button type="button" data-delete-head={head.email} data-club={head.clubId} disabled={busy} onClick={remove}>Remove head</button>
    </div>
  </article>;
}

export function AdminHeadList({ heads, request }) {
  const [remaining, setRemaining] = useState(heads);
  const remove = head => setRemaining(old => old.filter(item => item !== head));
  return <>
    <a className="v2-action" href="/admin/heads?email=new">Add committee head</a>
    <div className="v2-record-list">
      {heads.length ? remaining.map(head => <HeadChoice key={head.email + ':' + head.clubId} head={head} request={request} onRemove={remove} />)
        : <p className="v2-panel-note">No records to display.</p>}
    </div>
  </>;
}

export function AdminHeadEditor({ head, clubs, request, saveForm }) {
  const [current, setCurrent] = useState(head);

  function submit(event) {
    void saveForm(event, async form => {
      const payload = { ...Object.fromEntries(new FormData(form)), ...(current ? { clubId: current.clubId } : {}) };
      await request(current ? headUrl(current) : '/api/admin/club-heads', { method: current ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      const updated = { clubId: Number(payload.clubId), email: payload.email, committee: payload.committee };
      setCurrent(updated);
      const url = new URL(location.href);
      url.searchParams.set('email', payload.email);
      url.searchParams.set('club', updated.clubId);
      history.replaceState(history.state, '', url);
      return 'Head saved. They can sign in with Google now.';
    });
  }

  return <form id="headEditorForm" className="v2-form" onSubmit={submit}>
    <label>Club<select name="clubId" required disabled={Boolean(current)} defaultValue={head?.clubId}>
      {clubs.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}
    </select></label>
    <label>Head MIU Google email<input name="email" type="email" defaultValue={head?.email || ''} required maxLength={254}
      pattern="[a-zA-Z0-9._%+-]+@miuegypt[.]edu[.]eg" autoCapitalize="none" spellCheck={false} /></label>
    <label>Committee<input name="committee" type="text" defaultValue={head?.committee || ''} required maxLength={100} /></label>
    {current ? null : <label>Role<select name="title"><option value="head">Head</option><option value="co_head">Co-Head</option></select></label>}
    <p className="v2-panel-note">The head signs in with this MIU Google account. No password is needed.</p>
    <button className="v2-action" type="submit">Save head</button>
  </form>;
}
