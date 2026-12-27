// Small questions about one request: its cookies, and whether it came from this site.
const httpSecurity = require('../security/http-security');

function secureCookieSuffix(req) {
  return httpSecurity.secureCookie(req);
}

function isSameOriginRequest(req) {
  return httpSecurity.sameOrigin(req);
}

function requestCookie(req, name) {
  const prefix = `${name}=`;
  return (
    String(req.headers.cookie || '')
      .split(';')
      .map(part => part.trim())
      .find(part => part.startsWith(prefix))
      ?.slice(prefix.length) || ''
  );
}

module.exports = { secureCookieSuffix, isSameOriginRequest, requestCookie };
