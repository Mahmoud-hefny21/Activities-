// One applicant: answers, interview and decision.
import { Field, FormSection } from '../shared/form-section.jsx';

export const ApplicantReviewDialog = () => (
  <div id="reviewModal" className="modal hidden">
    <div className="modal-card">
      <div className="modal-header">
        <img id="modalApplicantPhoto" className="review-applicant-photo hidden" alt="Applicant photo" />
        <div id="modalApplicantAvatar" className="avatar-box">
          A
        </div>
        <div className="review-applicant-name">
          <span className="committee-label">Applicant interview</span>
          <h3 id="modalName"></h3>
        </div>
        <button id="closeModalBtn" className="close-btn" type="button" aria-label="Close interview">
          ×
        </button>
      </div>
      <div className="review-applicant-facts">
        <div>
          <span>Email</span>
          <strong id="modalEmail"></strong>
        </div>
        <div id="modalApplicantDetails"></div>
      </div>
      <FormSection title="Application">
        <Field label="Why do you want to join this?" input="modalMotivation" wide>
          <textarea id="modalMotivation" rows="2" readOnly />
        </Field>
        <div id="modalCustomAnswers" className="modal-custom-answers question-grid hidden"></div>
      </FormSection>
      <div id="modalInterviewQuestions" className="modal-interview-questions hidden"></div>
      <FormSection title="Evaluation">
        <Field label="Rating" input="modalRating">
          <select id="modalRating" defaultValue="4">
            <option value="1">1/5</option>
            <option value="2">2/5</option>
            <option value="3">3/5</option>
            <option value="4">4/5</option>
            <option value="5">5/5</option>
          </select>
        </Field>
        <Field label="Photo" input="modalPhoto">
          <div className="photo-box">
            <input type="file" id="modalPhoto" accept="image/png,image/jpeg,image/webp" />
            <span id="photoName"></span>
          </div>
        </Field>
        <Field label="Notes" input="modalNotes" wide>
          <textarea id="modalNotes" rows="3" />
        </Field>
      </FormSection>
      <p id="modalInterviewFeedback" className="application-feedback" aria-live="polite"></p>
      <div className="modal-actions">
        <button type="button" className="action-btn primary-btn" id="saveReviewBtn">
          Save
        </button>
        <button type="button" className="action-btn success" id="acceptReviewBtn">
          Accept
        </button>
        <button type="button" className="action-btn danger" id="rejectReviewBtn">
          Reject
        </button>
      </div>
    </div>
  </div>
);
