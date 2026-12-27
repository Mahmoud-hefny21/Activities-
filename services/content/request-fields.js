// What each kind of request (event, feed post, sponsor, booth, entry permit) is called and saves.
const { cleanText } = require('../platform/helpers');

// Dedicated content types. Each module (Event, Feed, Sponsor, Booth) assigns its own type.
const CONTENT_TYPES = ['event', 'feed', 'sponsor', 'booth', 'entry_permit'];
const contentSingular = {
  event: 'event',
  feed: 'feed post',
  sponsor: 'sponsor request',
  booth: 'booth request',
  entry_permit: 'entry permit',
  year_plan: 'year plan'
};

function isContentType(value) {
  return CONTENT_TYPES.includes(value);
}

function contentSingularLabel(type) {
  return contentSingular[type] || 'content';
}

function extractSponsorFields(body) {
  return {
    sponsorName: cleanText(body.sponsorName, 140),
    sponsorCompany: cleanText(body.sponsorCompany, 140),
    sponsorContact: cleanText(body.sponsorContact, 100),
    sponsorEmail: cleanText(body.sponsorEmail, 140),
    sponsorPhone: cleanText(body.sponsorPhone, 40),
    sponsorType: cleanText(body.sponsorType, 40),
    sponsorAmount: cleanText(body.sponsorAmount, 80),
    sponsorBenefits: cleanText(body.sponsorBenefits, 2000),
    sponsorDescription: cleanText(body.sponsorDescription, 2000),
    sponsorLogo: typeof body.sponsorLogo === 'string' ? body.sponsorLogo.slice(0, 4 * 1024 * 1024) : '',
    sponsorAttachment: typeof body.sponsorAttachment === 'string' ? body.sponsorAttachment : '',
    sponsorNotes: cleanText(body.sponsorNotes, 2000)
  };
}

function extractBoothFields(body) {
  return {
    boothName: cleanText(body.boothName, 140),
    boothPurpose: cleanText(body.boothPurpose, 2000),
    boothDescription: cleanText(body.boothDescription, 2000),
    boothLocation: cleanText(body.boothLocation, 140),
    boothSize: cleanText(body.boothSize, 60),
    boothEquipment: cleanText(body.boothEquipment, 2000),
    boothSetupDate: cleanText(body.boothSetupDate, 40),
    boothOpenDate: cleanText(body.boothOpenDate, 40),
    boothCloseDate: cleanText(body.boothCloseDate, 40),
    boothContact: cleanText(body.boothContact, 100),
    boothNotes: cleanText(body.boothNotes, 2000)
  };
}

function validEntryPermitItems(items) {
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.length <= 100 &&
    items.every(item => {
      const quantity = Number(item?.quantity);
      return (
        Number.isInteger(quantity) &&
        quantity >= 1 &&
        quantity <= 10000 &&
        Boolean(cleanText(item?.number, 80)) &&
        Boolean(cleanText(item?.details, 1000))
      );
    })
  );
}

// Type-specific fields attached to every content request.
function extractContentFields(type, body) {
  if (type === 'sponsor') return extractSponsorFields(body);
  if (type === 'booth') return extractBoothFields(body);
  if (type === 'entry_permit') {
    const permitItems = Array.isArray(body.permitItems)
      ? body.permitItems
          .slice(0, 100)
          .map(item => ({
            quantity: Math.max(1, Math.min(10000, Math.floor(Number(item?.quantity) || 1))),
            number: cleanText(item?.number, 80),
            details: cleanText(item?.details, 1000)
          }))
          .filter(item => item.number || item.details)
      : [];
    return { permitItems };
  }
  return {};
}

// The public title of a request: sponsors and booths are titled by their name field.
function contentTitle(type, body) {
  const title = cleanText(body.title, 140);
  if (title) return title;
  if (type === 'sponsor') return cleanText(body.sponsorName, 140);
  if (type === 'booth') return cleanText(body.boothName, 140);
  return '';
}

function contentRequiresTitle(type) {
  return ['event', 'feed', 'entry_permit'].includes(type);
}

function missingRequiredPublicContentImage(type, content) {
  if (type === 'event' || type === 'feed') return !String(content?.image || '').trim();
  if (type === 'sponsor') return !String(content?.sponsorLogo || '').trim();
  return false;
}

module.exports = {
  CONTENT_TYPES,
  isContentType,
  contentSingularLabel,
  extractSponsorFields,
  extractBoothFields,
  validEntryPermitItems,
  extractContentFields,
  contentTitle,
  contentRequiresTitle,
  missingRequiredPublicContentImage
};
