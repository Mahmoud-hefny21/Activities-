// /api/graduates: the Graduate Students page of the Admin, PR and Dean dashboards. Every address asks the server for
// one of those three roles; hiding the page is never the protection.
const express = require('express');
const models = require('./graduate-models');
const { createGraduates } = require('./graduates');
const { createCertificates } = require('./certificates');
const { MAX_FILE_BYTES, isPng } = require('./certificate-pdf');
const { certificateEmail } = require('./certificate-email');
const { registerGraduateSync } = require('./graduate-sync');

const STAFF = ['pr', 'dean'];
const UPLOAD_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];

function registerGraduates(app, deps) {
  const {
    getAccount,
    isAdmin,
    databaseReady,
    sameOrigin,
    inTransaction,
    recordClosedStaffAccount,
    afterGraduation = async () => {},
    afterUndo = async () => {},
    emailSender = () => null
  } = deps;
  const graduates = createGraduates({ ...models, ...deps }),
    certificates = createCertificates({ ...models, ...deps });
  const router = express.Router();
  router.use(async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!databaseReady()) return res.status(503).json({ message: 'Graduate students are temporarily unavailable.' });
      const account = await getAccount(req, res);
      if (!STAFF.includes(account?.role) && !(await isAdmin(req, res))) {
        return account
          ? res.status(403).json({ message: 'Only the Admin, Public Relations and Dean of Student Life can open graduate students.' })
          : res.status(401).json({ message: 'Sign in to open graduate students.' });
      }
      if (req.method !== 'GET' && !sameOrigin(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
      req.graduatesActor = req.securityActor?.email || account?.email || '';
      req.graduatesRole = req.securityActor?.role || account?.role || 'admin';
      next();
    } catch (error) {
      console.error('Graduate access check failed:', error.name);
      res.status(503).json({ message: 'Your access could not be checked. Please try again.' });
    }
  });
  const answer =
    (work, status = 200) =>
    async (req, res) => {
      try {
        const result = await work(req, res);
        if (!res.headersSent) res.status(status).json(result);
      } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Graduates request failed:', error.code || error.name, error.message);
        const conflict = ['VERSION_CONFLICT', 11000].includes(error.code);
        res
          .status(conflict ? 409 : 503)
          .json({
            message: conflict
              ? 'This changed at the same time. Refresh and try again.'
              : 'This could not be done right now. Please try again.'
          });
      }
    };
  const pdf = (res, bytes, name) =>
    res
      .type('application/pdf')
      .set('Content-Disposition', `inline; filename="certificate.pdf"; filename*=UTF-8''${encodeURIComponent(name)}.pdf`)
      .send(bytes);

  router.get(
    '/',
    answer(async () => ({ graduates: await graduates.list(), majors: await graduates.majors() }))
  );
  router.post(
    '/',
    answer(async req => {
      const { ended, closed, ...graduate } = await inTransaction(session =>
        graduates.graduate({ email: req.body?.email, by: req.graduatesActor, session, recordClosedStaffAccount })
      );
      await afterGraduation(String(req.body.email).trim().toLowerCase(), ended, closed);
      return graduate;
    }, 201)
  );
  router.get(
    '/students',
    answer(() => graduates.eligibleStudents())
  );

  router.get(
    '/templates',
    answer(async () => ({ templates: await certificates.templates() }))
  );
  router.post(
    '/templates',
    express.raw({ type: UPLOAD_TYPES, limit: MAX_FILE_BYTES }),
    answer(async req => {
      const bytes = req.body,
        fileName =
          String(req.query.name || '')
            .replace(/[\u0000-\u001f]/g, '')
            .trim()
            .slice(0, 200) || 'Certificate';
      req.body = {}; // the activity log reads the fields of the body, not a file
      return { template: await certificates.upload(bytes, fileName, req.graduatesActor, req.query.from) };
    }, 201)
  );
  router.post(
    '/templates/miu',
    answer(async req => ({ template: await certificates.addMiuDesign(req.graduatesActor) }), 201)
  );
  router.put(
    '/templates/:id',
    answer(async req => ({ template: await certificates.activate(req.params.id, req.body?.fields) }))
  );
  router.patch(
    '/templates/:id',
    answer(async req => ({ template: await certificates.rename(req.params.id, req.body?.name) }))
  );
  router.delete(
    '/templates/:id',
    answer(async req => certificates.remove(req.params.id))
  );
  router.get(
    '/templates/:id/blank',
    answer(async (req, res) => {
      const { name, bytes } = await certificates.blank(req.params.id);
      pdf(res, bytes, `${name} - to sign`);
    })
  );
  router.get(
    '/templates/:id/file',
    answer(async (req, res) => pdf(res, await certificates.designFile(req.params.id), 'Certificate design'))
  );

  router.post(
    '/images',
    express.raw({ type: UPLOAD_TYPES, limit: MAX_FILE_BYTES }),
    answer(async req => {
      const bytes = req.body;
      req.body = {};
      return certificates.uploadPicture(bytes);
    }, 201)
  );
  router.get(
    '/images/:id',
    answer(async (req, res) => {
      const bytes = await certificates.pictureFile(req.params.id);
      res.type(isPng(bytes) ? 'png' : 'jpeg').send(bytes);
    })
  );

  router.get(
    '/certificates/:id/file',
    answer(async (req, res) => {
      const { name, bytes } = await certificates.certificateFile(req.params.id);
      pdf(res, bytes, `${name} - certificate`);
    })
  );
  // Emails the certificate, as a PDF, to the graduate's own email.
  router.post(
    '/certificates/:id/email',
    answer(async req => {
      const { name, graduateId, bytes } = await certificates.certificateFile(req.params.id);
      const graduate = await graduates.find(graduateId);
      const sendEmail = emailSender();
      if (!sendEmail) {
        const error = new Error('Email is not set up on this server, so the certificate cannot be sent. Download the PDF instead.');
        error.status = 503;
        throw error;
      }
      try {
        await sendEmail({ to: graduate.email, ...certificateEmail({ name, bytes }) });
      } catch (error) {
        console.error('Certificate email failed:', error.code || error.name);
        throw Object.assign(new Error('The email could not be sent. Try again, or download the PDF and send it yourself.'), {
          status: 502
        });
      }
      return { email: graduate.email };
    })
  );
  router.get(
    '/:id',
    answer(async req => {
      const graduate = await graduates.find(req.params.id);
      return { ...(await graduates.history(graduate)), certificates: await certificates.issued(graduate) };
    })
  );
  router.delete(
    '/:id',
    answer(async req => {
      const { email, clubs, applications, ...undone } = await inTransaction(session =>
        graduates.undo({ id: req.params.id, by: req.graduatesActor || 'admin', role: req.graduatesRole, session })
      );
      await afterUndo(email, clubs, applications);
      return undone;
    })
  );
  router.get(
    '/:id/certificate-preview',
    answer(async (req, res) =>
      pdf(res, await certificates.preview(await graduates.certificateFacts(await graduates.find(req.params.id))), 'Preview')
    )
  );
  router.post(
    '/:id/certificates',
    answer(async req => {
      const graduate = await graduates.find(req.params.id);
      return {
        certificate: await certificates.issue(
          graduate,
          await graduates.certificateFacts(graduate),
          req.graduatesActor,
          req.body?.again === true
        )
      };
    }, 201)
  );
  // A file over the limit or a broken upload answers like every other error.
  router.use((error, req, res, next) =>
    res.headersSent
      ? next(error)
      : res
          .status(error.status || 400)
          .json({
            message:
              error.type === 'entity.too.large' ? 'The file is larger than 10 MB.' : 'The upload could not be read. Please try again.'
          })
  );
  app.use('/api/graduates', router);
  return registerGraduateSync(app, { ...models, ...deps, graduates, afterGraduation });
}

module.exports = { registerGraduates };
