// The page at /pages/sponsor-form.html, served by Express (services/platform/react-pages.js) from this file.
import { useRef } from 'react';
import { ContentStudio, fileToDataUrl, readFields, writeFields } from '../../components/content/content-studio.jsx';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <title>{"Sponsor Studio · MIU Activities"}</title>
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/pages/content-form.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <script src={asset('/assets/js/feed-media.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <script src={asset('/assets/js/cloudinary-upload.js')} defer></script>
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container" data-react-root></main>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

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
        <label>Sponsor Name</label>
        {' '}
        <input id="sponsorNameInput" required />
        {' '}
        <label>Company Name</label>
        {' '}
        <input id="sponsorCompanyInput" />
        {' '}
        <label>Contact Person</label>
        {' '}
        <input id="sponsorContactInput" />
        {' '}
        <label>Email</label>
        {' '}
        <input id="sponsorEmailInput" type="email" />
        {' '}
        <label>Phone Number</label>
        {' '}
        <input id="sponsorPhoneInput" type="tel" />
        {' '}
        <label>Sponsorship Type</label>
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
        <label>Sponsorship Amount/Value</label>
        {' '}
        <input id="sponsorAmountInput" type="text" placeholder="e.g. 50,000 EGP" />
        {' '}
        <label>Sponsorship Benefits</label>
        {' '}
        <textarea id="sponsorBenefitsInput" placeholder="What benefits will the sponsor receive?" />
        {' '}
        <label>Description</label>
        {' '}
        <textarea id="sponsorDescInput" />
        {' '}
        <label>Company Logo (required for review)</label>
        {' '}
        <input id="sponsorLogoInput" type="file" accept="image/*" />
        {' '}
        <small className="meta">Required to submit; optional for drafts.</small>
        {' '}
        <label>Attachment/Agreement (optional)</label>
        {' '}
        <input id="sponsorAttachmentInput" type="file" onChange={async event => {
          const input = event.currentTarget, file = input.files[0];
          if (file && file.size > 3 * 1024 * 1024) { input.value = ''; say('Choose an attachment up to 3 MB.'); return; }
          if (file) media.current.attachment = await fileToDataUrl(file);
        }} />
        {' '}
        <label>Additional Notes</label>
        {' '}
        <textarea id="sponsorNotesInput" />
      </>}
    </ContentStudio>
  );
}
