// Club dashboard, Application form: the questions students answer.

import { FormQuestionsBox, ReadyQuestionsBox } from '../club-dashboard/question-builders.jsx';

export const ApplicationFormPanel = () => (
  <section id="presidentFormManager" className="committee-head-manager president-form-manager hidden">
    <div className="admin-section-heading">
      <div>
        <h3>Application form</h3>
      </div>
      <button id="showApplicationFormBtn" className="secondary-btn" type="button">
        Current form
      </button>
    </div>
    <div className="field-group">
      <label htmlFor="applicationQuestionScope">Questions for</label>
      <select id="applicationQuestionScope">
        <option value="">Whole club</option>
      </select>
    </div>
    <form id="presidentFormEditor" className="president-form-editor">
      <div className="field-group">
        <label htmlFor="presidentApplicationIntro">Form introduction</label>
        <textarea id="presidentApplicationIntro" rows="3" maxLength="500" placeholder="Short intro shown to applicants (optional)" />
      </div>
      <FormQuestionsBox title="Extra questions" countId="presidentQuestionCount" listId="presidentApplicationFieldList" />
      <div className="qb-add-row">
        <button id="addPresidentApplicationFieldBtn" className="secondary-btn qb-add-btn" type="button">
          + Add question
        </button>
      </div>
      <ReadyQuestionsBox id="applicationReadyQuestions" />
      <div className="president-form-actions">
        <button id="savePresidentApplicationFormBtn" className="primary-btn" type="submit">
          Save form
        </button>
        <button id="reloadApplicationQuestionsBtn" className="secondary-btn" type="button" hidden>
          Undo changes
        </button>
        <span id="presidentFormUnsaved" className="qb-unsaved" hidden>
          Unsaved changes
        </span>
        <p id="presidentFormFeedback" className="admin-feedback" aria-live="polite"></p>
      </div>
    </form>
  </section>
);
