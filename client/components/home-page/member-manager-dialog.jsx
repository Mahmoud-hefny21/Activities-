// Club members: the list, adding a member and the Excel import.
import { MemberListTools } from '../club-dashboard/member-roster.jsx';

export const MemberManagerDialog = () => (
  <dialog id="memberManagerDialog" className="member-manager-dialog" aria-labelledby="memberManagerTitle">
    <div className="member-dialog-inner">
      <div className="modal-close-rail">
        <button id="closeMemberManagerBtn" className="calendar-close-btn booth-sheet-close" type="button" aria-label="Close club members">
          ×
        </button>
      </div>
      <header className="member-dialog-header">
        <div>
          <span className="admin-eyebrow">PRESIDENT DASHBOARD</span>
          <h2 id="memberManagerTitle">Club members</h2>
        </div>
      </header>
      <div className="member-dialog-toolbar">
        <span id="memberRosterCount">Loading members…</span>
        <button
          id="downloadMembersExcelBtn"
          className="secondary-btn"
          type="button"
          hidden
          title="Excel file with every member of your club"
        >
          Download Excel
        </button>
        <button
          id="importMembersExcelBtn"
          className="secondary-btn"
          type="button"
          hidden
          title="Add or update many members from the members template"
        >
          Import from Excel
        </button>
        <button id="showMemberFormBtn" className="primary-btn" type="button">
          Add member
        </button>
      </div>
      <section id="clubMemberImport" className="club-member-import" aria-label="Import members from Excel" hidden></section>
      <form id="clubMemberForm" className="member-add-form hidden">
        <div className="member-form-grid">
          <label>
            Full name
            <input name="name" maxLength="120" autoComplete="off" required />
          </label>
          <label>
            MIU email for Google sign-in
            <input name="email" type="email" maxLength="254" autoComplete="off" placeholder="name@miuegypt.edu.eg" required />
          </label>
          <label>
            MIU ID
            <input
              name="universityId"
              maxLength="12"
              placeholder="e.g. 2024/06700"
              title="MIU ID like 2024/06700 (entry year / 5-digit number)"
              autoComplete="off"
              required
            />
          </label>
          <label>
            Faculty / Major
            <select id="clubMemberMajor" name="major" required>
              <option value="">Choose a faculty</option>
            </select>
          </label>
          <label>
            Phone number
            <input name="phone" type="tel" maxLength="40" autoComplete="tel" required />
          </label>
          <label>
            Committee
            <select name="committee" id="clubMemberCommittee" required>
              <option value="">Choose a committee</option>
            </select>
          </label>
          <label>
            Position in committee
            <div className="badge-combobox" id="clubMemberPositionBox">
              <input
                name="position"
                id="clubMemberPosition"
                maxLength="100"
                autoComplete="off"
                placeholder="Choose or enter committee position"
                required
              />
              <button
                type="button"
                id="clubMemberPositionToggle"
                className="badge-combobox-toggle"
                aria-label="Show club positions"
                aria-expanded="false"
                tabIndex="-1"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              <ul id="clubMemberPositionMenu" className="badge-combobox-menu" role="listbox" aria-label="Club positions" hidden></ul>
            </div>
            <datalist id="clubBadgeOptions"></datalist>
          </label>
          <label className="member-form-wide">
            Why do they want to join?
            <textarea name="motivation" maxLength="2000" rows="3" />
          </label>
        </div>
        <section id="directMemberInterview" className="direct-member-interview" aria-labelledby="directMemberInterviewTitle">
          <h3 id="directMemberInterviewTitle">Interview questions</h3>{' '}
          <div id="directMemberInterviewQuestions" className="modal-interview-questions"></div>
          <div className="member-form-grid">
            <label className="member-form-wide">
              Interview notes
              <textarea name="interviewNotes" maxLength="2000" rows="3" />
            </label>
            <label>
              Interview rating
              <select name="interviewRating">
                <option value="0">Not rated</option>
                <option value="1">1/5</option>
                <option value="2">2/5</option>
                <option value="3">3/5</option>
                <option value="4">4/5</option>
                <option value="5">5/5</option>
              </select>
            </label>
          </div>
        </section>
        <div className="member-form-actions">
          <div>
            <button id="cancelMemberFormBtn" className="secondary-btn" type="button">
              Cancel
            </button>
            <button className="primary-btn" type="submit">
              Add as member
            </button>
          </div>
        </div>
      </form>
      <p id="clubMemberFeedback" className="admin-feedback" aria-live="polite"></p>
      <MemberListTools />
    </div>
  </dialog>
);
