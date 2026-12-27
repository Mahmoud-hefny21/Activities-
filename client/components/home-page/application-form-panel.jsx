// Club dashboard, Application form: the questions students answer.

export const ApplicationFormPanel = () => (
  <section id="presidentFormManager" className="committee-head-manager president-form-manager hidden">
    <div className="admin-section-heading">
      <div>
        <span className="admin-eyebrow">PUBLIC APPLICATION FORM</span>
        {' '}
        <h3>Application form</h3>
      </div>
    </div>
    {' '}
    <div className="field-group">
      <label htmlFor="applicationQuestionScope">Questions for</label>
      <select id="applicationQuestionScope"><option value="">Whole club</option></select>
    </div>
    {' '}
    <form id="presidentFormEditor" className="president-form-editor">
      <div className="field-group">
        <label htmlFor="presidentApplicationIntro">Form introduction</label>
        {' '}
        <textarea id="presidentApplicationIntro" rows="3" maxLength="500" placeholder="Short intro shown to applicants (optional)" />
      </div>
      {' '}
      <div className="qb-heading">
        <div>
          <h3>Extra questions</h3>
          <p className="admin-form-hint">
            <span id="presidentQuestionCount">0 of 12 questions</span>
          </p>
        </div>
      </div>
      {' '}
      <div id="presidentApplicationFieldList" className="qb-list"></div>
      {' '}
      <div className="qb-add-row">
        <button id="addPresidentApplicationFieldBtn" className="secondary-btn qb-add-btn" type="button">
          + Add question
        </button>
        {' '}
        <label className="qb-template-picker">
          <span className="visually-hidden">Add a ready question</span>
          {' '}
          <select id="presidentQuestionTemplate">
            <option value="">Add a ready question…</option>
            {' '}
            <option value="0">Which year are you in?</option>
            {' '}
            <option value="1">How many hours per week can you give?</option>
            {' '}
            <option value="2">Member of a student club before?</option>
            {' '}
            <option value="3">Experience related to this committee</option>
            {' '}
            <option value="4">Skills you would bring</option>
            {' '}
            <option value="5">LinkedIn or portfolio link</option>
            {' '}
            <option value="6">How did you hear about us?</option>
          </select>
          {' '}
        </label>
      </div>
      {' '}
      <div className="president-form-actions">
        <button id="reloadApplicationQuestionsBtn" className="secondary-btn" type="button">
          Reload
        </button>
        {' '}
        <button id="savePresidentApplicationFormBtn" className="primary-btn" type="submit">
          Save form
        </button>
        {' '}
        <span id="presidentFormUnsaved" className="qb-unsaved" hidden>Unsaved changes</span>
        {' '}
        <p id="presidentFormFeedback" className="admin-feedback" aria-live="polite"></p>
      </div>
    </form>
  </section>
);
