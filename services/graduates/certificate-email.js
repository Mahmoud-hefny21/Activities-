// The email that sends a graduate their certificate: the site's one email design (platform/email-design.js),
// a formal message, and the certificate itself attached as a PDF.
const { emailContent } = require('../platform/email-design');

const TITLE = 'Certificate of Appreciation';
const SUBJECT = `MIU Activities: Your ${TITLE}`;

// A file name every mail program keeps: the student's name without characters that are not allowed in file names.
const fileName = name =>
  `${
    String(name || 'Graduate')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || 'Graduate'
  } - Certificate of Appreciation.pdf`;

function certificateEmail({ name, bytes }) {
  const student = String(name || '').trim();
  const content = emailContent({
    title: TITLE,
    greeting: `Dear ${student || 'Graduate'},`,
    message: [
      'On behalf of Misr International University, we are pleased to present you with your Certificate of Appreciation, in recognition of your outstanding participation and valuable contribution to university events and student activities.',
      'Your certificate is attached to this email as a PDF file.',
      'We sincerely thank you for your dedication throughout your years at the university, and we wish you every success in the next chapter of your life.'
    ].join('\n\n')
  });
  return { subject: SUBJECT, ...content, attachments: [{ filename: fileName(student), content: bytes, contentType: 'application/pdf' }] };
}

module.exports = { certificateEmail, SUBJECT };
