// Event attendance: sessions, check-in for yourself and the records.

export const AttendanceQrDialog = () => (
  <dialog id="attendanceQrDialog" className="member-manager-dialog attendance-qr-dialog" aria-labelledby="attendanceDialogTitle">
    <div className="member-dialog-inner attendance-qr-dialog-inner">
      <div className="modal-close-rail">
        <button id="closeAttendanceQrBtn" className="calendar-close-btn booth-sheet-close" type="button" aria-label="Close QR code">
          ×
        </button>
      </div>
      <header className="member-dialog-header">
        <div>
          <span className="admin-eyebrow">CLUB OPERATIONS</span>
          <h2 id="attendanceDialogTitle">Event attendance</h2>
        </div>
      </header>
      {' '}
      <form id="attendanceQrForm" className="attendance-qr-form">
        <label className="attendance-all-students-option">
          <input id="attendanceAllStudents" type="checkbox" />
          {' '}
          Open to all MIU students
        </label>
        {' '}
        <label>
          Event or booth happening today
          {' '}
          <select id="attendanceEventSelect" required><option value="">Loading activities…</option></select>
          {' '}
        </label>
        {' '}
        <button id="createAttendanceQrBtn" className="primary-btn" type="submit">Take attendance</button>
      </form>
      {' '}
      <section className="attendance-activity-manager" aria-labelledby="attendanceActivityManagerTitle">
        <div className="attendance-activity-manager-heading">
          <h3 id="attendanceActivityManagerTitle">Today’s events and booths</h3>
        </div>
        {' '}
        <div id="attendanceActivityList" className="attendance-activity-list"></div>
      </section>
      {' '}
      <form id="attendanceSelfCheckinForm" className="attendance-self-checkin-form hidden">
        <div className="attendance-self-checkin-heading">
          <strong>Check in for yourself</strong>
        </div>
        {' '}
        <p id="attendanceSelfCheckinWho" className="attendance-self-checkin-who" hidden></p>
        {' '}
        <label>
          Your name
          <input id="attendanceSelfCheckinName" name="name" type="text" maxLength="160" autoComplete="name" required placeholder="Enter your name" />
        </label>
        {' '}
        <label>
          MIU ID
          <input id="attendanceSelfCheckinId" name="universityId" type="text" maxLength="12" required placeholder="e.g. 2024/06700" title="MIU ID like 2024/06700 (entry year / 5-digit number)" />
        </label>
        {' '}
        <label>
          Major
          <input id="attendanceSelfCheckinMajor" name="major" type="text" maxLength="120" required placeholder="Enter your major" />
        </label>
        {' '}
        {' '}
        <label>
          Today’s event or booth
          <select id="attendanceSelfCheckinEvent" required><option value="">Loading activities…</option></select>
        </label>
        {' '}
        <button id="attendanceSelfCheckinBtn" className="primary-btn" type="submit">Record my attendance</button>
        {' '}
        <button id="attendanceSelfCheckoutBtn" className="secondary-btn" type="submit" value="checkout" formNoValidate>Check out</button>
        {' '}
        <p id="attendanceSelfCheckinFeedback" className="admin-feedback" aria-live="polite"></p>
      </form>
      {' '}
      <details id="attendanceDelegationPanel" className="attendance-delegation-panel attendance-delegation-details hidden">
        <summary aria-labelledby="attendanceDelegationTitle">
          <span className="attendance-delegation-summary-copy">
            <strong id="attendanceDelegationTitle">Assign attendance</strong>
          </span>
          {' '}
          <span className="attendance-delegation-tag">Club members</span>
        </summary>
        {' '}
        <div className="attendance-delegation-content">
          <form id="attendanceDelegationForm" className="attendance-delegation-form">
            <label>
              Member
              <div id="attendanceDelegationMember" className="badge-combobox"></div>
            </label>
            {' '}
            <label>
              Event or booth
              <select id="attendanceDelegationEvent" required>
                <option value="">Load today’s activities…</option>
              </select>
            </label>
            {' '}
            <button id="sendAttendanceDelegationBtn" className="primary-btn" type="submit">Send request</button>
          </form>
          {' '}
          <p id="attendanceDelegationFeedback" className="admin-feedback" aria-live="polite"></p>
          <div id="attendanceDelegationList" className="attendance-delegation-list" aria-label="Members assigned today"></div>
        </div>
      </details>
      {' '}
      <p id="attendanceManagerFeedback" className="admin-feedback" aria-live="polite"></p>
      {' '}
      <section id="attendanceQrResult" className="attendance-qr-result hidden" aria-live="polite">
        <h3 id="attendanceQrEventTitle"></h3>
        {' '}
        <div id="attendanceQrCanvas" className="attendance-qr-canvas"></div>
        {' '}
        <p id="attendanceQrRefreshStatus" role="status">
          Scan with your phone.
        </p>
      </section>
      {' '}
      <details id="attendanceRecordsDetails" className="attendance-records-details">
        <summary>Attendance records</summary>
        {' '}
        <div className="attendance-records-toolbar">
          <label className="attendance-record-filter">
            Activity
            {' '}
            <select id="attendanceRecordsActivityFilter">
              <option value="all">All events and booths</option>
            </select>
            {' '}
          </label>
          {' '}
          <button id="refreshAttendanceBtn" className="secondary-btn" type="button">Refresh records</button>
        </div>
        {' '}
        <div id="attendanceRecordsList" className="attendance-records-list" aria-live="polite"></div>
      </details>
    </div>
  </dialog>
);
