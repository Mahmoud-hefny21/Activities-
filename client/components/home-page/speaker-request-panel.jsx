// Club dashboard, External speaker requests.
import { SpeakerLinkPanel } from '../staff/speaker-invitations.jsx';

export const SpeakerRequestPanel = () => (
  <section id="speakerRequestDashboardPanel" className="committee-head-manager speaker-dashboard-panel hidden" aria-labelledby="clubSpeakerRequestTitle">
    <div className="admin-section-heading">
      <div>
        <span className="admin-eyebrow">SPEAKERS</span>
        <h3 id="clubSpeakerRequestTitle">External speaker request</h3>
      </div>
    </div>
    {' '}
    {' '}
    <p id="speakerPageMessage" className="speaker-message" role="status" aria-live="polite">
      Loading your account…
    </p>
    {' '}
    <div id="speakerContent" className="speaker-dashboard-content" hidden>
      <SpeakerLinkPanel id="speakerInviteDashboardPanel" titleId="clubSpeakerInviteTitle" data-president-only="" data-permission="speakers">
        <div className="speaker-panel">
          <div id="speakerInvitePanel" hidden>
            <p className="speaker-help">
              Share it with the speaker.
            </p>
            {' '}
            <button id="generateSpeakerInvite" className="primary-btn" type="button">
              Generate speaker form link
            </button>
            {' '}
            <div id="speakerInviteResult" className="speaker-invite-result" hidden>
              <label>
                Speaker form link
                <input id="speakerInviteUrl" type="url" readOnly />
              </label>
              {' '}
              <div className="speaker-form-actions">
                <button id="copySpeakerInvite" className="secondary-btn" type="button">Copy link</button>
                <button id="downloadSpeakerInviteQr" className="secondary-btn" type="button">
                  Download QR
                </button>
                <button id="revokeSpeakerInvite" className="secondary-btn" type="button">
                  Revoke and generate another
                </button>
              </div>
              {' '}
              <div id="speakerInviteQr" className="speaker-invite-qr" aria-label="QR code for speaker form link"></div>
              {' '}
              <p id="speakerInviteExpiry" className="speaker-help"></p>
            </div>
            {' '}
            <p id="speakerInviteMessage" className="speaker-message" role="status" aria-live="polite"></p>
          </div>
        </div>
      </SpeakerLinkPanel>
      <section className="speaker-panel">
        <h2 id="speakerFormTitle">Propose a speaker</h2>
        {' '}
        <p className="speaker-signed-in">
          Submitting as
          {' '}
          <strong id="speakerIdentity"></strong>
        </p>
        {' '}
        <form id="speakerRequestForm" data-account-mode="club">
          <label id="speakerClubField">
            Hosting club
            <select name="clubId" id="speakerClub" required>
              <option value="">Choose a club</option>
            </select>
          </label>
          {' '}
          <label>
            Speaker name
            <input name="speakerName" minLength="2" maxLength="160" autoComplete="name" required />
          </label>
          {' '}
          <label>
            {"Current position & company"}
            <input name="jobTitleCompany" minLength="2" maxLength="300" autoComplete="organization-title" required />
          </label>
          {' '}
          <label>
            LinkedIn profile
            {' '}
            <span className="speaker-optional">(optional)</span>
            <input name="linkedinProfile" type="url" maxLength="500" autoComplete="url" placeholder="https://www.linkedin.com/in/..." />
          </label>
          {' '}
          <label>
            Proposed talk topic
            <input name="proposedTopic" minLength="3" maxLength="300" required />
          </label>
          {' '}
          <label>
            Why did we choose this speaker?
            <textarea name="speakerSelectionReason" minLength="3" maxLength="2000" rows="3" required placeholder="Explain how the speaker's experience fits this event" />
          </label>
          {' '}
          <label>
            Expected benefit to students
            <textarea name="expectedStudentBenefit" minLength="3" maxLength="2000" rows="3" required placeholder="Describe what students will learn or gain" />
          </label>
          {' '}
          <label className="speaker-field-wide">
            CV or supporting documents
            {' '}
            <span className="speaker-optional">
              (optional; PDF, Word or PowerPoint; 5 files, 5 MB each)
            </span>
            <input id="speakerFiles" name="speakerFiles" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" multiple />
          </label>
          {' '}
          <p id="speakerFormMessage" className="speaker-message" role="status" aria-live="polite"></p>
          {' '}
          <div className="speaker-form-actions">
            <button id="speakerSubmit" className="primary-btn" type="submit">Submit request</button>
            <button id="speakerCancelEdit" className="secondary-btn" type="button" hidden>
              Cancel changes
            </button>
          </div>
        </form>
      </section>
      {' '}
      <section className="speaker-panel">
        <h2 id="speakerRequestsHeading">Your requests</h2>
        <div id="speakerRequestsList" className="speaker-request-list" aria-live="polite"></div>
      </section>
    </div>
  </section>
);
