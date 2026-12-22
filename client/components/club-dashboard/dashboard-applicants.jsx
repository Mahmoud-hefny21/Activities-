const text = value => String(value ?? '');
export const detailOr = value => text(value || 'Not provided');

export function RecentApplicants({ applications, committee, formatDate, onReview }) {
  if (!applications.length) return <p className="president-recent-empty">No applicants yet. New submissions will appear here.</p>;
  return applications.map((app, index) => {
    const processing = app.interviewed && app.status === 'pending';
    const id = Number(app.id);
    return <article key={index} className="president-recent-applicant">
      <div><strong>{text(app.studentName || 'Applicant')}</strong><span>{[app.committee || committee || 'Unassigned committee', app.major, formatDate(app.createdAt)].filter(Boolean).join(' \u00b7 ')}</span></div>
      <span className={'badge ' + text(app.status) + (processing ? ' processing' : '')}>{processing ? 'Interviewed \u00b7 pending' : text(app.status)}</span>
      <button className="secondary-btn" type="button" data-overview-review={String(id)} onClick={() => onReview(id)}>Review</button>
    </article>;
  });
}

export function InterviewRows({ upcoming, committee, onSelect }) {
  if (!upcoming.length) return <p className="head-empty">No interviews scheduled yet. Applicants choose an interview time when they apply.</p>;
  const today = new Date().toDateString();
  return upcoming.map(({ app, slot }, index) => {
    const id = Number(app.id);
    const applicantCommittee = app.committee || committee;
    return <button key={index} type="button" className="head-next-item" data-head-interview={String(id)} onClick={() => onSelect(id)}>
      <span className="head-next-time">{text(slot.time)}</span>
      <span className="head-next-copy"><strong>{text(app.studentName || 'Candidate Interview')}</strong><span>
        {[slot.day, applicantCommittee && applicantCommittee + ' Committee'].filter(Boolean).join(' \u00b7 ')}
      </span></span>
      <span className="head-next-pill">{slot.date.toDateString() === today ? 'Today' : 'Upcoming'}</span>
    </button>;
  });
}

function PresidentApplicant({ app, committee, onReview, onDelete }) {
  const id = Number(app.id);
  const processing = app.status === 'pending' && app.interviewed;
  return <article className="application-card head-applicant-card">
    <header className="head-applicant-header">
      <div className="head-applicant-identity">
        <h4>{text(app.studentName || 'Applicant')}</h4>
        <p>{[app.committee || committee, app.major].filter(Boolean).join(' \u00b7 ') || 'Club applicant'}</p>
      </div>
      <span className={'badge ' + text(app.status) + (processing ? ' processing' : '')}>{processing ? 'Interviewed \u00b7 pending' : text(app.status)}</span>
    </header>
    <div className="head-applicant-details">
      <div><span>MIU ID</span><strong>{detailOr(window.MiuStudentFields?.displayMiuId(app.universityId, app.email) ?? app.universityId)}</strong></div>
      <div><span>Email</span><strong>{detailOr(app.email)}</strong></div>
      <div><span>Phone</span><strong>{detailOr(app.phone)}</strong></div>
      <div><span>Interview slot</span><strong>{text(app.slot || 'Not selected')}</strong></div>
    </div>
    <div className="card-actions head-applicant-actions">
      <button className={'preview-btn' + (app.interviewed ? ' is-preview' : ' is-interview')} data-action="preview" data-id={String(id)} onClick={() => onReview(id)}>{app.interviewed ? 'Preview' : 'Interview Now'}</button>
      <button className="delete-btn" data-action="delete" data-id={String(id)} onClick={() => onDelete(id)}>Delete</button>
    </div>
  </article>;
}

function HeadApplicant({ app, onReview, onDelete }) {
  const id = Number(app.id);
  const name = text(app.studentName || 'Applicant');
  const [label, tone] = app.status === 'pending'
    ? (app.interviewed ? ['Interviewed', 'interviewed'] : ['Pending', 'pending'])
    : [{ accepted: 'Accepted', rejected: 'Rejected', removed: 'Removed' }[app.status] || app.status, app.status];
  return <article className="head-applicant-row">
    <button type="button" className="head-applicant-open" data-action="preview" data-id={String(id)}
      aria-label={app.interviewed ? 'Preview ' + name + '\u2019s interview' : 'Interview ' + name} onClick={() => onReview(id)}>
      <span className="head-applicant-avatar">
        {/^https:\/\//i.test(app.photo || '')
          ? <img src={text((window.miuImage || String)(app.photo, 96))} alt="" loading="lazy" decoding="async" />
          : <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>}
      </span>
      <span className="head-applicant-text"><strong>{name}</strong><span>{text(app.major || app.committee || 'Applicant')}</span></span>
    </button>
    <span className={'head-status-pill is-' + text(tone)}>{text(label)}</span>
    <details className="head-applicant-menu">
      <summary aria-label={'More actions for ' + name}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></svg></summary>
      <div><button type="button" data-action="preview" data-id={String(id)} onClick={() => onReview(id)}>{app.interviewed ? 'Preview interview' : 'Interview now'}</button>
        <button type="button" className="is-danger" data-action="delete" data-id={String(id)} onClick={() => onDelete(id)}>Delete</button></div>
    </details>
  </article>;
}

export function ApplicantList({ applications, head, committee, onReview, onDelete }) {
  if (!applications.length) return <p className="application-filter-empty">No applicants match these filters.</p>;
  const Card = head ? HeadApplicant : PresidentApplicant;
  return applications.map((app, index) => <Card key={index} app={app} committee={committee} onReview={onReview} onDelete={onDelete} />);
}
