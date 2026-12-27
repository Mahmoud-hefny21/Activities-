// Student event attendance (Admin and PR dashboards): how many events each student actually attended
// (React port of student-attendance.js). Counts recorded check-ins only (never registrations);
// rejected check-ins are excluded by the server.
import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { FilterButton } from '../shared/filter-button.jsx';

const PAGE = 40;
const ENDPOINT = '/api/report-downloads/student-attendance';
const plural = (count, word) => `${word}${count === 1 ? '' : 's'}`;
const Bar = ({ pct }) => (
  <span className="sa-bar">
    <i data-pct={pct} style={{ width: pct + '%' }}></i>
  </span>
);

function Row({ student, rank, max }) {
  return (
    <li className="sa-row">
      <details>
        <summary>
          <span className={`sa-rank${rank <= 3 ? ' is-top' : ''}`}>{rank}</span>
          <span className="sa-who">
            <strong>{student.name}</strong>
            <small>
              {student.account}
              {student.enrollmentYear && (
                <>
                  {' · '}
                  <span className="sa-chip">{`Class of ${student.enrollmentYear}`}</span>
                </>
              )}
              {student.universityId ? ` · ID ${student.universityId}` : ''}
              {student.major ? ` · ${student.major}` : ''}
            </small>
          </span>
          <span className="sa-count">
            <strong>{student.attended}</strong>
            <small>{plural(student.attended, 'event')}</small>
            <Bar pct={Math.round((student.attended / max) * 100)} />
          </span>
        </summary>
        <div className="sa-events">
          <p className="sa-note">{`${student.approved} approved · ${student.waiting} waiting for review · Clubs: ${student.clubs.join(', ')}`}</p>
          <ul>
            {student.events.map((event, index) => (
              <li key={index}>
                <strong>{event.title}</strong>
                <span>{`${event.club} · ${event.date || 'No date'} · ${event.role}`}</span>
                <em className={`sa-status ${event.status === 'Approved' ? 'ok' : 'wait'}`}>{event.status}</em>
              </li>
            ))}
          </ul>
        </div>
      </details>
    </li>
  );
}

export function StudentAttendance() {
  const thisYear = useRef(new Date().getFullYear()).current;
  const form = useRef(null);
  const s = useRef({ report: null, shown: PAGE, loadedPeriod: null, draws: 0 }).current;
  const [stats, setStats] = useState('loading'); // 'loading' | 'empty' | totals
  const [levels, setLevels] = useState(null);
  const [years, setYears] = useState([]);
  const [count, setCount] = useState('');
  const [chosen, setChosen] = useState(0); // how many filters are set
  const [list, setList] = useState(null); // { rows, max, rank, draw }
  const [more, setMore] = useState(false);
  const [href, setHref] = useState(ENDPOINT + '.xlsx');

  // Draws the list and count line from the loaded report and the current filters.
  function draw() {
    const report = s.report;
    if (!report) return;
    const fields = form.current.elements;
    const q = fields.q.value.trim().toLowerCase(),
      year = fields.year.value,
      sort = fields.sort.value;
    const rows = report.students.filter(
      student =>
        (!year || student.enrollmentYear === year) &&
        window.MiuSearch.matchesSearch(q, student.name, student.email, student.account, student.universityId, student.major, student.clubs)
    );
    if (sort === 'least') rows.sort((a, b) => a.attended - b.attended || a.name.localeCompare(b.name));
    else if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'recent') rows.sort((a, b) => b.lastDate.localeCompare(a.lastDate));
    setChosen([year, fields.period.value].filter(Boolean).length);
    setCount(rows.length ? `${rows.length.toLocaleString()} ${plural(rows.length, 'student')}` : 'No students match these filters.');
    setList({
      rows: rows.slice(0, s.shown),
      max: Math.max(1, ...report.students.map(student => student.attended)),
      rank: new Map(report.students.map((student, index) => [student.email, index + 1])),
      draw: ++s.draws
    });
    setMore(rows.length > s.shown);
  }

  async function load() {
    const period = form.current.elements.period.value;
    if (period === s.loadedPeriod && s.report) {
      draw();
      return;
    }
    setCount('Loading…');
    const query = period ? `?year=${encodeURIComponent(period)}` : '';
    setHref(ENDPOINT + '.xlsx' + query);
    try {
      const response = await fetch(ENDPOINT + query, { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Student attendance is unavailable right now.');
      s.report = data;
      s.loadedPeriod = period;
      // The year options change first, as before: a chosen year that is no longer listed falls back to All years.
      flushSync(() => setYears([...new Set(data.students.map(student => student.enrollmentYear).filter(Boolean))].sort().reverse()));
      setStats(data.totals);
      setLevels(data.levels);
      draw();
    } catch (error) {
      setCount(error.message);
      setStats('empty');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const onInput = event => {
    s.shown = PAGE;
    if (event.target.name === 'period') void load();
    else draw();
  };
  const tile = (label, value, note) => (
    <article className="sa-stat">
      <span>{label}</span>
      <strong>{Number(value).toLocaleString()}</strong>
      <small>{note}</small>
    </article>
  );
  const levelMax = levels ? Math.max(1, ...Object.values(levels)) : 1;

  return (
    <div className="sa-panel">
      <div className="sa-stats" data-sa-stats="">
        {stats === 'loading' ? (
          <p className="sa-note">Loading attendance…</p>
        ) : stats === 'empty' ? null : (
          <>
            {tile('Students who attended', stats.students, 'At least one event')}
            {tile('Events attended', stats.checkIns, 'Confirmed check-ins')}
            {tile('Different events', stats.events, 'With check-ins')}
            {tile('Average per student', stats.average, 'Events each')}
          </>
        )}
      </div>
      <div className="sa-levels" data-sa-levels="">
        {levels && (
          <>
            <h3>Students by number of events</h3>
            {Object.entries(levels).map(([range, total]) => (
              <div className="sa-level" key={range}>
                <span>{`${range} event${range === '1' ? '' : 's'}`}</span>
                <Bar pct={Math.round((total / levelMax) * 100)} />
                <b>{total}</b>
              </div>
            ))}
          </>
        )}
      </div>
      <form className="sa-filters filter-fold" data-sa-filters="" ref={form} onSubmit={event => event.preventDefault()} onInput={onInput}>
        <label>
          Search
          <input type="search" name="q" placeholder="Name, MIU account, ID or club" autoComplete="off" />
        </label>
        <FilterButton count={chosen} />
        <label>
          Enrollment year
          <select name="year">
            <option key="" value="">
              All years
            </option>
            {years.map(year => (
              <option key={year}>{year}</option>
            ))}
          </select>
        </label>
        <label>
          Events in
          <select name="period">
            <option value="">All dates</option>
            <option value={thisYear}>{thisYear}</option>
            <option value={thisYear - 1}>{thisYear - 1}</option>
          </select>
        </label>
        <label>
          Sort by
          <select name="sort">
            <option value="most">Most events</option>
            <option value="least">Fewest events</option>
            <option value="name">Name (A–Z)</option>
            <option value="recent">Most recent event</option>
          </select>
        </label>
        <a className="primary-btn sa-download" data-sa-download="" href={href} download="">
          Download Excel
        </a>
      </form>
      <p className="sa-note" data-sa-count="" role="status" aria-live="polite">
        {count}
      </p>
      <ol className="sa-list" data-sa-list="">
        {list?.rows.map(student => (
          <Row key={`${list.draw}:${student.email}`} student={student} rank={list.rank.get(student.email)} max={list.max} />
        ))}
      </ol>
      <button
        type="button"
        className="secondary-btn sa-more"
        data-sa-more=""
        hidden={!more}
        onClick={() => {
          s.shown += PAGE;
          draw();
        }}
      >
        Show more students
      </button>
      <p className="sa-note">Check-ins only</p>
    </div>
  );
}

// PR dashboard (port of pr-student-attendance.js): the overview numbers at once, and the full list in
// #studentAttendanceHost the first time its panel is shown.
export function PrStudentAttendance() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const panel = document.getElementById('studentAttendancePanel');
    if (!panel) return undefined;
    const check = () => {
      if (!panel.hidden) setOpen(true);
    };
    const observer = new MutationObserver(check);
    observer.observe(panel, { attributes: true, attributeFilter: ['hidden', 'class'] });
    check();
    fetch(ENDPOINT, { credentials: 'same-origin', cache: 'no-store' })
      .then(response => (response.ok ? response.json() : null))
      .then(report => {
        if (report)
          for (const el of document.querySelectorAll('[data-sa-overview]'))
            el.textContent = Number(report.totals[el.dataset.saOverview] || 0).toLocaleString();
      })
      .catch(() => {});
    return () => observer.disconnect();
  }, []);
  const host = open && document.getElementById('studentAttendanceHost');
  return host ? createPortal(<StudentAttendance />, host) : null;
}
