// The page at /pages/booth-form.html, served by Express (services/platform/react-pages.js) from this file.
import { ContentStudio, StudioHead, PickerInput, readFields, writeFields } from '../../components/content/content-studio.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export const Head = () => <StudioHead title="Booth Studio · MIU Activities" />;

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>.
const FIELDS = { boothName: 'boothNameInput', boothPurpose: 'boothPurposeInput', boothDescription: 'boothDescInput', boothLocation: 'boothLocationInput', boothSize: 'boothSizeInput', boothEquipment: 'boothEquipmentInput', boothSetupDate: 'boothSetupDateInput', boothOpenDate: 'boothOpenDateInput', boothCloseDate: 'boothCloseDateInput', boothContact: 'boothContactInput', boothNotes: 'boothNotesInput' };

export function App() {
  return (
    <ContentStudio type="booth" pageTitle="Booth Studio" label="BOOTH MODULE" formTitle="New booth request" listTitle="Your booths"
      collect={form => readFields(form, FIELDS)} fill={(form, item) => writeFields(form, FIELDS, item)}>
      <label htmlFor="boothNameInput">Booth Name</label>
      {' '}
      <input id="boothNameInput" required />
      {' '}
      <label htmlFor="boothPurposeInput">Booth Purpose</label>
      {' '}
      <textarea id="boothPurposeInput" />
      {' '}
      <label htmlFor="boothDescInput">Description</label>
      {' '}
      <textarea id="boothDescInput" />
      {' '}
      <label htmlFor="boothLocationInput">Preferred Location</label>
      {' '}
      <input id="boothLocationInput" placeholder="e.g. Main hall, Gate area" />
      {' '}
      <label htmlFor="boothSizeInput">Booth Size</label>
      {' '}
      <input id="boothSizeInput" type="text" placeholder="e.g. 3x3 meters" />
      {' '}
      <label htmlFor="boothEquipmentInput">Required Equipment</label>
      {' '}
      <textarea id="boothEquipmentInput" placeholder="List required equipment" />
      {' '}
      <label htmlFor="boothSetupDateInput">Setup Date</label>
      {' '}
      <PickerInput id="boothSetupDateInput" label="Setup Date" />
      {' '}
      <label htmlFor="boothOpenDateInput">Opening Date</label>
      {' '}
      <PickerInput id="boothOpenDateInput" label="Opening Date" />
      {' '}
      <label htmlFor="boothCloseDateInput">Closing Date</label>
      {' '}
      <PickerInput id="boothCloseDateInput" label="Closing Date" />
      {' '}
      <label htmlFor="boothContactInput">Contact Person</label>
      {' '}
      <input id="boothContactInput" />
      {' '}
      <label htmlFor="boothNotesInput">Additional Notes</label>
      {' '}
      <textarea id="boothNotesInput" />
    </ContentStudio>
  );
}
