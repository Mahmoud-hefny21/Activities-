// The answer when a page is missing or something fails: a page for people, JSON for /api. Registered last.
const { privatePage } = require('./react-pages');
const { escapeHtml } = require('./helpers');

let httpErrorPageTemplate;
function sendHttpErrorPage(res, status, title, detail) {
  const retryButton = status >= 500 ? '<button class="retry-action" type="button" data-action="reload">Try again</button>' : '';
  httpErrorPageTemplate ??= privatePage('error-page');
  const html = httpErrorPageTemplate
    .replaceAll('{{STATUS}}', escapeHtml(status))
    .replaceAll('{{TITLE}}', escapeHtml(title))
    .replaceAll('{{DETAIL}}', escapeHtml(detail))
    .replace('{{RETRY_BUTTON}}', retryButton)
    .replace(
      '<a class="home-action" href="/">Go to home</a>',
      status === 401
        ? '<a class="home-action" href="/pages/applicant-login.html">Sign in</a> <a class="home-action" href="/">Go to home</a>'
        : '<a class="home-action" href="/">Go to home</a>'
    );
  return res.status(status).type('html').send(html);
}

function registerErrorPages(app) {
  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ status: 404, code: 'API_NOT_FOUND', message: 'The requested action is currently unavailable.' });
    }
    return sendHttpErrorPage(res, 404, 'We couldn’t find that page', 'The link may be wrong or old.');
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const isMalformedJson = error instanceof SyntaxError && error.status === 400 && Object.hasOwn(error, 'body');
    const isPayloadTooLarge =
      error.status === 413 || error.statusCode === 413 || error.type === 'entity.too.large' || error.code === 'LIMIT_FILE_SIZE';
    const isDuplicate = error.code === 11000;
    const isValidation = error.name === 'ValidationError' || error.name === 'CastError';
    const status = isMalformedJson
      ? 400
      : isPayloadTooLarge
        ? 413
        : isDuplicate
          ? 409
          : isValidation
            ? 422
            : [400, 401, 403, 404, 408, 409, 413, 422, 429, 503].includes(error.status)
              ? error.status
              : 500;
    if (status === 500) {
      console.error('Request failed:', error.name || 'Error');
      if (req.path === '/api/uploads/cloudinary-signature') {
        console.error(
          'Cloudinary signature failure location:',
          String(error.stack || '')
            .split('\n')
            .slice(1, 7)
            .join(' | ')
        );
      }
    }
    const code =
      {
        400: 'INVALID_REQUEST',
        401: 'SIGN_IN_REQUIRED',
        403: 'ACCESS_DENIED',
        404: 'NOT_FOUND',
        408: 'REQUEST_TIMEOUT',
        409: 'CONFLICT',
        413: 'PAYLOAD_TOO_LARGE',
        422: 'VALIDATION_FAILED',
        429: 'TOO_MANY_REQUESTS',
        500: 'INTERNAL_ERROR',
        503: 'SERVICE_UNAVAILABLE'
      }[status] || 'REQUEST_FAILED';
    const details = isMalformedJson
      ? [{ field: 'request', message: 'The form data was incomplete or incorrectly formatted.' }]
      : isPayloadTooLarge
        ? [{ field: 'upload', message: 'Reduce the file size and submit again.' }]
        : isDuplicate
          ? Object.keys(error.keyPattern || {}).map(field => ({ field, message: 'This value is already in use.' }))
          : error.name === 'ValidationError'
            ? Object.values(error.errors || {}).map(fieldError => ({
                field: fieldError.path,
                message: fieldError.kind === 'required' ? 'This field is required.' : 'Check the value entered for this field.'
              }))
            : error.name === 'CastError'
              ? [{ field: error.path, message: 'Use a valid value for this field.' }]
              : [];
    const message = isMalformedJson
      ? 'The request could not be read. Check the submitted form and try again.'
      : isPayloadTooLarge
        ? 'This upload is larger than the allowed limit. Choose a smaller file or remove large attachments.'
        : isDuplicate
          ? `This information already exists${Object.keys(error.keyPattern || {}).length ? ` (${Object.keys(error.keyPattern).join(', ')}).` : '. Check for a duplicate name or email address.'}`
          : isValidation
            ? `Some submitted information needs to be corrected${details.length ? `: ${details.map(item => item.field.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._-]+/g, ' ')).join(', ')}.` : '.'}`
            : status === 409
              ? 'This action conflicts with the latest saved information. Refresh and try again.'
              : status === 503
                ? 'The service is temporarily unavailable. Your changes have not been confirmed as saved.'
                : 'Something went wrong while processing this request. Please try again.';
    if (req.path.startsWith('/api/')) {
      return res.status(status).json({ status, code, message, ...(details.length ? { details } : {}) });
    }
    const pageTitle =
      status === 413
        ? 'Your request is too large'
        : status === 422
          ? 'Check the information you entered'
          : status === 409
            ? 'This action needs an update'
            : status === 503
              ? 'The service is temporarily unavailable'
              : status === 400
                ? 'The request could not be read'
                : 'Something went wrong';
    const pageDetail = details.length ? details.map(item => `${item.field}: ${item.message}`).join(' ') : message;
    return sendHttpErrorPage(res, status, pageTitle, pageDetail);
  });
}

module.exports = { sendHttpErrorPage, registerErrorPages };
