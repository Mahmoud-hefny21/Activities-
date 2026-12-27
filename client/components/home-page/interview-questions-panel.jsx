// Club dashboard, Interview questions.

export const InterviewQuestionsPanel = () => (
  <section id="interviewFormManager" className="committee-head-manager interview-form-panel hidden">
    <div className="admin-section-heading">
      <div>
        <span className="admin-eyebrow">INTERVIEW EVALUATION</span>
        {' '}
        <h3 id="interviewFormHeading">Manage interview questions</h3>
      </div>
    </div>
    {' '}
    {' '}
    <div className="field-group">
      <label htmlFor="interviewQuestionScope">Questions for</label>
      <select id="interviewQuestionScope"><option value="">Club interviews</option></select>
    </div>
    {' '}
    <div id="interviewSectionList" className="qb-list"></div>
    {' '}
    <div className="qb-add-row">
      <button id="addInterviewSectionBtn" className="secondary-btn qb-add-btn" type="button">
        + Add section
      </button>
      {' '}
      <button id="useInterviewTemplateBtn" className="secondary-btn" type="button">
        Use the standard template
      </button>
    </div>
    {' '}
    <div className="president-form-actions">
      <button id="reloadInterviewQuestionsBtn" className="secondary-btn" type="button">
        Reload
      </button>
      {' '}
      <button id="saveInterviewFormBtn" className="primary-btn" type="button">
        Save form
      </button>
      {' '}
      <span id="interviewFormUnsaved" className="qb-unsaved" hidden>Unsaved changes</span>
      {' '}
      <p id="interviewFormFeedback" className="admin-feedback" aria-live="polite"></p>
    </div>
  </section>
);
