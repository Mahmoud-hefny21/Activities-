// The page at /pages/event-form.html, served by Express (services/platform/react-pages.js) from this file.
import { useRef } from 'react';
import { ContentStudio, StudioHead } from '../../components/content/content-studio.jsx';
import { Field, FormSection } from '../../components/shared/form-section.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <StudioHead title="Event Studio" scripts={['cloudinary-upload']} />;

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>.
// New images go to Cloudinary (cloudinary-upload.js); only the returned URL is saved with the event.
export function App() {
  const image = useRef('');
  async function collect(form, say) {
    const input = form.elements.imageInput;
    const file = input.files[0];
    if (file) {
      say('Uploading image…');
      input.disabled = true;
      try {
        image.current = (await window.uploadImageToCloudinary(file, 'feed')).url;
        input.value = '';
      } finally {
        input.disabled = false;
      }
    }
    const value = id => form.elements[id].value;
    return {
      title: value('titleInput'),
      date: value('dateInput'),
      time: value('timeInput'),
      endTime: value('endTimeInput'),
      location: value('locationInput'),
      registrationEnabled: value('registrationEnabledInput') === 'true',
      // Attendance can be taken with or without registration (without it, any student in the audience checks in).
      attendanceEnabled: value('registrationEnabledInput') === 'true' && value('attendanceEnabledInput') === 'true',
      attendanceAudience: value('eventAudienceInput'),
      budget: value('budgetInput'),
      description: value('descInput'),
      image: image.current
    };
  }
  function fill(form, item) {
    const set = (id, value) => {
      form.elements[id].value = value;
    };
    set('titleInput', item.title || '');
    set('dateInput', item.date || '');
    set('timeInput', item.time || '');
    set('endTimeInput', item.endTime || '');
    set('locationInput', item.location || '');
    set('registrationEnabledInput', item.registrationEnabled === false ? 'false' : 'true');
    set('attendanceEnabledInput', item.attendanceEnabled === true ? 'true' : 'false');
    set('eventAudienceInput', ['members', 'all_students'].includes(item.attendanceAudience) ? item.attendanceAudience : '');
    set('budgetInput', item.budget || '');
    set('descInput', item.description || '');
    image.current = item.image || '';
  }
  return (
    <ContentStudio
      type="event"
      pageTitle="Event Studio"
      label="EVENT MODULE"
      formTitle="New event"
      listTitle="Your events"
      collect={collect}
      fill={fill}
      reset={() => {
        image.current = '';
      }}
    >
      <FormSection title="Event">
        <Field input="titleInput" label="Title" wide>
          <input id="titleInput" required />
        </Field>
        <Field input="descInput" label="Description" wide>
          <textarea id="descInput" />
        </Field>
        <Field input="imageInput" label="Image (required for review)" wide>
          <input id="imageInput" type="file" accept="image/*" />
        </Field>
      </FormSection>
      <FormSection title="Date and place">
        <Field input="dateInput" label="Event date" wide>
          <input id="dateInput" type="date" />
        </Field>
        <Field input="timeInput" label="Start time" half>
          <input id="timeInput" type="time" />
        </Field>
        <Field input="endTimeInput" label="End time" half>
          <input id="endTimeInput" type="time" />
        </Field>
        <Field input="locationInput" label="Location" wide>
          <input id="locationInput" />
        </Field>
      </FormSection>
      <FormSection title="Students">
        <Field input="eventAudienceInput" label="Who can attend">
          <select id="eventAudienceInput" defaultValue="">
            <option value="" disabled>
              Choose the event audience
            </option>
            <option value="all_students">All university students</option>
            <option value="members">Club members only</option>
          </select>
        </Field>
        <Field input="registrationEnabledInput" label="Registration">
          <select id="registrationEnabledInput" defaultValue="false">
            <option value="false">Not needed</option>
            <option value="true">Students register</option>
          </select>
        </Field>
        <Field input="attendanceEnabledInput" label="Attendance" id="attendanceEnabledField">
          <select id="attendanceEnabledInput" defaultValue="false">
            <option value="false">Not recorded</option>
            <option value="true">Recorded</option>
          </select>
        </Field>
        <Field input="budgetInput" label="Budget (optional)">
          <input id="budgetInput" type="text" />
        </Field>
      </FormSection>
    </ContentStudio>
  );
}
