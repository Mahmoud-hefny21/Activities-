// The club's year plan: the public calendar, the Excel file and its review.
const { Club, ContentRequest } = require('../../database/app-models');
const { parseYearPlanWorkbook, buildYearPlanTemplate, YearPlanError } = require('./club-year-plan');
const { requireClubAuth } = require('../accounts/club-session');
const { requireClubPermission } = require('./club-access');
const { createWithNextContentId, appendWorkflowEvent } = require('../content/published-items');
const { requireLiveDatabase } = require('../platform/live-database');
const { notifyContentRequest } = require('../platform/notifications');
const { site } = require('../platform/site-state');
const { dynamicWorkflowEngine } = require('../workflow/site-workflow');

async function readClubYearPlan(clubId) {
  const club = await Club.findOne({ id: clubId, archivedAt: null }).select('id yearPlan yearPlanUpdatedAt').lean();
  if (!club) return null;
  return { entries: Array.isArray(club.yearPlan) ? club.yearPlan : [], updatedAt: club.yearPlanUpdatedAt || null };
}

const YEAR_PLAN_IN_REVIEW = ['pending_supervisor', 'pending_pr', 'pending_english', 'pending_dean'];

function yearPlanReviewSummary(entries) {
  // Reviewers read the activities as plain lines in the request description.
  return entries
    .map(entry => `${entry.date}: ${entry.title} — ${entry.description}`)
    .join('\n')
    .slice(0, 20000);
}

async function latestYearPlanRequest(clubId) {
  const record = await ContentRequest.findOne({ clubId, type: 'year_plan', status: { $ne: 'deleted' } })
    .sort({ id: -1 })
    .select('id status clubNotice createdAt yearPlanEntries')
    .lean();
  if (!record) return null;
  return {
    id: record.id,
    status: record.status,
    notice: record.clubNotice || '',
    submittedAt: record.createdAt,
    count: Array.isArray(record.yearPlanEntries) ? record.yearPlanEntries.length : 0
  };
}

function registerYearPlans(app) {
  app.get('/api/clubs/:id/year-plan', async (req, res) => {
    const clubId = Number(req.params.id);
    if (!Number.isSafeInteger(clubId)) return res.status(400).json({ message: 'Invalid club.' });
    if (!requireLiveDatabase(res)) return;
    try {
      const plan = await readClubYearPlan(clubId);
      if (!plan) return res.status(404).json({ message: 'Club not found.' });
      res.setHeader('Cache-Control', 'no-store');
      res.json(plan);
    } catch (error) {
      console.error('Year plan lookup failed:', error.name);
      res.status(503).json({ message: 'Could not load the club calendar right now.' });
    }
  });

  app.get('/api/club/year-plan', requireClubAuth, requireClubPermission('events'), async (req, res) => {
    if (!requireLiveDatabase(res)) return;
    try {
      const [plan, request] = await Promise.all([readClubYearPlan(req.clubAccount.clubId), latestYearPlanRequest(req.clubAccount.clubId)]);
      if (!plan) return res.status(404).json({ message: 'Club not found.' });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ...plan, request });
    } catch (error) {
      console.error('Year plan lookup failed:', error.name);
      res.status(503).json({ message: 'Could not load the year plan right now.' });
    }
  });

  app.get('/api/club/year-plan/template', requireClubAuth, requireClubPermission('events'), async (req, res) => {
    try {
      const buffer = await buildYearPlanTemplate();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="club-year-plan-template.xlsx"');
      res.send(Buffer.from(buffer));
    } catch (error) {
      console.error('Year plan template failed:', error.name);
      res.status(500).json({ message: 'Could not create the template right now.' });
    }
  });

  app.put('/api/club/year-plan', requireClubAuth, requireClubPermission('events'), async (req, res) => {
    const fileData = String(req.body?.file || '').replace(/^data:[^,]*,/, '');
    let parsed;
    try {
      parsed = await parseYearPlanWorkbook(Buffer.from(fileData, 'base64'));
    } catch (error) {
      if (error instanceof YearPlanError) return res.status(400).json({ message: error.message });
      console.error('Year plan parse failed:', error.name);
      return res.status(400).json({ message: 'This Excel file could not be read.' });
    }
    if (!requireLiveDatabase(res)) return;
    try {
      const clubId = req.clubAccount.clubId;
      const inReview = await ContentRequest.findOne({ clubId, type: 'year_plan', status: { $in: YEAR_PLAN_IN_REVIEW } })
        .select('id')
        .lean();
      if (inReview) return res.status(409).json({ message: 'A year plan is already waiting for approval.' });
      const club = site.clubs.find(item => item.id === clubId);
      const first = parsed.entries[0].date,
        finish = parsed.entries[parsed.entries.length - 1];
      const values = {
        clubId,
        clubName: club?.name || '',
        type: 'year_plan',
        title: `${club?.name || 'Club'} year plan (${parsed.entries.length} activities)`,
        description: yearPlanReviewSummary(parsed.entries),
        date: first,
        location: '',
        yearPlanEntries: parsed.entries,
        status: 'pending_supervisor',
        clubNotice: `Club submitted a year plan (${first} to ${finish.date}) for Faculty Advisor review.`
      };
      // Same review chain as other club content: supervisor, PR, English, then the Dean publishes.
      const managed = typeof dynamicWorkflowEngine !== 'undefined';
      const record = await createWithNextContentId(id =>
        managed
          ? dynamicWorkflowEngine.createNew('content', { id, ...values }, { email: req.clubAccount.email, role: req.clubAccount.role })
          : ContentRequest.create({ id, ...values })
      );
      if (!managed) {
        appendWorkflowEvent(record, 'club', 'submitted', 'draft', 'pending_supervisor', '', req.clubAccount);
        await record.save();
        await notifyContentRequest(record);
      }
      res.status(201).json({ request: await latestYearPlanRequest(clubId), skipped: parsed.skipped });
    } catch (error) {
      console.error('Year plan submit failed:', error.name);
      res.status(error.status || 503).json({ message: error.status ? error.message : 'Could not submit the year plan right now.' });
    }
  });

  app.delete('/api/club/year-plan', requireClubAuth, requireClubPermission('events'), async (req, res) => {
    if (!requireLiveDatabase(res)) return;
    try {
      const saved = await Club.findOneAndUpdate(
        { id: req.clubAccount.clubId },
        { $set: { yearPlan: [], yearPlanUpdatedAt: new Date() } },
        { new: true }
      )
        .select('id')
        .lean();
      if (!saved) return res.status(404).json({ message: 'Club not found.' });
      res.json({ entries: [] });
    } catch (error) {
      console.error('Year plan clear failed:', error.name);
      res.status(503).json({ message: 'Could not clear the year plan right now.' });
    }
  });
}

module.exports = { registerYearPlans };
