// One applicant: answers, interview and decision.

export const ApplicantReviewDialog = () => (
  <div id="reviewModal" className="modal hidden">
    <div className="modal-card">
      <div className="modal-header">
        <h3>Interview evaluation</h3>
        {' '}
        <button id="closeModalBtn" className="close-btn" type="button" aria-label="Close interview">×</button>
      </div>
      {' '}
      <div className="review-applicant-summary">
        <img id="modalApplicantPhoto" className="review-applicant-photo hidden" alt="Applicant photo" />
        {' '}
        <div id="modalApplicantAvatar" className="avatar-box">A</div>
        {' '}
        <div className="form-row">
          <div className="modal-field">
            <label>Applicant</label>
            {' '}
            <div id="modalName" className="field-value"></div>
          </div>
          {' '}
          <div className="modal-field">
            <label>Email</label>
            {' '}
            <div id="modalEmail" className="field-value"></div>
          </div>
        </div>
      </div>
      {' '}
      <div id="modalApplicantDetails" className="head-applicant-details"></div>
      {' '}
      <div id="modalInterviewQuestions" className="modal-interview-questions hidden"></div>
      {' '}
      <div className="form-row">
        <div className="modal-field">
          <label>Why do you want to join this?</label>
          {' '}
          <textarea id="modalMotivation" rows="2" />
        </div>
      </div>
      {' '}
      <div className="form-row">
        <div className="modal-field">
          <label>Notes</label>
          {' '}
          <textarea id="modalNotes" />
        </div>
        {' '}
        <div className="modal-field">
          <label>Rating</label>
          {' '}
          <select id="modalRating" defaultValue="4">
            <option value="1">1/5</option>
            {' '}
            <option value="2">2/5</option>
            {' '}
            <option value="3">3/5</option>
            {' '}
            <option value="4">4/5</option>
            {' '}
            <option value="5">5/5</option>
          </select>
        </div>
      </div>
      {' '}
      <div className="form-row">
        <div className="modal-field full-width">
          <label>Photo</label>
          {' '}
          <div className="photo-box">
            <input type="file" id="modalPhoto" accept="image/png,image/jpeg,image/webp" />
            {' '}
            <span id="photoName">No file chosen</span>
          </div>
        </div>
      </div>
      {' '}
      <p id="modalInterviewFeedback" className="application-feedback" aria-live="polite"></p>
      {' '}
      <div id="modalCustomAnswers" className="modal-custom-answers hidden"></div>
      {' '}
      <div className="modal-actions">
        <button type="button" className="action-btn primary-btn" id="saveReviewBtn">Save</button>
        {' '}
        <button type="button" className="action-btn success" id="acceptReviewBtn">Accept</button>
        {' '}
        <button type="button" className="action-btn danger" id="rejectReviewBtn">Reject</button>
      </div>
    </div>
  </div>
);
