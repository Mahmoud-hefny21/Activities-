// The page at /pages/sponsor-form.html, served by Express (services/platform/react-pages.js) from this file.
import { useRef } from 'react';
import { ContentStudio, StudioHead, fileToDataUrl, readFields, writeFields } from '../../components/content/content-studio.jsx';
import { Field, FormSection } from '../../components/shared/form-section.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <StudioHead title="Sponsor Studio" scripts={['cloudinary-upload']} />;

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>.
// New logos go to Cloudinary (cloudinary-upload.js); only the returned URL is saved with the request.
const FIELDS = {
  sponsorName: 'sponsorNameInput',
  sponsorCompany: 'sponsorCompanyInput',
  sponsorContact: 'sponsorContactInput',
  sponsorEmail: 'sponsorEmailInput',
  sponsorPhone: 'sponsorPhoneInput',
  sponsorType: 'sponsorTypeInput',
  sponsorAmount: 'sponsorAmountInput',
  sponsorBenefits: 'sponsorBenefitsInput',
  sponsorDescription: 'sponsorDescInput',
  sponsorNotes: 'sponsorNotesInput'
};

export function App() {
  const media = useRef({ logo: '', attachment: '' });
  async function collect(form, say) {
    const input = form.elements.sponsorLogoInput;
    const file = input.files[0];
    if (file) {
      say('Uploading logo…');
      input.disabled = true;
      try {
        media.current.logo = (await window.uploadImageToCloudinary(file, 'feed')).url;
        input.value = '';
      } finally {
        input.disabled = false;
      }
    }
    return { ...readFields(form, FIELDS), sponsorLogo: media.current.logo, sponsorAttachment: media.current.attachment };
  }
  function fill(form, item) {
    writeFields(form, FIELDS, item, { sponsorType: 'bronze' });
    media.current = { logo: item.sponsorLogo || '', attachment: item.sponsorAttachment || '' };
  }
  return (
    <ContentStudio
      type="sponsor"
      pageTitle="Sponsor Studio"
      label="SPONSOR MODULE"
      formTitle="New sponsor request"
      listTitle="Your sponsors"
      collect={collect}
      fill={fill}
      reset={() => {
        media.current = { logo: '', attachment: '' };
      }}
    >
      {say => (
        <>
          <FormSection title="Sponsor">
            <Field input="sponsorNameInput" label="Sponsor name">
              <input id="sponsorNameInput" required />
            </Field>
            <Field input="sponsorCompanyInput" label="Company name">
              <input id="sponsorCompanyInput" />
            </Field>
            <Field input="sponsorTypeInput" label="Sponsorship type">
              <select id="sponsorTypeInput">
                <option value="bronze">Bronze</option>
                <option value="silver">Silver</option>
                <option value="gold">Gold</option>
                <option value="platinum">Platinum</option>
              </select>
            </Field>
            <Field input="sponsorAmountInput" label="Sponsorship amount/value">
              <input id="sponsorAmountInput" type="text" placeholder="e.g. 50,000 EGP" />
            </Field>
            <Field input="sponsorLogoInput" label="Company logo (required for review)" wide>
              <input id="sponsorLogoInput" type="file" accept="image/*" />
            </Field>
          </FormSection>
          <FormSection title="Contact">
            <Field input="sponsorContactInput" label="Contact person" wide>
              <input id="sponsorContactInput" />
            </Field>
            <Field input="sponsorEmailInput" label="Email">
              <input id="sponsorEmailInput" type="email" />
            </Field>
            <Field input="sponsorPhoneInput" label="Phone number">
              <input id="sponsorPhoneInput" type="tel" />
            </Field>
          </FormSection>
          <FormSection title="Details">
            <Field input="sponsorDescInput" label="Description" wide>
              <textarea id="sponsorDescInput" />
            </Field>
            <Field input="sponsorBenefitsInput" label="Sponsorship benefits (optional)" wide>
              <textarea id="sponsorBenefitsInput" />
            </Field>
            <Field input="sponsorAttachmentInput" label="Attachment/Agreement (optional)" wide>
              <input
                id="sponsorAttachmentInput"
                type="file"
                onChange={async event => {
                  const input = event.currentTarget,
                    file = input.files[0];
                  if (file && file.size > 3 * 1024 * 1024) {
                    input.value = '';
                    say('Choose an attachment up to 3 MB.');
                    return;
                  }
                  if (file) media.current.attachment = await fileToDataUrl(file);
                }}
              />
            </Field>
            <Field input="sponsorNotesInput" label="Additional notes (optional)" wide>
              <textarea id="sponsorNotesInput" />
            </Field>
          </FormSection>
        </>
      )}
    </ContentStudio>
  );
}
