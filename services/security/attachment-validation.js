const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
const OFFICE = 'application/vnd.openxmlformats-officedocument.',
  starts =
    (...bytes) =>
    file =>
      file.subarray(0, bytes.length).equals(Buffer.from(bytes));
const zip = starts(0x50, 0x4b, 0x03, 0x04),
  oldOffice = starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
// What the first bytes of each kind of file look like: the name and the type a browser sends prove nothing.
const DOCUMENTS = {
  'application/pdf': file => file.subarray(0, 5).toString() === '%PDF-',
  'application/msword': oldOffice,
  'application/vnd.ms-powerpoint': oldOffice,
  [`${OFFICE}wordprocessingml.document`]: zip,
  [`${OFFICE}presentationml.presentation`]: zip
};
const CHAT_FILES = {
  ...DOCUMENTS,
  'application/vnd.ms-excel': oldOffice,
  [`${OFFICE}spreadsheetml.sheet`]: zip,
  'image/png': starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
  'image/jpeg': starts(0xff, 0xd8, 0xff),
  'image/webp': file => file.subarray(0, 4).toString() === 'RIFF' && file.subarray(8, 12).toString() === 'WEBP'
};
// A data: address → { type, bytes }, or null when it is not one of these files.
function readFile(source, formats) {
  if (typeof source !== 'string' || source.length > (MAX_ATTACHMENT_BYTES * 4) / 3 + 200) return null;
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(source);
  if (!match || !Object.hasOwn(formats, match[1]) || match[2].length % 4) return null;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES || bytes.toString('base64') !== match[2]) return null;
  return formats[match[1]](bytes) ? { type: match[1], bytes } : null;
}
const validSponsorAttachment = source => source === '' || source === undefined || source === null || Boolean(readFile(source, DOCUMENTS));
const readChatFile = source => readFile(source, CHAT_FILES);
module.exports = { validSponsorAttachment, readChatFile, MAX_ATTACHMENT_BYTES };
