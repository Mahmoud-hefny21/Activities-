// Club dashboard, Committee heads: heads, committees and vice presidents.

export const CommitteeHeadsPanel = () => (
  <section id="presidentHeadManager" className="committee-head-manager hidden" data-team-tab="heads">
    <div className="admin-section-heading">
      <div>
        <span className="admin-eyebrow">TEAM</span>
        {' '}
        <h3>Committee heads</h3>
      </div>
      {' '}
      <span id="committeeHeadCount" className="admin-club-count">0 committees</span>
    </div>
    {' '}
    {' '}
    <nav className="team-tabs" aria-label="Team management sections">
      <button type="button" data-team-tab-btn="heads" aria-current="page">
        Committee heads <span id="teamHeadsTabCount" className="team-tab-count" hidden></span>
      </button>
      <button type="button" data-team-tab-btn="committees">
        Committees <span id="teamCommitteesTabCount" className="team-tab-count" hidden></span>
      </button>
      <button type="button" data-team-tab-btn="vps">
        Vice presidents <span id="teamVpsTabCount" className="team-tab-count" hidden></span>
      </button>
    </nav>
    {' '}
    <section className="committee-availability-settings" data-team-panel="committees" aria-labelledby="committeeAvailabilityHeading">
      <div className="admin-section-heading">
        <div>
          <h4 id="committeeAvailabilityHeading">Committees</h4>
          {' '}
        </div>
      </div>
      {' '}
      <form id="createCommitteeForm" className="committee-head-form">
        <div className="field-group">
          <label htmlFor="newCommitteeName">New committee</label>
          {' '}
          <input id="newCommitteeName" name="committee" maxLength="100" placeholder="e.g. Logistics" autoComplete="off" required />
        </div>
        {' '}
        <button className="primary-btn" type="submit">Add committee</button>
      </form>
      {' '}
      <div id="presidentCommitteeAvailability" className="committee-head-list"></div>
      {' '}
      <div className="president-form-actions">
        <button id="saveCommitteeAvailabilityBtn" className="primary-btn" type="button">
          Save availability
        </button>
        {' '}
        <p id="committeeAvailabilityFeedback" className="admin-feedback" aria-live="polite"></p>
      </div>
    </section>
    {' '}
    <div className="team-heads-panel" data-team-panel="heads">
      <details id="addHeadDetails" className="team-add-drawer">
        <summary>+ Add committee head</summary>
        <form id="createCommitteeHeadForm" className="committee-head-form">
          <div className="field-group">
            <label htmlFor="committeeHeadName">Committee</label>
            {' '}
            <select id="committeeHeadName" name="committee" required><option value="">Choose a committee</option></select>
          </div>
          {' '}
          <div className="field-group">
            <label htmlFor="committeeHeadTitle">Role</label>
            {' '}
            <select id="committeeHeadTitle" name="title">
              <option value="head">Head</option>
              <option value="co_head">Co-Head</option>
            </select>
          </div>
          {' '}
          <div className="field-group">
            <label htmlFor="committeeHeadEmail">Head MIU Google email</label>
            {' '}
            <input id="committeeHeadEmail" name="email" type="email" placeholder="name@miuegypt.edu.eg" maxLength="254" pattern="[a-zA-Z0-9._%+\-]+@miuegypt[.]edu[.]eg" autoComplete="off" autoCapitalize="none" spellCheck="false" required />
            {' '}
            <small>Signs in with MIU Google.</small>
          </div>
          {' '}
          <button className="primary-btn" type="submit">Add committee head</button>
        </form>
      </details>
      {' '}
      <p id="committeeHeadFeedback" className="admin-feedback" aria-live="polite"></p>
      {' '}
      <div id="committeeHeadList" className="committee-head-list"></div>
    </div>
    {' '}
    <section id="vicePresidentManager" className="hidden" data-team-panel="vps" aria-labelledby="vicePresidentHeading">
      <div className="admin-section-heading">
        <div>
          <h4 id="vicePresidentHeading">Vice presidents</h4>
          {' '}
          <p>Full club dashboard access.</p>
        </div>
      </div>
      {' '}
      <form id="createVicePresidentForm" className="committee-head-form">
        <div className="field-group">
          <label htmlFor="vicePresidentEmail">Vice president MIU Google email</label>
          {' '}
          <input id="vicePresidentEmail" name="email" type="email" placeholder="name@miuegypt.edu.eg" maxLength="254" pattern="[a-zA-Z0-9._%+\-]+@miuegypt[.]edu[.]eg" autoComplete="off" autoCapitalize="none" spellCheck="false" required />
          {' '}
          <small>Signs in with MIU Google.</small>
        </div>
        {' '}
        <button className="primary-btn" type="submit">Add vice president</button>
      </form>
      {' '}
      <p id="vicePresidentFeedback" className="admin-feedback" aria-live="polite"></p>
      {' '}
      <div id="vicePresidentList" className="committee-head-list"></div>
    </section>
  </section>
);
