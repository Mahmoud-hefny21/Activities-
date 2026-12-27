// The home page and the list of clubs.
import { DefaultHomepageTitle, defaultSubtitle } from '../home/welcome-text.jsx';

export const HomeView = () => (
  <section id="homeView" className="view active">
    <div className="welcome-box hero-panel miu-home-hero">
      <div className="miu-hero-copy">
        <h1 id="homePageTitle">
          <DefaultHomepageTitle />
        </h1>
        {' '}
        <p id="homePageSubtitle">
          {defaultSubtitle}
        </p>
        {' '}
        <div className="miu-hero-actions">
          <a className="primary-btn miu-explore" href="/clubs">
            Explore clubs
            {' '}
            <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </div>
    {' '}
    <div id="todayEvents" className="today-events hidden"></div>
    {' '}
    <div className="miu-home-stats" aria-label="MIU activities at a glance">
      <div className="miu-home-stat">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="6" r="3"></circle>
          <circle cx="4.5" cy="8" r="2.5"></circle>
          <circle cx="19.5" cy="8" r="2.5"></circle>
          <path d="M6 19v-2a6 6 0 0 1 12 0v2zM1 18v-2a4 4 0 0 1 5-4 8 8 0 0 0-2 6zm19 0a8 8 0 0 0-2-6 4 4 0 0 1 5 4v2z"></path>
        </svg>
        {' '}
        <strong id="totalClubsStat">—</strong>
        <span>Total clubs</span>
      </div>
      {' '}
      <div className="miu-home-stat">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="4" y="5" width="16" height="16" rx="2"></rect>
          <path d="M8 3v5m8-5v5M4 10h16m-11 5h1m4 0h1m-6 3h1m4 0h1"></path>
        </svg>
        {' '}
        <strong id="openClubsStat">—</strong>
        <span>Open for recruitment</span>
      </div>
      {' '}
      <div className="miu-home-stat">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="m12 2 3 6.3 7 .9-5.1 5 1.2 7-6.1-3.3L5.9 21l1.2-6.8L2 9.2l7-.9z"></path>
        </svg>
        {' '}
        <strong id="upcomingEventsStat">—</strong>
        <span>Upcoming events</span>
      </div>
    </div>
    {' '}
    <div className="miu-home-spotlights">
      <section id="featuredClubs" className="miu-featured-section" aria-labelledby="featuredClubsTitle" hidden>
        <header className="miu-section-heading">
          <h2 id="featuredClubsTitle">Featured clubs</h2>
          {' '}
          <div className="miu-upcoming-actions">
            <button className="slide-arrow slide-prev" id="featuredPrev" type="button" aria-label="Previous club" hidden>
              ‹
            </button>
            {' '}
            <button className="slide-arrow slide-next" id="featuredNext" type="button" aria-label="Next club" hidden>
              ›
            </button>
            {' '}
            <a href="/clubs">
              View all clubs
              {' '}
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </header>
        {' '}
        <div className="miu-featured-track" id="featuredClubsTrack"></div>
        {' '}
        <div className="miu-featured-dots" id="featuredClubsDots" aria-label="Featured club slides"></div>
      </section>
      {' '}
      <section className="events-slideshow miu-upcoming-section" id="eventsSlideshow" aria-labelledby="miuUpcomingTitle">
        <header className="miu-section-heading">
          <h2 id="miuUpcomingTitle">What’s happening at MIU?</h2>
          {' '}
          <div className="miu-upcoming-actions">
            <button className="slide-arrow slide-prev" id="slidePrev" type="button" aria-label="Previous event" hidden>
              ‹
            </button>
            {' '}
            <button className="slide-arrow slide-next" id="slideNext" type="button" aria-label="Next event" hidden>
              ›
            </button>
            {' '}
            <a href="/pages/miu-hub.html">
              MIU Hub
              {' '}
              <span aria-hidden="true">→</span>
            </a>
            {' '}
            <a href="/pages/events.html">
              Events
              {' '}
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </header>
        {' '}
        <div className="events-slideshow-track" id="eventsSlideshowTrack"></div>
        {' '}
        <div className="events-slideshow-dots" id="eventsSlideshowDots"></div>
      </section>
    </div>
    {' '}
    <a className="miu-campus-banner" href="/clubs" aria-label="Be a part of something bigger. Explore clubs">
      {' '}
      <div className="miu-banner-heading">
        <span>
          Be a
          {' '}
          <em>part</em>
          <br />
          of something
          {' '}
          <em>bigger!</em>
        </span>
      </div>
      {' '}
    </a>
    {' '}
    <section id="browseClubs" aria-labelledby="clubsPageTitle">
      <div className="miu-ref-hero clubs-page-hero">
        <div className="miu-ref-hero-copy">
          <span className="admin-eyebrow">Club directory</span>
          {' '}
          <h1 id="clubsPageTitle" className="miu-ref-hero-title">
            Explore
            {' '}
            <em>Clubs</em>
          </h1>
          {' '}
        </div>
      </div>
      {' '}
      <header className="miu-section-heading clubs-ref-heading">
        <h2 id="browseClubsTitle">All clubs</h2>
        {' '}
        <p className="miu-club-availability">
          <strong id="fullClubsStat">—</strong>
          {' '}
          Full
          {' '}
          <span aria-hidden="true">·</span>
          {' '}
          <strong id="openingSoonClubsStat">—</strong>
          {' '}
          Opening soon
        </p>
      </header>
      {' '}
      <div className="search-filter-section clubs-ref-controls" id="searchFilterSection">
        <div className="clubs-ref-search-row">
          <label className="miu-search">
            {' '}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5"></circle>
              <path d="m16 16 4.5 4.5"></path>
            </svg>
            {' '}
            <input id="clubSearchInput" type="search" aria-label="Search clubs" placeholder="Search clubs, events, or activities…" />
            {' '}
          </label>
          {' '}
          <button id="clubFilterToggleBtn" className="clubs-ref-filter-btn" type="button" aria-label="Show open clubs only" aria-pressed="false" title="Show open clubs only">
            {' '}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 6h16M7 12h10m-7 6h4"></path>
            </svg>
            {' '}
            <span className="clubs-ref-filter-dot" aria-hidden="true"></span>
            {' '}
          </button>
        </div>
        {' '}
        <div className="clubs-chips-scroller">
          <button className="clubs-chips-arrow is-prev" type="button" data-chips-step="-1" aria-label="Scroll categories left" hidden>
            ‹
          </button>
          {' '}
          <div id="categoryChips" className="category-chips clubs-ref-chips" role="group" aria-label="Filter clubs by category"></div>
          {' '}
          <button className="clubs-chips-arrow is-next" type="button" data-chips-step="1" aria-label="Scroll categories right">
            ›
          </button>
        </div>
      </div>
      {' '}
      <div id="clubGrid" className="club-grid clubs-ref-grid"></div>
      {' '}
      <div id="emptyClubsState" className="empty-state hidden">
        <svg className="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <path d="m21 21-4.3-4.3"></path>
          <path d="M8 11h6"></path>
        </svg>
        {' '}
        <h3>No matching clubs found</h3>
        {' '}
        <p>Try another search.</p>
        {' '}
        <button id="clearFiltersBtn" className="secondary-btn" type="button">Clear filters</button>
      </div>
    </section>
  </section>
);
