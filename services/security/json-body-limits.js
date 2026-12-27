// JSON request bodies are small everywhere except on the routes that accept files or images as base64
// (club content and sponsor files, workflow attachments, event report photos, speaker CVs, applicant
// photos, chat files, member and year-plan imports, admin club images). Base64 expands binary files by about one
// third, so those routes keep room for a file whose decoded size is capped at 10 MiB.
const express = require('express');

const LARGE_JSON_LIMIT = '15mb';
const DEFAULT_JSON_LIMIT = '1mb';
const LARGE_JSON_ROUTES =
  /^\/api\/(?:admin|clubs?|events|workflow|post-event-reports|event-reports|speaker-requests|public\/speaker-invites|miu-events|committee|dean|supervisor|applications|chats|my-forms|custom-dashboard)(?:\/|$)/;

const acceptsLargeJson = path => LARGE_JSON_ROUTES.test(String(path || ''));

function jsonBodyLimits() {
  const large = express.json({ limit: LARGE_JSON_LIMIT });
  const small = express.json({ limit: DEFAULT_JSON_LIMIT });
  return (req, res, next) => (acceptsLargeJson(req.path) ? large : small)(req, res, next);
}

module.exports = { jsonBodyLimits, acceptsLargeJson, LARGE_JSON_LIMIT, DEFAULT_JSON_LIMIT };
