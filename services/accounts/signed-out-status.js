// Registration status checks (GET) run for every visitor who opens an event. A signed-out visitor is
// a normal case, so the status answer is 200 { signedIn: false, code?, message } instead of a 401 that
// the browser logs as a red console error. Registering and cancelling (POST/DELETE) still get the
// guard's real 401, and a signed-out visitor never receives any registration data.
function allowSignedOutStatus(guard) {
  return function signedOutStatusGuard(req, res, next) {
    if (req.method !== 'GET') return guard(req, res, next);
    const send = res.json;
    res.json = function json(body) {
      res.json = send;
      if (res.statusCode === 401) {
        res.status(200);
        return send.call(this, { signedIn: false, code: body?.code, message: body?.message });
      }
      return send.call(this, body);
    };
    return guard(req, res, next);
  };
}
module.exports = { allowSignedOutStatus };
