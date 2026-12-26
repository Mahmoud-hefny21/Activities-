// The page at /pages/booth-form.html, served by Express (services/platform/react-pages.js) from this file.
import { ContentStudio, StudioHead, PickerInput, readFields, writeFields } from '../../components/content/content-studio.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export const Head = () => <StudioHead title="Booth Studio" />;

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>.
const FIELDS = { boothName: 'boothNameInput', boothPurpose: 'boothPurposeInput', boothDescription: 'boothDescInput', boothLocation: 'boothLocationInput', boothSize: 'boothSizeInput', boothEquipment: 'boothEquipmentInput', boothSetupDate: 'boothSetupDateInput', boothOpenDate: 'boothOpenDateInput', boothCloseDate: 'boothCloseDateInput', boothContact: 'boothContactInput', boothNotes: 'boothNotesInput' };

export function App() {
  return (
    <ContentStudio type="booth" pageTitle="Booth Studio" label="BOOTH MODULE" formTitle="New booth request" listTitle="Your booths"
      collect={form => readFields(form, FIELDS)} fill={(form, item) => writeFields(form, FIELDS, item)}>
      <label htmlFor="boothNameInput">Booth name</label>
      {' '}
      <input id="boothNameInput" required />
      {' '}
      <label htmlFor="boothPurposeInput">Booth purpose</label>
      {' '}
      <textarea id="boothPurposeInput" />
      {' '}
      <label htmlFor="boothDescInput">Description (optional)</label>
      {' '}
      <textarea id="boothDescInput" />
      {' '}
      <label htmlFor="boothLocationInput">Preferred location</label>
      {' '}
      <input id="boothLocationInput" placeholder="e.g. Main hall, Gate area" />
      {' '}
      <label htmlFor="boothSizeInput">Booth size (optional)</label>
      {' '}
      <input id="boothSizeInput" type="text" placeholder="e.g. 3x3 meters" />
      {' '}
      <label htmlFor="boothEquipmentInput">Equipment needed (optional)</label>
      {' '}
      <textarea id="boothEquipmentInput" placeholder="List required equipment" />
      {' '}
      <label htmlFor="boothSetupDateInput">Setup date (optional)</label>
      {' '}
      <PickerInput id="boothSetupDateInput" label="Setup date" />
      {' '}
      <label htmlFor="boothOpenDateInput">Opening date</label>
      {' '}
      <PickerInput id="boothOpenDateInput" label="Opening date" />
      {' '}
      <label htmlFor="boothCloseDateInput">Closing date</label>
      {' '}
      <PickerInput id="boothCloseDateInput" label="Closing date" />
      {' '}
      <label htmlFor="boothContactInput">Contact person</label>
      {' '}
      <input id="boothContactInput" />
      {' '}
      <label htmlFor="boothNotesInput">Additional notes (optional)</label>
      {' '}
      <textarea id="boothNotesInput" />
    </ContentStudio>
  );
}
