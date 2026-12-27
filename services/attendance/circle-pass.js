const crypto = require('node:crypto');

const CIRCLE_CODE_PATTERN = /^([a-f0-9]{12})(?:\.[a-f0-9]{10})?$/i;

let rendererPromise;
function loadRenderer() {
  rendererPromise ??= import('../../circle-code/circle-renderer.js').catch(error => {
    rendererPromise = undefined;
    throw error;
  });
  return rendererPromise;
}

async function renderCirclePassPng(code, day, logoSource) {
  const { renderTicketQr } = await loadRenderer();
  return renderTicketQr(code, day, logoSource);
}

function parseCircleCode(raw) {
  if (typeof raw !== 'string') return null;
  const match = CIRCLE_CODE_PATTERN.exec(raw.trim());
  return match ? match[1].toLowerCase() : null;
}

function createCirclePassStore({ CirclePass, clock = Date.now }) {
  async function getOrCreateCirclePass(passKey, originalPayload, meta = {}) {
    if (!passKey || typeof passKey !== 'string') throw new Error('Pass key is required.');
    if (!originalPayload || typeof originalPayload !== 'string') throw new Error('Original payload is required.');

    const existing = await CirclePass.findOne({ passKey }).lean();
    if (existing) {
      if (existing.originalPayload !== originalPayload) {
        throw new Error('The pass key must identify a single payload version.');
      }
      return existing.circleCode;
    }

    const expiresAt = meta.expiresAt instanceof Date ? meta.expiresAt : new Date(meta.expiresAt || clock() + 30000);
    for (let attempt = 0; attempt < 5; attempt++) {
      const circleCode = crypto.randomBytes(6).toString('hex');
      try {
        await CirclePass.create([
          {
            passKey,
            circleCode,
            originalPayload,
            ownerId: String(meta.ownerId || ''),
            eventKey: String(meta.eventKey || ''),
            eventDate: String(meta.eventDate || ''),
            expiresAt
          }
        ]);
        return circleCode;
      } catch (error) {
        if (error?.code !== 11000) throw error;
        const concurrent = await CirclePass.findOne({ passKey }).lean();
        if (concurrent) {
          if (concurrent.originalPayload !== originalPayload) {
            throw new Error('The pass key must identify a single payload version.');
          }
          return concurrent.circleCode;
        }
      }
    }
    throw new Error('Could not allocate a unique circle code.');
  }

  async function findByCode(raw) {
    const code = parseCircleCode(raw);
    if (!code) return null;
    const pass = await CirclePass.findOne({ circleCode: code }).lean();
    if (!pass) return null;
    if (pass.expiresAt && new Date(pass.expiresAt).getTime() <= clock()) return null;
    return pass;
  }

  return { getOrCreateCirclePass, findByCode };
}

function resolveCirclePass(store, canScanPass) {
  return async (req, res, next) => {
    try {
      const raw = req.body?.code;
      const code = parseCircleCode(raw);
      if (!code) return res.status(400).json({ error: 'Invalid circle code', message: 'Invalid circle code.' });

      const pass = await store.findByCode(raw);
      if (!pass || !(await canScanPass(req, pass.passKey, pass))) {
        return res.status(404).json({ error: 'Pass not found', message: 'Pass not found or expired.' });
      }

      res.set('Cache-Control', 'no-store');
      return res.json({ payload: pass.originalPayload });
    } catch (error) {
      next(error);
    }
  };
}

module.exports = {
  CIRCLE_CODE_PATTERN,
  parseCircleCode,
  renderCirclePassPng,
  createCirclePassStore,
  resolveCirclePass
};
