// The form to apply to a club.
import { ApplicantPhotoPreview } from '../applications/applicant-photo.jsx';

export const ApplicationView = () => (
  <section id="applicationView" className="view">
    <div className="app-form-card">
      <button id="applicationBackHomeBtn" className="club-detail-close application-exit" type="button" aria-label="Close application and return to the previous page" title="Close">
        ×
      </button>
      {' '}
      <div className="application-club-heading">
        <div className="application-club-logo-frame">
          <img id="applicationClubLogo" className="application-club-logo" alt="Club logo" />
        </div>
        {' '}
        <div className="application-club-heading-copy">
          <div className="form-topline">CLUB APPLICATION</div>
          {' '}
          <h2 id="applicationTitle">Join a club</h2>
          {' '}
          <p id="applicationFormIntro" className="application-form-intro"></p>
        </div>
      </div>
      {' '}
      <form id="applicationForm">
        <h3 className="application-section-title">Your details</h3>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationFirstName">First name</label>
          {' '}
          <input id="applicationFirstName" type="text" name="firstName" placeholder="Enter first name" autoComplete="given-name" required />
        </div>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationLastName">Last name</label>
          {' '}
          <input id="applicationLastName" type="text" name="lastName" placeholder="Enter last name" autoComplete="family-name" required />
        </div>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationUniversityId">University ID</label>
          {' '}
          <input id="applicationUniversityId" type="text" name="universityId" placeholder="e.g. 2024/06700" maxLength="12" title="MIU ID like 2024/06700 (entry year / 5-digit number)" required />
        </div>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationMajor">Faculty</label>
          {' '}
          <select id="applicationMajor" name="major" autoComplete="organization-title" required>
            <option value="">Choose your faculty</option>
          </select>
        </div>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationEmail">University email</label>
          {' '}
          <input id="applicationEmail" type="email" name="email" placeholder="example@miuegypt.edu.eg" autoComplete="email" required />
        </div>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationPhone">Phone number</label>
          {' '}
          <input id="applicationPhone" type="tel" name="phone" placeholder="012XXXXXXXXX" autoComplete="tel" required />
        </div>
        {' '}
        <h3 className="application-section-title">{"Photo & committee"}</h3>
        {' '}
        <div className="field-group applicant-photo-field">
          <label htmlFor="applicantPhotoInput">
            Your photo
            {' '}
            <span className="required-mark">Required</span>
          </label>
          {' '}
          <div className="applicant-photo-control">
            <input id="applicantPhotoInput" name="applicantPhoto" type="file" accept="image/png,image/jpeg,image/webp" required />
            {' '}
            <div className="applicant-photo-preview-frame">
              <ApplicantPhotoPreview />
            </div>
          </div>
          {' '}
          <small>PNG, JPG, or WebP. Maximum size: 10 MB.</small>
        </div>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationCommitteeInput">Committee</label>
          {' '}
          <select id="applicationCommitteeInput" name="committee" required>
            <option value="">Choose a committee</option>
          </select>
        </div>
        {' '}
        <div className="field-group" id="applicationSlotGroup" hidden>
          <label htmlFor="applicationSlot">Interview time</label>
          {' '}
          <select id="applicationSlot" name="interviewSlotId">
            <option value="">Choose an interview time</option>
          </select>
          {' '}
          <div id="applicationSlotPicker" className="slot-picker"></div>
          {' '}
          <small id="applicationSlotHint" className="application-slot-hint">
            Available interview times.
          </small>
        </div>
        {' '}
        <h3 className="application-section-title">About you</h3>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationMotivation">Why do you want to join this?</label>
          {' '}
          <textarea id="applicationMotivation" name="motivation" rows="4" placeholder="Write your motivation here…" />
        </div>
        {' '}
        <div className="field-group">
          <label htmlFor="applicationNotes">Notes</label>
          {' '}
          <textarea id="applicationNotes" name="notes" rows="3" placeholder="Optional notes" />
        </div>
        {' '}
        <div id="applicationCustomFields" className="application-custom-fields"></div>
        {' '}
        <button className="submit-btn" type="submit">Submit application</button>
        {' '}
        <p id="applicationFeedback" className="application-feedback" aria-live="polite"></p>
      </form>
    </div>
  </section>
);
