// The page at /dashboards/miu-events-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { confirmAction } from '../../components/shared/site-dialog.jsx';
import { localInputValue, publishTime } from '../../lib/publish-time.js';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { StorySharePanel } from '../../components/content/story-share-panel.jsx';
import { RegistrationCards } from '../../components/content/registration-sheet-list.jsx';
import {
  ApprovalPage,
  MenuItem,
  MenuStart,
  NumberCard,
  OverviewPanel,
  StaffBanner,
  StaffHead
} from '../../components/shared/staff-dashboard.jsx';
import { Field, FormSection } from '../../components/shared/form-section.jsx';
import { MIU_SEAL } from '../../lib/brand.js';
import { cairoToday, plural } from '../../lib/helpers.js';
export const htmlProps = { lang: 'en' };
export const bodyProps = { className: 'miu-events-dashboard-page staff-dashboard approval-dashboard' };

export const Head = () => (
  <StaffHead
    title="University Events Dashboard"
    live
    meta={<meta name="theme-color" content="#101827" />}
    styles={['modal-controls', 'pages/event-reports', 'pages/miu-events-dashboard', 'story-share-card']}
    scripts={['cloudinary-upload', 'story-share-card', 'story-layout-editor']}
  />
);

export function Body() {
  return (
    <ApprovalPage
      heading="University Events dashboard"
      scope="miu_events"
      label="University Events dashboard"
      brand="University Events"
      brandNote="Events Dashboard"
      menu={
        <>
          <MenuStart title="MIU EVENTS" overview="miuEventsOverview" />
          <h3>EVENT MANAGEMENT</h3>
          <MenuItem href="#miuEventsPanel" panel="miuEventsPanel">
            {'MIU events & posts'}
          </MenuItem>
          <MenuItem href="#miuEventRegistrationsPanel" panel="miuEventRegistrationsPanel">
            Registrations
          </MenuItem>
          <h3>DOWNLOADS</h3>
          <MenuItem href="/pages/miu-attendance.html">Take MIU event attendance</MenuItem>
        </>
      }
    >
      <section id="committee-overview" className="committee-card miu-events-dashboard-content">
        <StaffBanner title="University Events" note="University events and announcements." />
        <OverviewPanel
          id="miuEventsOverview"
          columns="4"
          after={
            <p className="miu-events-overview-actions">
              <a className="secondary-btn" href="/pages/miu-hub.html">
                Open MIU Hub
              </a>
            </p>
          }
        >
          <NumberCard
            label="Published updates"
            note="All events and announcements"
            count={{ id: 'miuEventsCount', children: '' }}
            panel="miuEventsPanel"
          />
          <NumberCard
            label="Upcoming events"
            note="Shown on Home and Calendar"
            count={{ id: 'miuUpcomingCount', children: '' }}
            panel="miuEventsPanel"
          />
          <NumberCard
            label="Announcements"
            note="Listed in MIU Hub"
            count={{ id: 'miuAnnouncementCount', children: '' }}
            panel="miuEventsPanel"
          />
          <NumberCard
            label="Faculty posts"
            note="Published as a faculty"
            count={{ id: 'miuFacultyCount', children: '' }}
            panel="miuEventsPanel"
          />
        </OverviewPanel>
        <section id="miuEventsPanel" className="committee-overview-panel" hidden></section>
        <section id="miuEventRegistrationsPanel" className="committee-overview-panel" hidden></section>
      </section>
    </ApprovalPage>
  );
}

// React logic: a hidden root that draws into the page's own containers (portals), so the sidebar
// and panels stay server-rendered for the dashboard sidebar component. The admin dashboard's Publishing tool
// (services/admin/admin-dashboard-pages.js) embeds the same App with only #miuEventsPanel present.
const MIU = { key: 'miu', name: 'Misr International University', image: MIU_SEAL };
const FILL = {
  universityPostType: 'type',
  universityPostTitle: 'title',
  universityPostDescription: 'description',
  universityPostDate: 'date',
  universityPostTime: 'time',
  universityPostLocation: 'location',
  universityQuestion: 'question'
};
const isLogo = source => window.isMiuEventLogo(source);

async function request(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
  });
  if (!response.ok) {
    let body = {};
    try {
      body = await response.json();
    } catch {
      /* No JSON body. */
    }
    throw new Error(body.message || `Request failed (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}
const Message = ({ id, message, children }) => (
  <p id={id} className={'message' + (message.error ? ' error' : '')} role="status" aria-live="polite">
    {message.text ?? children}
  </p>
);

function PostsPanel({ posts, readOnly, listMessage, reload, setListMessage, stories }) {
  const formRef = useRef(null);
  const [faculties, setFaculties] = useState([]);
  const [fields, setFields] = useState({ type: 'event', interaction: 'none', imageChoice: 'logo', publishedAs: 'miu' });
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState('');
  const [message, setMessage] = useState({ text: '' });
  const [busy, setBusy] = useState(false);
  const [wasReset, setWasReset] = useState(false);
  const [publishLater, setPublishLater] = useState(false);
  const [publishAt, setPublishAt] = useState('');
  const upload = useRef({ previewUrl: '', key: '', signature: '', file: null, image: null, saved: null });
  const element = id => formRef.current.elements[id] || document.getElementById(id);

  useEffect(() => {
    request('/api/miu-events/faculties', { cache: 'no-store' })
      .then(setFaculties)
      .catch(() => {
        /* MIU stays available when the faculty list cannot load. */
      });
    return () => {
      if (upload.current.previewUrl) URL.revokeObjectURL(upload.current.previewUrl);
    };
  }, []);
  const publisher = faculties.find(faculty => faculty.key === fields.publishedAs) || MIU;
  const isEvent = fields.type === 'event';
  // The publication time can be chosen for a new post, or changed while a scheduled post is still waiting.
  const canSchedule = !editing || Boolean(editing.publishAt && new Date(editing.publishAt).getTime() > Date.now());
  const existingPhoto = editing?.image && !isLogo(editing.image) ? editing.image : '';
  const shownImage = fields.imageChoice === 'logo' ? MIU.image : fields.imageChoice === 'custom' ? preview || existingPhoto : '';
  const dropPreview = () => {
    if (upload.current.previewUrl) URL.revokeObjectURL(upload.current.previewUrl);
    upload.current.previewUrl = '';
    setPreview('');
  };
  const change = (key, value) => setFields(current => ({ ...current, [key]: value }));

  function chooseImage(choice) {
    change('imageChoice', choice);
    if (choice !== 'custom') {
      element('universityPostImage').value = '';
      dropPreview();
    }
  }
  function pickFile(event) {
    const input = event.currentTarget,
      file = input.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      input.value = '';
      setMessage({ text: 'Choose a PNG, JPG, or WebP image up to 10 MB.', error: true });
      return;
    }
    dropPreview();
    upload.current.previewUrl = URL.createObjectURL(file);
    setPreview(upload.current.previewUrl);
    setMessage({ text: '' });
  }
  function startEdit(post) {
    const form = formRef.current;
    for (const [id, key] of Object.entries(FILL)) element(id).value = post[key] || '';
    element('universityInteraction').value = post.interaction || 'none';
    element('universityOptions').value = (post.options || []).join('\n');
    element('universityPostRegistration').value = String(post.registrationEnabled === true);
    element('universityPostAudience').value = post.attendanceAudience || 'all_students';
    // The publisher stays the same when editing, so links and identity do not change.
    const publishedAs = post.organization?.type === 'faculty' ? post.organization.key : 'miu';
    element('universityPublishedAs').value = publishedAs;
    dropPreview();
    const imageChoice = !post.image || isLogo(post.image) ? 'logo' : 'custom';
    form.elements.imageChoice.value = imageChoice;
    element('universityPostImage').value = '';
    upload.current.file = upload.current.image = null;
    setFields({ type: post.type, interaction: post.interaction || 'none', imageChoice, publishedAs });
    setEditing(post);
    setPublishLater(Boolean(post.publishAt));
    setPublishAt(post.publishAt ? localInputValue(new Date(post.publishAt)) : '');
    form.dataset.miuDirty = 'true';
    setMessage({ text: '' });
    // Attendance is set after the fields re-render (it is reset to "false" for announcements).
    requestAnimationFrame(() => {
      element('universityPostAttendance').value = String(post.attendanceEnabled === true);
    });
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    element('universityPostTitle').focus({ preventScroll: true });
  }
  async function remove(post, button) {
    if (!(await confirmAction('Remove this MIU post from the public website?'))) return;
    button.disabled = true;
    try {
      await request(`/api/miu-events/content/${post.id}`, { method: 'DELETE' });
      window.miuLiveData?.invalidate(['universityContent']);
      await reload();
    } catch (error) {
      setListMessage({ text: error.message, error: true });
      button.disabled = false;
    }
  }
  function onReset() {
    setEditing(null);
    setWasReset(true);
    setPublishLater(false);
    setPublishAt('');
    Object.assign(upload.current, { key: '', signature: '', file: null, image: null, saved: null });
    formRef.current.dataset.miuDirty = 'false';
    dropPreview();
    // The browser restores the defaults after this event.
    setTimeout(
      () =>
        setFields({
          type: element('universityPostType').value,
          interaction: element('universityInteraction').value,
          imageChoice: 'logo',
          publishedAs: element('universityPublishedAs').value
        }),
      0
    );
  }
  async function onSubmit(event) {
    event.preventDefault();
    const form = formRef.current,
      value = id => element(id).value;
    setBusy(true);
    setMessage({ text: editing ? 'Saving changes…' : 'Publishing…' });
    try {
      const registrationEnabled = isEvent && value('universityPostRegistration') === 'true';
      const imageChoice = form.elements.imageChoice.value,
        file = element('universityPostImage').files?.[0];
      if (imageChoice === 'custom' && !file && (!editing?.image || isLogo(editing.image))) throw new Error('Choose an image to upload.');
      const payload = {
        type: value('universityPostType'),
        interaction: value('universityInteraction'),
        question: value('universityQuestion').trim(),
        options: value('universityOptions')
          .split('\n')
          .map(line => line.trim())
          .filter(Boolean),
        title: value('universityPostTitle').trim(),
        description: value('universityPostDescription').trim(),
        date: value('universityPostDate'),
        time: value('universityPostTime'),
        location: value('universityPostLocation').trim(),
        registrationEnabled,
        attendanceEnabled: isEvent && value('universityPostAttendance') === 'true',
        attendanceAudience: value('universityPostAudience'),
        imageChoice,
        publishedAs: value('universityPublishedAs')
      };
      if (imageChoice === 'custom' && file) {
        if (typeof window.uploadImageToCloudinary !== 'function') throw new Error('Image upload is not available right now.');
        if (upload.current.file !== file) {
          upload.current.image = await window.uploadImageToCloudinary(file, 'university');
          upload.current.file = file;
        }
        payload.imageUrl = upload.current.image.url;
        payload.imagePublicId = upload.current.image.publicId;
      } else if (imageChoice === 'custom' && editing) payload.imageChoice = 'keep';
      if (editing) payload.updatedAt = editing.updatedAt || editing.createdAt || null;
      if (canSchedule) {
        const at = publishLater ? new Date(publishAt) : null;
        if (publishLater && (!publishAt || Number.isNaN(at.getTime()))) throw new Error('Choose the publication date and time.');
        if (publishLater && at.getTime() <= Date.now()) throw new Error('Choose a publication time in the future.');
        payload.publishAt = at ? at.toISOString() : '';
      }
      const body = JSON.stringify(payload);
      const submission = upload.current;
      if (submission.signature !== body) {
        Object.assign(submission, { key: crypto.randomUUID(), signature: body, saved: null });
      }
      const saved =
        submission.saved ||
        (await request(editing ? `/api/miu-events/content/${editing.id}` : '/api/miu-events/content', {
          method: editing ? 'PUT' : 'POST',
          headers: { 'Idempotency-Key': submission.key, 'X-Miu-Silent': '1' },
          body
        }));
      if (!Number.isSafeInteger(saved?.id) || saved.id < 1 || saved.type !== payload.type || (editing && saved.id !== editing.id)) {
        throw new Error('Could not confirm this update was saved. Check the published list before trying again.');
      }
      submission.saved = saved;
      window.miuLiveData?.invalidate(['universityContent']);
      if (isEvent && !saved.publishAt) {
        let published;
        try {
          published = await request(`/api/university-content/${saved.id}`, { cache: 'no-store' });
        } catch {
          /* The write may have completed even though the public read failed. */
        }
        if (
          published?.id !== saved.id ||
          published.type !== 'event' ||
          published.title !== saved.title ||
          published.date !== saved.date ||
          published.time !== saved.time ||
          new Date(published.updatedAt).getTime() !== new Date(saved.updatedAt).getTime()
        ) {
          throw new Error(
            'The event was saved, but public visibility could not be confirmed. Retry without changing the form to check again.'
          );
        }
      }
      const wasEditing = Boolean(editing);
      form.reset();
      setMessage({
        text: saved.publishAt
          ? `Scheduled. It goes live on the public website on ${publishTime(saved.publishAt)}.`
          : wasEditing
            ? 'Changes saved.'
            : 'Published.'
      });
      await reload();
    } catch (error) {
      setMessage({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="miu-events-section-heading">
        <div>
          <span className="committee-label">MIU POSTS</span>
          <h2>Manage MIU events and posts</h2>
        </div>
      </header>
      <p id="miuReadOnlyNotice" className="miu-read-only-notice" hidden={!readOnly}>
        View only
      </p>
      <div className="miu-events-management-grid">
        <form
          id="universityPostForm"
          className="university-publisher-form"
          ref={formRef}
          hidden={readOnly}
          onSubmit={onSubmit}
          onReset={onReset}
        >
          <h3 id="universityPostFormTitle">{editing ? 'Edit university update' : 'New university update'}</h3>
          <FormSection title="Post">
            <Field input="universityPostType" label="Post type">
              <select
                id="universityPostType"
                name="type"
                disabled={Boolean(editing)}
                onChange={event => {
                  change('type', event.target.value);
                  if (event.target.value !== 'event') element('universityPostAttendance').value = 'false';
                }}
              >
                <option value="event">Event</option>
                <option value="announcement">Announcement</option>
              </select>
            </Field>
            <Field input="universityPublishedAs" label="Published as">
              <select
                id="universityPublishedAs"
                name="publishedAs"
                disabled={Boolean(editing)}
                value={fields.publishedAs}
                onChange={event => change('publishedAs', event.target.value)}
              >
                <option value="miu">MIU — Misr International University</option>
                {faculties.length > 0 && (
                  <optgroup label="Faculty">
                    {faculties.map(faculty => (
                      <option key={faculty.key} value={faculty.key}>
                        {faculty.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </Field>
            <Field input="universityPostTitle" label="Title" wide>
              <input id="universityPostTitle" name="title" required maxLength="140" placeholder="e.g. University welcome event" />
            </Field>
            <Field input="universityPostDescription" label="Details" wide>
              <textarea id="universityPostDescription" name="description" required maxLength="2000" />
            </Field>
          </FormSection>
          <div id="universityEventFields" hidden={!isEvent}>
            <FormSection title="Date and place">
              <Field input="universityPostDate" label="Date (optional)">
                <input id="universityPostDate" name="date" type="date" />
              </Field>
              <Field input="universityPostTime" label="Time (optional)">
                <input id="universityPostTime" name="time" type="time" />
              </Field>
              <Field input="universityPostLocation" label="Location" wide>
                <input id="universityPostLocation" name="location" maxLength="160" placeholder="Building or venue" />
              </Field>
            </FormSection>
            <FormSection title="Students">
              <Field input="universityPostAudience" label="Who can attend" id="universityAudienceField" wide>
                <select id="universityPostAudience" name="attendanceAudience" defaultValue="" required={isEvent}>
                  <option value="" disabled>
                    Choose the event audience
                  </option>
                  <option value="all_students">All university students</option>
                  <option value="members">Club members only</option>
                </select>
              </Field>
              <Field input="universityPostRegistration" label="Registration">
                <select id="universityPostRegistration" name="registrationEnabled">
                  <option value="false">Not needed</option>
                  <option value="true">Students register</option>
                </select>
              </Field>
              {/* Attendance can be taken with or without registration. */}
              <Field input="universityPostAttendance" label="Attendance" id="universityAttendanceField">
                <select id="universityPostAttendance" name="attendanceEnabled">
                  <option value="false">Not recorded</option>
                  <option value="true">Recorded</option>
                </select>
              </Field>
            </FormSection>
          </div>
          <FormSection title="Student response">
            <Field input="universityInteraction" label="Response" wide>
              <select id="universityInteraction" onChange={event => change('interaction', event.target.value)}>
                <option value="none">No response</option>
                <option value="poll">Poll — choose one option</option>
                <option value="evaluation">Evaluation — rate from 1 to 5</option>
              </select>
              {fields.interaction !== 'none' && <small>Admin and Public Relations only</small>}
            </Field>
            <Field
              input="universityQuestion"
              label="Poll or evaluation question"
              id="universityQuestionField"
              wide
              hidden={fields.interaction === 'none'}
            >
              <input id="universityQuestion" maxLength="300" required={fields.interaction !== 'none'} />
            </Field>
            <Field
              input="universityOptions"
              label="Poll options (one per line, 2–20)"
              id="universityOptionsField"
              wide
              hidden={fields.interaction !== 'poll'}
            >
              <textarea id="universityOptions" required={fields.interaction === 'poll'} />
            </Field>
          </FormSection>
          <FormSection title="Image">
            <fieldset className="choice-cards" aria-label="Image shown with the post">
              <label>
                <input type="radio" name="imageChoice" value="logo" defaultChecked onChange={() => chooseImage('logo')} />
                <strong>MIU logo</strong>
              </label>
              <label>
                <input type="radio" name="imageChoice" value="custom" onChange={() => chooseImage('custom')} />
                <strong>My image</strong>
              </label>
            </fieldset>
            <Field input="universityPostImage" label="Upload image" id="universityImageField" wide hidden={fields.imageChoice !== 'custom'}>
              <input id="universityPostImage" type="file" accept="image/png,image/jpeg,image/webp" onChange={pickFile} />
            </Field>
          </FormSection>
          {canSchedule && (
            <FormSection title="Publishing">
              <fieldset className="choice-cards" aria-label="When should it go live?">
                <label>
                  <input type="radio" name="publishTiming" value="now" checked={!publishLater} onChange={() => setPublishLater(false)} />
                  <strong>Now</strong>
                </label>
                <label>
                  <input type="radio" name="publishTiming" value="later" checked={publishLater} onChange={() => setPublishLater(true)} />
                  <strong>Later</strong>
                </label>
              </fieldset>
              {publishLater && (
                <Field input="universityPublishAt" label="Publication date and time" wide>
                  <input
                    id="universityPublishAt"
                    type="datetime-local"
                    required
                    value={publishAt}
                    min={localInputValue(new Date())}
                    onChange={event => setPublishAt(event.target.value)}
                  />
                  <small>Hidden until then.</small>
                </Field>
              )}
            </FormSection>
          )}
          <button id="publishUniversityPostBtn" className="primary-btn" type="submit" disabled={busy}>
            {editing ? 'Save changes' : publishLater ? 'Schedule update' : wasReset ? 'Publish update' : 'Publish to website'}
          </button>
          <button type="button" className="secondary-btn" hidden={!editing} onClick={() => formRef.current.reset()}>
            Cancel editing
          </button>
          <Message id="universityPostMessage" message={message} />
        </form>
        <aside className="university-publisher-preview" hidden={readOnly}>
          {shownImage ? (
            <img id="universityPostPreview" alt="Post image preview" src={shownImage} />
          ) : (
            <img id="universityPostPreview" alt="Post image preview" hidden />
          )}
          <div className="miu-publisher-chip">
            <img id="universityPublisherLogo" src={publisher.image || MIU.image} alt="" />
            <strong id="universityPublisherName">{publisher.name}</strong>
          </div>
        </aside>
      </div>
      <section className="miu-post-records">
        <details className="miu-records-collapse">
          <summary>
            <span className="miu-records-collapse-title">
              <h3>Published MIU updates</h3>
              {Array.isArray(posts) && <span className="miu-records-count">{posts.length}</span>}
            </span>
          </summary>
          <div className="miu-records-collapse-body">
            <Message id="universityPostListMessage" message={listMessage}>
              Loading updates
            </Message>
            <div id="universityPostRecords" data-collapse-after="4" className="records">
              {posts &&
                (posts.length ? (
                  posts.map(post => (
                    <article key={post.id} className="record">
                      <div className="record-head">
                        <div>
                          <h3 className="record-title">{post.title}</h3>
                          {post.publishAt && (
                            <p className="record-meta miu-record-scheduled">
                              <span className="status-badge status-scheduled">Scheduled</span>
                              {` Goes live ${publishTime(post.publishAt)}`}
                            </p>
                          )}
                          <p className="record-meta miu-record-publisher">
                            <img src={post.organization?.image || MIU.image} alt="" />
                            {post.organization?.name || MIU.name}
                          </p>
                          <p className="record-meta">
                            {(post.type === 'event' ? 'Event' : 'Announcement') +
                              (post.date ? ` · ${post.date}` : '') +
                              (post.time ? ` · ${window.formatSiteTime?.(post.time) || post.time}` : '') +
                              (post.location ? ` · ${post.location}` : '')}
                          </p>
                          {post.type === 'event' && (
                            <p className="record-meta">
                              {(post.attendanceAudience === 'members' ? 'Current members of any MIU club' : 'All university students') +
                                (post.registrationEnabled
                                  ? ` · ${post.attendanceEnabled ? 'Attendance will be recorded' : 'Attendance will not be recorded'}`
                                  : '')}
                            </p>
                          )}
                        </div>
                        {!readOnly && (
                          <div className="record-actions">
                            <button type="button" data-edit-university-post={Number(post.id)} onClick={() => startEdit(post)}>
                              Edit
                            </button>
                            <button
                              className="danger"
                              type="button"
                              data-delete-university-post={Number(post.id)}
                              onClick={event => remove(post, event.currentTarget)}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                      <p>{post.description}</p>
                    </article>
                  ))
                ) : (
                  <p className="empty">No university posts have been published.</p>
                ))}
            </div>
          </div>
        </details>
      </section>{' '}
      {stories ? (
        <StorySharePanel mode="miu" as="section" className="story-share-panel miu-story-panel" />
      ) : (
        <section className="story-share-panel miu-story-panel" data-story-share="miu" hidden></section>
      )}
    </>
  );
}

function RegistrationsPanel({ openRef }) {
  const [message, setMessage] = useState({ text: null });
  const [events, setEvents] = useState(null);
  const version = useRef(0);
  async function load() {
    const current = ++version.current;
    setMessage({ text: 'Loading event registrations…' });
    try {
      const rows = await request('/api/miu-events/registrations', { cache: 'no-store' });
      if (current !== version.current) return;
      const list = Array.isArray(rows) ? rows : [];
      const total = list.reduce((sum, event) => sum + (event.registrations?.length || 0), 0);
      setMessage({ text: `${plural(list.length, 'event')} · ${plural(total, 'registration')}.` });
      setEvents(list);
    } catch (error) {
      if (current !== version.current) return;
      setMessage({ text: error.message, error: true });
      setEvents(null);
    }
  }
  openRef.current = load;
  return (
    <>
      <header className="miu-events-section-heading">
        <div>
          <span className="committee-label">MIU EVENT REGISTRATIONS</span>
          <h2>Registrations</h2>
          <p>Choose an event.</p>
        </div>
        <div className="miu-events-section-actions">
          <button id="refreshMiuRegistrationsBtn" className="secondary-btn" type="button" onClick={load}>
            Refresh
          </button>
        </div>
      </header>
      <Message id="miuRegistrationsMessage" message={message}>
        Loading registrations
      </Message>
      <div id="miuRegistrationsList" className="records">
        {events && (
          <RegistrationCards
            events={events}
            emptyText="No MIU events currently allow registration."
            cardClass="record registration-event"
            headingTag="h3"
            emptyClass="empty"
          />
        )}
      </div>
    </>
  );
}

// standalone is false inside the admin dashboard, which has no stories panel.
export function App({ standalone = true }) {
  const [posts, setPosts] = useState(null);
  const [readOnly, setReadOnly] = useState(false);
  const [listMessage, setListMessage] = useState({ text: null });
  const [failed, setFailed] = useState(false);
  const version = useRef(0);
  const openRegistrations = useRef(null);
  const load = async () => {
    const current = ++version.current;
    setListMessage({ text: 'Loading published posts…' });
    try {
      const response = await fetch('/api/miu-events/content', {
        credentials: 'same-origin',
        cache: 'no-store',
        siteStartupNonBlocking: true
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
      if (current !== version.current) return;
      const list = Array.isArray(data) ? data : [];
      setReadOnly(response.headers.get('X-Can-Publish') === '0');
      setPosts(list);
      setFailed(false);
      setListMessage({ text: list.length ? `${plural(list.length, 'update')} published by MIU.` : 'No MIU posts published yet.' });
    } catch (error) {
      if (current === version.current) {
        setListMessage({ text: error.message, error: true });
        setPosts(null);
        setFailed(true);
      }
    }
  };
  useEffect(() => {
    if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(load);
    else setTimeout(load, 0);
    const unwatch = window.siteStartup?.watch?.(load);
    const onPanel = event => {
      if (event.detail?.panelId === 'miuEventRegistrationsPanel') openRegistrations.current?.();
    };
    window.addEventListener('dashboard:panel-change', onPanel);
    return () => {
      if (typeof unwatch === 'function') unwatch();
      window.removeEventListener('dashboard:panel-change', onPanel);
    };
  }, []);

  const target = id => document.getElementById(id);
  const today = cairoToday();
  // Scheduled posts are not live yet, so the overview counts only published ones.
  const count = filter => (posts ? String(posts.filter(post => !post.publishAt && filter(post)).length) : '—');
  const counters = {
    miuEventsCount: failed ? '—' : count(() => true),
    miuUpcomingCount: count(post => post.type === 'event' && post.date && post.date >= today),
    miuAnnouncementCount: count(post => post.type === 'announcement'),
    miuFacultyCount: count(post => post.organization?.type === 'faculty')
  };
  return (
    <>
      {Object.entries(counters).map(([id, value]) => target(id) && createPortal(value, target(id), id))}
      {target('miuEventsPanel') &&
        createPortal(
          <PostsPanel
            posts={posts}
            readOnly={readOnly}
            listMessage={listMessage}
            reload={load}
            setListMessage={setListMessage}
            stories={standalone}
          />,
          target('miuEventsPanel')
        )}
      {target('miuEventRegistrationsPanel') &&
        createPortal(<RegistrationsPanel openRef={openRegistrations} />, target('miuEventRegistrationsPanel'))}
    </>
  );
}
