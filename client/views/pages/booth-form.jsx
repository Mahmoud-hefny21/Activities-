// The page at /pages/booth-form.html, served by Express (services/platform/react-pages.js) from this file.
import { ContentStudio, StudioHead, readFields, writeFields } from '../../components/content/content-studio.jsx';
import { Field, FormSection } from '../../components/shared/form-section.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <StudioHead title="Booth Studio" />;

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>.
const FIELDS = {
  boothName: 'boothNameInput',
  boothPurpose: 'boothPurposeInput',
  boothDescription: 'boothDescInput',
  boothLocation: 'boothLocationInput',
  boothSize: 'boothSizeInput',
  boothEquipment: 'boothEquipmentInput',
  boothSetupDate: 'boothSetupDateInput',
  boothOpenDate: 'boothOpenDateInput',
  boothCloseDate: 'boothCloseDateInput',
  boothContact: 'boothContactInput',
  boothNotes: 'boothNotesInput'
};

export function App() {
  return (
    <ContentStudio
      type="booth"
      pageTitle="Booth Studio"
      label="BOOTH MODULE"
      formTitle="New booth request"
      listTitle="Your booths"
      collect={form => readFields(form, FIELDS)}
      fill={(form, item) => writeFields(form, FIELDS, item)}
    >
      <FormSection title="Booth">
        <Field input="boothNameInput" label="Booth name" wide>
          <input id="boothNameInput" required />
        </Field>
        <Field input="boothPurposeInput" label="Booth purpose" wide>
          <textarea id="boothPurposeInput" />
        </Field>
        <Field input="boothDescInput" label="Description (optional)" wide>
          <textarea id="boothDescInput" />
        </Field>
      </FormSection>
      <FormSection title="Dates">
        <Field input="boothOpenDateInput" label="Opening date">
          <input id="boothOpenDateInput" type="date" />
        </Field>
        <Field input="boothCloseDateInput" label="Closing date">
          <input id="boothCloseDateInput" type="date" />
        </Field>
        <Field input="boothSetupDateInput" label="Setup date (optional)" wide>
          <input id="boothSetupDateInput" type="date" />
        </Field>
      </FormSection>
      <FormSection title="Place and contact">
        <Field input="boothLocationInput" label="Preferred location">
          <input id="boothLocationInput" placeholder="e.g. Main hall, Gate area" />
        </Field>
        <Field input="boothSizeInput" label="Booth size (optional)">
          <input id="boothSizeInput" type="text" placeholder="e.g. 3x3 meters" />
        </Field>
        <Field input="boothEquipmentInput" label="Equipment needed (optional)" wide>
          <textarea id="boothEquipmentInput" />
        </Field>
        <Field input="boothContactInput" label="Contact person" wide>
          <input id="boothContactInput" />
        </Field>
        <Field input="boothNotesInput" label="Additional notes (optional)" wide>
          <textarea id="boothNotesInput" />
        </Field>
      </FormSection>
    </ContentStudio>
  );
}
