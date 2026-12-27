// Club dashboard, Club status: open or closed, and the interview times.
import { Slot } from '../../lib/slot.js';

export const ClubStatusPanel = () => (
  <section id="presidentClubStatusPanel" className="president-club-status-panel hidden" aria-labelledby="presidentClubStatusTitle">
    <div className="president-club-status-copy">
      <span className="admin-eyebrow">CLUB AVAILABILITY</span>
      <h3 id="presidentClubStatusTitle">Manage club status</h3>
      <p>Controls student applications.</p>
    </div>
    {' '}
    <form id="presidentClubStatusForm" className="president-club-status-form">
      <label htmlFor="presidentClubStatusSelect">
        Club status
        <select id="presidentClubStatusSelect" required>
          <option value="open">Open</option>
          <option value="opening-soon">Opening soon</option>
          <option value="full">Full</option>
          <option value="closed">Closed</option>
        </select>
      </label>
      {' '}
      <button className="primary-btn" type="submit">Save status</button>
      {' '}
      <p id="presidentClubStatusFeedback" role="status" aria-live="polite"></p>
    </form>
    {' '}
    <div id="presidentInterviewSlots" className="president-interview-slots">
      <div className="president-club-status-copy">
        <span className="admin-eyebrow">INTERVIEWS</span>
        <h3>Interview times</h3>
      </div>
      {' '}
      <form id="interviewSlotForm" className="interview-slot-form">
        <label>
          Day
          <input type="date" name="date" required />
        </label>
        {' '}
        <label>
          From
          <input type="time" name="start" required />
        </label>
        {' '}
        <label>
          To
          <input type="time" name="end" required />
        </label>
        {' '}
        <label>
          Seats
          <input type="number" name="capacity" min="1" max="500" defaultValue="5" required />
        </label>
        {' '}
        <label className="interview-slot-interval">
          Slot length
          <select name="interval" defaultValue="0">
            <option value="0">One slot (whole range)</option>
            <option value="5">Every 5 min</option>
            <option value="10">Every 10 min</option>
            <option value="15">Every 15 min</option>
            <option value="20">Every 20 min</option>
            <option value="30">Every 30 min</option>
            <option value="45">Every 45 min</option>
            <option value="60">Every 60 min</option>
          </select>
        </label>
        {' '}
        <label className="interview-slot-place">
          Place (optional)
          <input name="location" maxLength="120" placeholder="e.g. Building B, Room 204" />
        </label>
        {' '}
        <button className="primary-btn" type="submit">Add time</button>
      </form>
      {' '}
      <p id="interviewSlotFeedback" role="status" aria-live="polite"></p>
      {' '}
      <ul id="interviewSlotList" className="interview-slot-list" aria-label="Interview times"></ul>
    </div>
  </section>
);
