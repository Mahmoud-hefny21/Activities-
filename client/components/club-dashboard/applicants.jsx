import { text } from '../../lib/helpers.js';

export const detailOr = value => text(value || 'Not provided');

export function RecentApplicants({ applications, committee, formatDate, onReview }) {
  if (!applications.length) return <p className="president-recent-empty">No applicants yet.</p>;
  return applications.map((app, index) => {
    const processing = app.interviewed && app.status === 'pending';
    const id = Number(app.id);
    return (
      <article key={index} className="president-recent-applicant">
        <div>
          <strong>{text(app.studentName || 'Applicant')}</strong>
          <span>
            {[app.committee || committee || 'Unassigned committee', app.major, formatDate(app.createdAt)].filter(Boolean).join(' \u00b7 ')}
          </span>
        </div>
        <span className={'badge ' + text(app.status) + (processing ? ' processing' : '')}>
          {processing ? 'Interviewed \u00b7 pending' : text(app.status)}
        </span>
        <button className="secondary-btn" type="button" data-overview-review={String(id)} onClick={() => onReview(id)}>
          Review
        </button>
      </article>
    );
  });
}

export function InterviewRows({ upcoming, committee, onSelect }) {
  if (!upcoming.length) return <p className="head-empty">No interviews yet.</p>;
  const today = new Date().toDateString();
  return upcoming.map(({ app, slot }, index) => {
    const id = Number(app.id);
    const applicantCommittee = app.committee || committee;
    return (
      <button key={index} type="button" className="head-next-item" data-head-interview={String(id)} onClick={() => onSelect(id)}>
        <span className="head-next-time">{text(slot.time)}</span>
        <span className="head-next-copy">
          <strong>{text(app.studentName || 'Candidate interview')}</strong>
          <span>{[slot.day, applicantCommittee && applicantCommittee + ' Committee'].filter(Boolean).join(' \u00b7 ')}</span>
        </span>
        <span className="head-next-pill">{slot.date.toDateString() === today ? 'Today' : 'Upcoming'}</span>
      </button>
    );
  });
}

function Applicant({ app, committee, onReview, onDelete }) {
  const id = Number(app.id);
  const processing = app.status === 'pending' && app.interviewed;
  return (
    <article className="application-card head-applicant-card">
      <header className="head-applicant-header">
        <div className="head-applicant-identity">
          <h4>{text(app.studentName || 'Applicant')}</h4>
          <p>{[app.committee || committee, app.major].filter(Boolean).join(' \u00b7 ') || 'Club applicant'}</p>
        </div>
        <span className={'badge ' + text(app.status) + (processing ? ' processing' : '')}>
          {processing ? 'Interviewed \u00b7 pending' : text(app.status)}
        </span>
      </header>
      <div className="head-applicant-details">
        <div>
          <span>MIU ID</span>
          <strong>{detailOr(window.MiuStudentFields?.displayMiuId(app.universityId, app.email) ?? app.universityId)}</strong>
        </div>
        <div>
          <span>Email</span>
          <strong>{detailOr(app.email)}</strong>
        </div>
        <div>
          <span>Phone</span>
          <strong>{detailOr(app.phone)}</strong>
        </div>
        <div>
          <span>Interview slot</span>
          <strong>{text(app.slot || 'Not selected')}</strong>
        </div>
      </div>
      <div className="card-actions head-applicant-actions">
        <button
          className={'preview-btn' + (app.interviewed ? ' is-preview' : ' is-interview')}
          data-action="preview"
          data-id={String(id)}
          onClick={() => onReview(id)}
        >
          {app.interviewed ? 'Preview' : 'Interview now'}
        </button>
        <button className="delete-btn" data-action="delete" data-id={String(id)} onClick={() => onDelete(id)}>
          Delete
        </button>
      </div>
    </article>
  );
}

export function ApplicantList({ applications, committee, onReview, onDelete }) {
  if (!applications.length) return <p className="application-filter-empty">No applicants match these filters.</p>;
  return applications.map((app, index) => (
    <Applicant key={index} app={app} committee={committee} onReview={onReview} onDelete={onDelete} />
  ));
}
