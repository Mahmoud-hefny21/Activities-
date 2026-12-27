// The form for an entry permit.

export const EntryPermitFormDialog = () => (
  <dialog id="entryPermitDialog" className="committee-attendance-dialog entry-permit-dialog" aria-labelledby="entryPermitDialogTitle">
    <div className="committee-attendance-inner">
      <div className="modal-close-rail">
        <button
          id="closeEntryPermitDialogBtn"
          className="calendar-close-btn booth-sheet-close"
          type="button"
          aria-label="Close entry permit form"
        >
          ×
        </button>
      </div>
      <header className="committee-attendance-header">
        <div>
          <span className="admin-eyebrow">CLUB OPERATIONS</span>
          <h2 id="entryPermitDialogTitle">New campus entry permit</h2>
        </div>
      </header>
      <form id="dashboardEntryPermitForm" className="entry-permit-form">
        <div className="entry-permit-fields">
          <label>
            Request title
            <input name="title" required maxLength="140" placeholder="e.g. Equipment entry for event" />
          </label>
          <div className="entry-permit-field">
            <label htmlFor="dashboardPermitDate">Requested date</label>
            <div className="entry-permit-picker">
              <input id="dashboardPermitDate" name="date" type="date" required />
              <button type="button" data-open-picker="dashboardPermitDate" aria-label="Choose requested date" title="Choose date">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3.5" y="5" width="17" height="15.5" rx="2"></rect>
                  <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17M8 13h.01M12 13h.01M16 13h.01M8 16.5h.01M12 16.5h.01"></path>
                </svg>
              </button>
            </div>
          </div>
          <div className="entry-permit-field">
            <label htmlFor="dashboardPermitTime">Entry time</label>
            <div className="entry-permit-picker">
              <input id="dashboardPermitTime" name="time" type="time" required />
              <button type="button" data-open-picker="dashboardPermitTime" aria-label="Choose entry time" title="Choose time">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.5"></circle>
                  <path d="M12 7v5l3.5 2"></path>
                </svg>
              </button>
            </div>
          </div>
          <label>
            Campus location / destination
            <input name="location" required maxLength="120" placeholder="Building, gate, or venue" />
          </label>
        </div>
        <section className="entry-permit-items-section" aria-labelledby="entryPermitItemsTitle">
          <div className="entry-permit-items-heading">
            <div>
              <h3 id="entryPermitItemsTitle">People and items to bring in</h3>
              <p>One row each.</p>
            </div>
            <button id="addPermitItemRowBtn" className="secondary-btn" type="button">
              Add row
            </button>
          </div>
          <div className="entry-permit-table-wrap">
            <table className="entry-permit-table">
              <thead>
                <tr>
                  <th scope="col">Quantity</th>
                  <th scope="col">Number / ID</th>
                  <th scope="col">Details</th>
                  <th scope="col">
                    <span className="sr-only">Remove row</span>
                  </th>
                </tr>
              </thead>
              <tbody id="dashboardPermitItemsBody"></tbody>
            </table>
          </div>
        </section>
        <div className="entry-permit-form-footer">
          <p id="dashboardEntryPermitFeedback" role="status" aria-live="polite"></p>
          <button id="submitEntryPermitBtn" className="primary-btn" type="submit">
            Submit to Public Relations
          </button>
        </div>
      </form>
    </div>
  </dialog>
);
