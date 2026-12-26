// The page at /pages/sponsor-form.html, served by Express (services/platform/react-pages.js) from this file.
import { useRef } from 'react';
import { ContentStudio, StudioHead, fileToDataUrl, readFields, writeFields } from '../../components/content/content-studio.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export const Head = () => <StudioHead title="Sponsor Studio" scripts={['cloudinary-upload']} />;

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>.
// New logos go to Cloudinary (cloudinary-upload.js); only the returned URL is saved with the request.
const FIELDS = { sponsorName: 'sponsorNameInput', sponsorCompany: 'sponsorCompanyInput', sponsorContact: 'sponsorContactInput', sponsorEmail: 'sponsorEmailInput', sponsorPhone: 'sponsorPhoneInput', sponsorType: 'sponsorTypeInput', sponsorAmount: 'sponsorAmountInput', sponsorBenefits: 'sponsorBenefitsInput', sponsorDescription: 'sponsorDescInput', sponsorNotes: 'sponsorNotesInput' };

export function App() {
  const media = useRef({ logo: '', attachment: '' });
  async function collect(form, say) {
    const input = form.elements.sponsorLogoInput;
    const file = input.files[0];
    if (file) {
      say('Uploading logo…');
      input.disabled = true;
      try { media.current.logo = (await window.uploadImageToCloudinary(file, 'feed')).url; input.value = ''; }
      finally { input.disabled = false; }
    }
    return { ...readFields(form, FIELDS), sponsorLogo: media.current.logo, sponsorAttachment: media.current.attachment };
  }
  function fill(form, item) {
    writeFields(form, FIELDS, item, { sponsorType: 'bronze' });
    media.current = { logo: item.sponsorLogo || '', attachment: item.sponsorAttachment || '' };
  }
  return (
    <ContentStudio type="sponsor" pageTitle="Sponsor Studio" label="SPONSOR MODULE" formTitle="New sponsor request" listTitle="Your sponsors"
      collect={collect} fill={fill} reset={() => { media.current = { logo: '', attachment: '' }; }}>
      {say => <>
        <label htmlFor="sponsorNameInput">Sponsor name</label>
        {' '}
        <input id="sponsorNameInput" required />
        {' '}
        <label htmlFor="sponsorCompanyInput">Company name</label>
        {' '}
        <input id="sponsorCompanyInput" />
        {' '}
        <label htmlFor="sponsorContactInput">Contact person</label>
        {' '}
        <input id="sponsorContactInput" />
        {' '}
        <label htmlFor="sponsorEmailInput">Email</label>
        {' '}
        <input id="sponsorEmailInput" type="email" />
        {' '}
        <label htmlFor="sponsorPhoneInput">Phone number</label>
        {' '}
        <input id="sponsorPhoneInput" type="tel" />
        {' '}
        <label htmlFor="sponsorTypeInput">Sponsorship type</label>
        {' '}
        <select id="sponsorTypeInput">
          <option value="bronze">Bronze</option>
          {' '}
          <option value="silver">Silver</option>
          {' '}
          <option value="gold">Gold</option>
          {' '}
          <option value="platinum">Platinum</option>
        </select>
        {' '}
        <label htmlFor="sponsorAmountInput">Sponsorship amount/value</label>
        {' '}
        <input id="sponsorAmountInput" type="text" placeholder="e.g. 50,000 EGP" />
        {' '}
        <label htmlFor="sponsorBenefitsInput">Sponsorship benefits (optional)</label>
        {' '}
        <textarea id="sponsorBenefitsInput" placeholder="What benefits will the sponsor receive?" />
        {' '}
        <label htmlFor="sponsorDescInput">Description</label>
        {' '}
        <textarea id="sponsorDescInput" />
        {' '}
        <label htmlFor="sponsorLogoInput">Company Logo (required for review)</label>
        {' '}
        <input id="sponsorLogoInput" type="file" accept="image/*" />
        {' '}
        <small className="meta">Required to submit; optional for drafts.</small>
        {' '}
        <label htmlFor="sponsorAttachmentInput">Attachment/Agreement (optional)</label>
        {' '}
        <input id="sponsorAttachmentInput" type="file" onChange={async event => {
          const input = event.currentTarget, file = input.files[0];
          if (file && file.size > 3 * 1024 * 1024) { input.value = ''; say('Choose an attachment up to 3 MB.'); return; }
          if (file) media.current.attachment = await fileToDataUrl(file);
        }} />
        {' '}
        <label htmlFor="sponsorNotesInput">Additional notes (optional)</label>
        {' '}
        <textarea id="sponsorNotesInput" />
      </>}
    </ContentStudio>
  );
}
