// Clubs from an Excel workbook (Admin → Clubs → Import clubs): the preview's current data, the import itself, and
// undoing the latest import. Everything of one batch is saved in one transaction together with its undo record.
const crypto = require('node:crypto');
const clubImportUndoService = require('./club-import-undo');
const { importDetails, mergeDetails } = require('./club-import-details');
const { assignNewClubRole, removeClubRoleAssignment } = require('./new-club-accounts');
const { fixEmail, personNameCase } = require('./excel-autofix');
const { syncClubBadges } = require('./member-badges');
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const { refuseGraduates } = require('../graduates/graduate-check');

// A club without a tagline gets the start of its description: whole sentences, or whole words, never cut inside a word.
const shortLine = text => {
  const line = String(text).replace(/\s+/g, ' ').trim();
  if (line.length <= 140) return line;
  return /^.+[.!?](?=\s)/.exec(line.slice(0, 141))?.[0] || line.slice(0, 139).replace(/\s+\S*$/, '') + '…';
};
const clubImportUndoAction = 'club_import_undo_state';
const clubImportUndoDoneAction = 'club_import_undo_done';
const clubImportUndoFields = club => ({
  name: club.name,
  category: club.category,
  description: club.description,
  image: club.image,
  imagePublicId: club.imagePublicId || '',
  profile: club.profile || {},
  officers: club.officers || {},
  updatedAt: club.updatedAt || null
});
const clubImportUndoAuditId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);

// `getClubs`, `getClubAccounts`, `getSessionSecret` and `adminEmail` are functions: the server replaces those values while it runs.
function registerClubImport(
  app,
  {
    Club,
    ClubAccount,
    Application,
    ContentRequest,
    EventRegistration,
    AttendanceSession,
    AttendanceAssignment,
    AttendanceRecord,
    SpeakerRequest,
    SpeakerInvite,
    StudentInterest,
    AuditLog,
    Graduate,
    StudentAccount,
    persistence,
    requireLiveDatabase,
    isSameOriginRequest,
    cloudinary,
    cloudinaryConfigured,
    cloudinaryFolders,
    readCloudinaryAsset,
    cleanText,
    emailMatches,
    makeClub,
    DEFAULT_REQUIREMENTS,
    writePrivateClubAccountsFile,
    getClubs,
    getClubAccounts,
    getSessionSecret,
    adminEmail
  }
) {
  const isTemporaryClubImageId = id =>
    typeof id === 'string' &&
    new RegExp(
      `^${cloudinaryFolders.club}/${cloudinaryFolders.club}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`,
      'i'
    ).test(id);

  app.post('/api/admin/clubs/import/cleanup', async (req, res) => {
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    const publicIds = Array.isArray(req.body?.publicIds) ? [...new Set(req.body.publicIds)] : [];
    if (publicIds.length > 2000 || publicIds.some(id => !isTemporaryClubImageId(id))) {
      return res.status(400).json({ message: 'Invalid temporary image list.' });
    }
    if (cloudinaryConfigured)
      await Promise.all(publicIds.map(id => cloudinary.uploader.destroy(id, { resource_type: 'image' }).catch(() => null)));
    return res.json({ cleaned: publicIds.length });
  });

  app.get('/api/admin/clubs/import/baseline', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!requireLiveDatabase(res)) return;
    try {
      const clubs = await Club.find({}).select('id name category description image archivedAt profile officers').lean();
      res.json(clubs);
    } catch (error) {
      console.error('Club import preview failed:', error.name);
      res.status(503).json({ message: 'Could not read current club data for the import preview.' });
    }
  });
  async function readClubImportUndo(importId) {
    const records = await AuditLog.find({ action: clubImportUndoAction, targetId: importId }).sort({ timestamp: 1 }).lean();
    if (!records.length) return null;
    const snapshot = { version: 1, clubs: [], accounts: [], source: null, undoneAt: null };
    for (const record of records) {
      const part = clubImportUndoService.open(record.details, getSessionSecret());
      snapshot.source ||= clubImportUndoService.importSource(part.source);
      if (part.undoneAt || part.supersededAt) snapshot.undoneAt = part.undoneAt || part.supersededAt; // records written before this change
      snapshot.clubs.push(...(part.clubs || []));
      for (const entry of part.accounts || []) {
        const existing = snapshot.accounts.find(item => item.email === entry.email);
        if (existing)
          existing.afterFingerprint = entry.afterFingerprint; // keep the first "before", latest "after"
        else snapshot.accounts.push({ ...entry });
      }
    }
    if (await AuditLog.exists({ action: clubImportUndoDoneAction, targetId: importId })) snapshot.undoneAt = snapshot.undoneAt || 'done';
    return { snapshot, latestRecord: records[records.length - 1] };
  }

  app.get('/api/admin/clubs/import/undo/latest', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!requireLiveDatabase(res)) return;
    try {
      const record = (await AuditLog.find({ action: clubImportUndoAction }).sort({ timestamp: -1 }).limit(1).lean())[0];
      if (!record) return res.json({ available: false });
      const { snapshot } = await readClubImportUndo(record.targetId);
      const created = snapshot.clubs.filter(entry => !entry.before).length;
      return res.json({
        available: !snapshot.undoneAt,
        undone: Boolean(snapshot.undoneAt),
        importId: record.targetId,
        imported: snapshot.clubs.length,
        created,
        updated: snapshot.clubs.length - created,
        source: snapshot.source,
        timestamp: record.timestamp,
        hasRoleChanges: snapshot.accounts.length > 0
      });
    } catch (error) {
      if (error.code === 'UNDO_UNREADABLE') return res.json({ available: false, unreadable: true });
      console.error('Club import undo status failed:', error.name);
      return res.status(503).json({ message: 'Undo status is temporarily unavailable.' });
    }
  });

  app.post('/api/admin/clubs/import/undo', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    if (!requireLiveDatabase(res)) return;
    const importId = typeof req.body?.importId === 'string' ? req.body.importId : '';
    if (!/^[0-9a-f-]{36}$/i.test(importId)) return res.status(400).json({ message: 'Choose a valid import to undo.' });
    const removedImages = [];
    try {
      const stored = await readClubImportUndo(importId);
      if (!stored) return res.status(404).json({ message: 'This import is no longer available to undo.' });
      const { snapshot } = stored;
      const latest = (await AuditLog.find({ action: clubImportUndoAction }).sort({ timestamp: -1 }).limit(1).lean())[0];
      if (latest?.targetId !== importId || snapshot.undoneAt) {
        return res
          .status(409)
          .json({ message: 'Only the latest completed import can be undone. A later import has replaced this undo option.' });
      }
      const session = await persistence.startSession();
      const restoredClubs = [],
        deletedClubIds = [];
      const restoredAccounts = new Map(),
        people = [];
      try {
        session.startTransaction();
        for (const entry of snapshot.clubs) {
          const current = await Club.findOne({ id: entry.id }).session(session).lean();
          if (!current || clubImportUndoService.fingerprint(clubImportUndoFields(current)) !== entry.afterFingerprint) {
            throw Object.assign(
              new Error(`Club ${entry.after.name} changed after this import. Reload the dashboard; the undo was not applied.`),
              { status: 409 }
            );
          }
          if (!entry.before) {
            // One at a time: a transaction in SQL Server answers one request at once.
            let activity = 0;
            for (const model of [
              Application,
              ContentRequest,
              EventRegistration,
              AttendanceSession,
              AttendanceAssignment,
              AttendanceRecord,
              SpeakerRequest,
              SpeakerInvite,
              StudentInterest
            ]) {
              activity += await model.countDocuments({ clubId: entry.id }).session(session);
            }
            if (activity > 0) {
              throw Object.assign(
                new Error(`${entry.after.name} has new activity since the import, so it was kept. No undo changes were applied.`),
                { status: 409 }
              );
            }
          }
        }
        for (const entry of snapshot.accounts) {
          const current = await ClubAccount.findOne({ email: entry.email }).session(session).lean();
          const fingerprint = current ? clubImportUndoService.fingerprint(current) : null;
          if (fingerprint !== entry.afterFingerprint) {
            throw Object.assign(new Error(`The club account ${entry.email} changed after import. No undo changes were applied.`), {
              status: 409
            });
          }
          people.push({ email: entry.email, before: current, after: entry.before });
        }
        // The accounts first: the database keeps a club while an account still points to it.
        for (const entry of snapshot.accounts) {
          await ClubAccount.deleteOne({ email: entry.email }, { session });
          if (entry.before) {
            const [restored] = await ClubAccount.create([entry.before], { session });
            restoredAccounts.set(entry.email, restored?.toObject ? restored.toObject() : restored);
          } else restoredAccounts.set(entry.email, null);
        }
        for (const entry of snapshot.clubs) {
          if (entry.before) {
            const restored = await Club.findOneAndUpdate(
              { id: entry.id },
              { $set: entry.before },
              { new: true, runValidators: true, session }
            ).lean();
            if (!restored) throw Object.assign(new Error(`Could not restore ${entry.before.name}.`), { status: 409 });
            // Whoever joined the members list only because of the sheet leaves it again.
            if (entry.joined?.length) {
              const club = await Club.findOne({ id: entry.id }).select('members memberRoster').session(session);
              const roster = Array.from(club.memberRoster).filter(member => !entry.joined.includes(member.email));
              club.members = Math.max(0, club.members - (club.memberRoster.length - roster.length));
              club.memberRoster = roster;
              await club.save({ session });
              Object.assign(restored, await Club.findOne({ id: entry.id }).session(session).lean());
            }
            restoredClubs.push(restored);
          } else {
            const result = await Club.deleteOne({ id: entry.id }, { session });
            if (!result.deletedCount)
              throw Object.assign(new Error(`Could not remove newly imported club ${entry.after.name}.`), { status: 409 });
            deletedClubIds.push(entry.id);
          }
          if (entry.after.imagePublicId && entry.after.imagePublicId !== entry.before?.imagePublicId)
            removedImages.push(entry.after.imagePublicId);
        }
        for (const [index, club] of restoredClubs.entries()) {
          if (await syncClubBadges({ Club, Application, StudentAccount, session, clubId: club.id, people }))
            restoredClubs[index] = await Club.findOne({ id: club.id }).session(session).lean();
        }
        await AuditLog.create(
          [
            {
              id: clubImportUndoAuditId(),
              actorEmail: adminEmail(),
              actorRole: 'admin',
              action: clubImportUndoDoneAction,
              targetType: 'club_import',
              targetId: importId,
              targetName: `Undo of ${snapshot.clubs.length} clubs`,
              details: '',
              timestamp: new Date()
            }
          ],
          { session }
        );
        await session.commitTransaction();
      } catch (error) {
        await session.abortTransaction().catch(() => {});
        throw error;
      } finally {
        await session.endSession();
      }

      const clubs = getClubs(),
        clubAccounts = getClubAccounts();
      for (const id of deletedClubIds) {
        const index = clubs.findIndex(club => Number(club.id) === Number(id));
        if (index >= 0) clubs.splice(index, 1);
      }
      for (const restored of restoredClubs) {
        const index = clubs.findIndex(club => Number(club.id) === Number(restored.id));
        if (index < 0) clubs.push(restored);
        else clubs[index] = restored;
      }
      for (const [email, account] of restoredAccounts) {
        const index = clubAccounts.findIndex(item => item.email === email);
        if (!account) {
          if (index >= 0) clubAccounts.splice(index, 1);
        } else if (index < 0) clubAccounts.push(account);
        else clubAccounts[index] = account;
      }
      if (cloudinaryConfigured)
        await Promise.all(
          [...new Set(removedImages)].map(id => cloudinary.uploader.destroy(id, { resource_type: 'image' }).catch(() => null))
        );
      return res.json({ undone: snapshot.clubs.length, message: `Restored ${snapshot.clubs.length} clubs to their pre-import state.` });
    } catch (error) {
      console.error('Club spreadsheet undo failed:', error.name, error.message);
      return res.status(error.status || 503).json({ message: error.status ? error.message : 'The import could not be safely undone.' });
    }
  });

  app.post('/api/admin/clubs/import', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    if (!requireLiveDatabase(res)) return;
    const records = req.body?.records;
    if (!Array.isArray(records) || !records.length || records.length > 25) {
      return res
        .status(400)
        .json({ message: 'Import requests are limited to 25 club rows. The admin tool splits larger workbooks into safe batches.' });
    }
    const normalizeName = value =>
      String(value || '')
        .normalize('NFKC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase('en-US');
    const knownClubAliases = new Map([
      ['miu theatre', 'theater'],
      ['tuners', 'tunners'],
      ['ieee miu sb', 'ieee'],
      ['miu-munal', 'mun']
    ]);
    const importKey = name => knownClubAliases.get(normalizeName(name)) || normalizeName(name);
    const validEmail = value =>
      typeof value === 'string' && value.length <= 254 && /^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/i.test(value.trim());
    const names = new Set();
    const uploadedIds = records.map(item => item?.image?.publicId).filter(id => typeof id === 'string');
    const importId =
      typeof req.body?.importId === 'string' && /^[0-9a-f-]{36}$/i.test(req.body.importId) ? req.body.importId : crypto.randomUUID();
    const importSource = clubImportUndoService.importSource(req.body?.source);
    let committed = false;
    let commitAttempted = false;
    try {
      const normalized = [];
      const existingClubNames = new Set(
        (await Club.find({}).select('name').lean()).flatMap(club => [normalizeName(club.name), importKey(club.name)])
      );
      for (let index = 0; index < records.length; index += 1) {
        const row = records[index] || {};
        const rowNumber = Number.isSafeInteger(row.rowNumber) && row.rowNumber >= 2 && row.rowNumber <= 1048576 ? row.rowNumber : index + 2;
        const rawName = typeof row.name === 'string' ? row.name.trim() : '';
        const name = cleanText(rawName, 80);
        const key = importKey(name);
        if (!key || rawName.length > 80 || names.has(key))
          throw Object.assign(new Error(`Club name is empty, longer than 80 characters, or duplicated at data row ${rowNumber}.`), {
            status: 400
          });
        names.add(key);
        // Same smart clean-up as the members import: email typos (e.g. @miuegpyt.edu) and name capital letters.
        const presidentEmail = fixEmail(row.presidentEmail);
        const vicePresidentEmail = fixEmail(row.vicePresidentEmail);
        // A second vice president gets the same club dashboard role as the vice president.
        const secondVicePresidentEmail = fixEmail(row.secondVicePresidentEmail);
        if (
          secondVicePresidentEmail &&
          (!validEmail(secondVicePresidentEmail) || [presidentEmail, vicePresidentEmail].includes(secondVicePresidentEmail))
        ) {
          throw Object.assign(
            new Error(
              `Check the second Vice President MIU email on data row ${rowNumber} (it must be valid and differ from the President and Vice President).`
            ),
            { status: 400 }
          );
        }
        const presidentName = personNameCase(cleanText(row.presidentName, 120));
        const vicePresidentName = personNameCase(cleanText(row.vicePresidentName, 120));
        if (
          !name ||
          (presidentEmail && (!validEmail(presidentEmail) || String(row.presidentName || '').trim().length > 120)) ||
          (vicePresidentEmail && (!validEmail(vicePresidentEmail) || String(row.vicePresidentName || '').trim().length > 120)) ||
          (presidentEmail && vicePresidentEmail && presidentEmail === vicePresidentEmail)
        ) {
          throw Object.assign(new Error(`Check the supplied President/Vice President names and MIU emails on data row ${rowNumber}.`), {
            status: 400
          });
        }
        if (emailMatches(presidentEmail) || emailMatches(vicePresidentEmail)) {
          throw Object.assign(new Error(`A club manager email on data row ${rowNumber} cannot be the configured admin account.`), {
            status: 400
          });
        }
        const category = cleanText(row.category, 80);
        const description = cleanText(row.description, 1200);
        // Existing clubs are updated: a blank description or a missing logo keeps what is already saved.
        const existingForRow = existingClubNames.has(normalizeName(name)) || existingClubNames.has(importKey(name));
        const hasImage = row.image && typeof row.image.url === 'string' && isTemporaryClubImageId(row.image.publicId);
        if (!existingForRow && (!description || !hasImage)) {
          throw Object.assign(new Error(`New clubs need a description and an embedded club logo (data row ${rowNumber}).`), {
            status: 400
          });
        }
        const image = hasImage ? await readCloudinaryAsset(row.image.url, row.image.publicId, cloudinaryFolders.club) : null;
        if (hasImage && !image)
          throw Object.assign(new Error(`The club image could not be verified on data row ${rowNumber}. Upload it again and retry.`), {
            status: 400
          });
        const supervisorEmail = String(row.supervisorEmail || '')
          .trim()
          .toLowerCase();
        if (
          supervisorEmail &&
          (!validEmail(supervisorEmail) || [presidentEmail, vicePresidentEmail].includes(supervisorEmail) || emailMatches(supervisorEmail))
        ) {
          throw Object.assign(
            new Error(
              `Check the Faculty Advisor MIU email on data row ${rowNumber} (it must differ from the President and Vice President).`
            ),
            { status: 400 }
          );
        }
        const details = importDetails(row);
        const newDetails = row.newClub && typeof row.newClub === 'object' ? row.newClub : row;
        normalized.push({
          name,
          category,
          description,
          image,
          presidentEmail,
          vicePresidentEmail,
          secondVicePresidentEmail,
          presidentName,
          vicePresidentName,
          supervisorEmail,
          details,
          newClub: {
            committee: cleanText(newDetails.committee, 100) || name,
            tagline: cleanText(newDetails.tagline, 140) || shortLine(description),
            requirements: cleanText(newDetails.requirements, 600) || DEFAULT_REQUIREMENTS
          }
        });
      }

      const currentClubs = await Club.find({})
        .select(
          'id name category description archivedAt image imagePublicId sortOrder members memberRoster committeeAvailability applicants applicationFields profile officers updatedAt'
        )
        .lean();
      const byName = new Map(currentClubs.map(club => [normalizeName(club.name), club]));
      const findClubByImportName = name => byName.get(normalizeName(name)) || byName.get(importKey(name)) || null;
      for (const row of normalized) {
        const match = findClubByImportName(row.name);
        if (match?.archivedAt) throw Object.assign(new Error(`${row.name} is archived. Restore it before importing.`), { status: 409 });
      }

      const savedAccounts = [];
      const changedAccounts = new Map();
      const importedClubs = [];
      const preparedRows = [];
      const undoClubs = [];
      const accountBefore = new Map();
      const captureAccount = async (email, session) => {
        if (!email || accountBefore.has(email)) return;
        accountBefore.set(email, await ClubAccount.findOne({ email }).session(session).lean());
      };
      const session = await persistence.startSession();
      try {
        session.startTransaction();
        let newPlace = Math.min(0, ...currentClubs.map(club => Number(club.sortOrder) || 0)) - 1; // first on the home page, as in home-order.js
        let nextId = Math.max(0, ...currentClubs.map(club => Number(club.id) || 0)) + 1;
        for (const row of normalized) {
          let club = findClubByImportName(row.name);
          if (club) {
            const before = clubImportUndoFields(club);
            const previousNameKey = normalizeName(club.name);
            const clubUpdate = { name: row.name, ...mergeDetails(club, row.details) };
            if (row.description) clubUpdate.description = row.description;
            if (row.image) {
              clubUpdate.image = row.image.url;
              clubUpdate.imagePublicId = row.image.publicId;
            }
            if (row.category) clubUpdate.category = row.category;
            const updated = await Club.findOneAndUpdate(
              { id: club.id, archivedAt: null },
              { $set: clubUpdate },
              { new: true, runValidators: true, session }
            ).lean();
            if (!updated) throw Object.assign(new Error(`Could not update ${row.name}.`), { status: 409 });
            club = updated;
            if (previousNameKey !== normalizeName(row.name)) byName.delete(previousNameKey);
            const after = clubImportUndoFields(club);
            undoClubs.push({ id: club.id, before, after, afterFingerprint: clubImportUndoService.fingerprint(after) });
          } else {
            const payload = {
              name: row.name,
              category: row.category || 'Other',
              description: row.description,
              committee: row.newClub.committee,
              tagline: row.newClub.tagline,
              requirements: row.newClub.requirements,
              imageUrl: row.image.url,
              imagePublicId: row.image.publicId,
              status: 'open'
            };
            club = await makeClub(payload, null, nextId, row.image);
            if (!club) throw Object.assign(new Error(`Complete the new-club details for ${row.name}.`), { status: 400 });
            club.applicationCycleStartedAt = new Date();
            club.sortOrder = newPlace--;
            Object.assign(club, mergeDetails({}, row.details));
            club.createdAt = new Date();
            club.updatedAt = club.createdAt;
            const [createdClub] = await Club.create([club], { session });
            if (createdClub) club = createdClub.toObject ? createdClub.toObject() : createdClub;
            const after = clubImportUndoFields(club);
            undoClubs.push({ id: club.id, before: null, after, afterFingerprint: clubImportUndoService.fingerprint(after) });
            nextId += 1;
          }
          byName.set(normalizeName(row.name), club);
          importedClubs.push(club);
          preparedRows.push({ row, club });
        }
        // Remove obsolete assignments for every imported club before adding any new
        // assignments. This lets an officer move between clubs within one workbook
        // without the spreadsheet row order causing a false role conflict.
        for (const { row, club } of preparedRows) {
          for (const [role, email] of [
            ['president', row.presidentEmail],
            ['vice_president', row.vicePresidentEmail]
          ]) {
            if (!email) continue;
            // The second vice president keeps the vice president role too.
            const keep = role === 'vice_president' ? [email, row.secondVicePresidentEmail].filter(Boolean) : [email];
            const currentRoleAccounts = await ClubAccount.find({
              $or: [{ roleAssignments: { $elemMatch: { role, clubId: club.id } } }, { role, clubId: club.id }]
            })
              .session(session)
              .lean();
            for (const account of currentRoleAccounts) {
              if (keep.includes(account.email)) continue;
              // Developer accounts (Software Development) keep every club role they hold; an import never removes them.
              if (staffRoleAssignments(account).some(item => item.role === 'software_development')) continue;
              await captureAccount(account.email, session);
              const result = await removeClubRoleAssignment({ ClubAccount, session, email: account.email, clubId: club.id, role });
              if (result.removed) changedAccounts.set(account.email, result.account);
            }
          }
        }
        for (const { row, club } of preparedRows) {
          await refuseGraduates(Graduate, [row.presidentEmail, row.vicePresidentEmail, row.secondVicePresidentEmail], session);
          if (row.presidentEmail) {
            await captureAccount(row.presidentEmail, session);
            savedAccounts.push(
              await assignNewClubRole({ ClubAccount, session, email: row.presidentEmail, clubId: club.id, role: 'president' })
            );
          }
          if (row.supervisorEmail) {
            await captureAccount(row.supervisorEmail, session);
            savedAccounts.push(
              await assignNewClubRole({ ClubAccount, session, email: row.supervisorEmail, clubId: club.id, role: 'supervisor' })
            );
          }
          if (row.vicePresidentEmail) {
            await captureAccount(row.vicePresidentEmail, session);
            savedAccounts.push(
              await assignNewClubRole({ ClubAccount, session, email: row.vicePresidentEmail, clubId: club.id, role: 'vice_president' })
            );
          }
          if (row.secondVicePresidentEmail) {
            await captureAccount(row.secondVicePresidentEmail, session);
            savedAccounts.push(
              await assignNewClubRole({
                ClubAccount,
                session,
                email: row.secondVicePresidentEmail,
                clubId: club.id,
                role: 'vice_president'
              })
            );
          }
        }
        const undoAccounts = [],
          people = [];
        for (const [email, before] of accountBefore) {
          const after = await ClubAccount.findOne({ email }).session(session).lean();
          undoAccounts.push({ email, before, afterFingerprint: after ? clubImportUndoService.fingerprint(after) : null });
          people.push({ email, before, after });
        }
        // The president and vice presidents in the sheet are members of the club with that badge, before the undo point is saved.
        for (const entry of undoClubs) {
          if (!(await syncClubBadges({ Club, Application, StudentAccount, session, clubId: entry.id, people }))) continue;
          const saved = await Club.findOne({ id: entry.id }).session(session).lean();
          const listed = new Set((currentClubs.find(club => club.id === entry.id)?.memberRoster || []).map(member => member.email));
          entry.joined = saved.memberRoster.map(member => member.email).filter(email => !listed.has(email));
          entry.after = clubImportUndoFields(saved);
          entry.afterFingerprint = clubImportUndoService.fingerprint(entry.after);
          importedClubs[importedClubs.findIndex(club => club.id === entry.id)] = saved;
        }
        // The audit log is append-only (SQL Server denies UPDATE on it), so every batch adds its own undo record;
        // readClubImportUndo() merges all records of one import when undoing.
        const batchSnapshot = { version: 1, clubs: undoClubs, accounts: undoAccounts, source: importSource };
        const [undoRecord] = await AuditLog.create(
          [
            {
              id: clubImportUndoAuditId(),
              actorEmail: adminEmail(),
              actorRole: 'admin',
              action: clubImportUndoAction,
              targetType: 'club_import',
              targetId: importId,
              targetName: `Import of ${undoClubs.length} clubs`,
              details: clubImportUndoService.seal(batchSnapshot, getSessionSecret()),
              timestamp: new Date()
            }
          ],
          { session }
        );
        if (!undoRecord) throw Object.assign(new Error('Could not save an undo point for this import.'), { status: 503 });
        commitAttempted = true;
        await session.commitTransaction();
        committed = true;
      } catch (error) {
        await session.abortTransaction().catch(() => {});
        throw error;
      } finally {
        await session.endSession();
      }

      const clubs = getClubs(),
        clubAccounts = getClubAccounts();
      for (const club of importedClubs) {
        const index = clubs.findIndex(item => Number(item.id) === Number(club.id));
        if (index < 0) clubs.push(club);
        else clubs[index] = club;
      }
      for (const [email, account] of changedAccounts) {
        const index = clubAccounts.findIndex(item => item.email === email);
        if (!account) {
          if (index >= 0) clubAccounts.splice(index, 1);
        } else if (index < 0) clubAccounts.push(account);
        else clubAccounts[index] = account;
      }
      for (const account of savedAccounts) {
        const index = clubAccounts.findIndex(item => item.email === account.email);
        if (index < 0) clubAccounts.push(account);
        else clubAccounts[index] = account;
      }
      const priorUndo = (await AuditLog.find({ action: clubImportUndoAction }).sort({ timestamp: -1 }).limit(2).lean()).find(
        entry => entry.targetId !== importId
      );
      if (priorUndo) {
        try {
          const priorSnapshot = clubImportUndoService.open(priorUndo.details, getSessionSecret());
          const supersededImageIds = new Set(priorSnapshot.clubs.map(entry => entry.before?.imagePublicId).filter(Boolean));
          // A club the earlier import did not give a new logo, or whose import was undone, still uses the "before" one.
          const currentImageIds = new Set((await Club.find({}).select('imagePublicId').lean()).map(club => club.imagePublicId));
          if (cloudinaryConfigured)
            await Promise.all(
              [...supersededImageIds]
                .filter(id => !currentImageIds.has(id))
                .map(id => cloudinary.uploader.destroy(id, { resource_type: 'image' }).catch(() => null))
            );
        } catch (error) {
          console.error('Superseded club images could not be removed:', error.name);
        }
      }
      try {
        writePrivateClubAccountsFile();
      } catch (error) {
        console.error('Club credential cache update failed:', error.name);
      }
      return res.json({
        imported: importedClubs.length,
        created: importedClubs.filter(club => !currentClubs.some(old => old.id === club.id)).length,
        updated: importedClubs.filter(club => currentClubs.some(old => old.id === club.id)).length,
        rowResults: importedClubs.map((club, index) => ({
          rowNumber:
            Number.isSafeInteger(records[index]?.rowNumber) && records[index].rowNumber >= 2 && records[index].rowNumber <= 1048576
              ? records[index].rowNumber
              : index + 2,
          name: club.name,
          clubId: club.id,
          status: currentClubs.some(old => old.id === club.id) ? 'updated' : 'inserted',
          reason: currentClubs.some(old => old.id === club.id)
            ? 'Updated the existing club matched by name; no duplicate was inserted.'
            : 'Inserted a new club.'
        })),
        rolesAssigned: savedAccounts.length,
        undoAvailable: true,
        importId,
        message: `Imported ${importedClubs.length} clubs and verified ${savedAccounts.length} dashboard role assignments.`
      });
    } catch (error) {
      // A lost commit acknowledgement is ambiguous. Keep images in that case so
      // a committed club can never be left pointing at a deleted asset.
      if (!committed && !commitAttempted)
        await Promise.all(
          uploadedIds.map(id => {
            if (cloudinaryConfigured && isTemporaryClubImageId(id)) {
              return cloudinary.uploader.destroy(id, { resource_type: 'image' }).catch(() => {});
            }
            return Promise.resolve();
          })
        );
      console.error(
        'Club spreadsheet import failed:',
        error.name,
        error.code || error.originalError?.code || '',
        error.message || error.originalError?.message || ''
      );
      return res.status(error.status || 503).json({
        message: error.status ? error.message : 'The import could not be confirmed. Reload and check the clubs before retrying.',
        commitUncertain: commitAttempted || committed
      });
    }
  });
}

module.exports = { registerClubImport };
