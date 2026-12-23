// Express 4 ignores the promise of an async route, so an error outside the route's own try/catch stopped the whole site
// (one malformed form was enough). This hands every such error to the error answer at the end of server.js, for app
// routes, routers and middleware alike. Express 5 does this itself: delete this file after moving to it.
const Layer = require('express/lib/router/layer');

Layer.prototype.handle_request = function handleRequest(req, res, next) {
  if (this.handle.length > 3) return next();
  try {
    const result = this.handle(req, res, next);
    if (typeof result?.catch === 'function') result.catch(error => next(error || new Error('Request failed')));
  } catch (error) { next(error); }
};
