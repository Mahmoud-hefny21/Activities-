// Club dashboard, Interview form: the questions of an interview.

import { FormQuestionsBox, ReadyQuestionsBox } from '../club-dashboard/question-builders.jsx';

export const InterviewQuestionsPanel = () => (
  <section id="interviewFormManager" className="committee-head-manager president-form-manager hidden">
    <div className="admin-section-heading">
      <div>
        <h3 id="interviewFormHeading">Interview form</h3>
      </div>
      <button id="showInterviewFormBtn" className="secondary-btn" type="button">
        Current form
      </button>
    </div>{' '}
    <div className="field-group">
      <label htmlFor="interviewQuestionScope">Questions for</label>
      <select id="interviewQuestionScope">
        <option value="">Club interviews</option>
      </select>
    </div>
    <FormQuestionsBox title="Interview questions" countId="interviewQuestionCount" listId="interviewSectionList" />
    <div className="qb-add-row">
      <button id="addInterviewSectionBtn" className="secondary-btn qb-add-btn" type="button">
        + Add section
      </button>
    </div>
    <ReadyQuestionsBox id="interviewReadyQuestions" />
    <div className="president-form-actions">
      <button id="saveInterviewFormBtn" className="primary-btn" type="button">
        Save form
      </button>
      <button id="reloadInterviewQuestionsBtn" className="secondary-btn" type="button" hidden>
        Undo changes
      </button>
      <span id="interviewFormUnsaved" className="qb-unsaved" hidden>
        Unsaved changes
      </span>
      <p id="interviewFormFeedback" className="admin-feedback" aria-live="polite"></p>
    </div>
  </section>
);
