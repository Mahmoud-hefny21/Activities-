// Removes the "[UI Test]" sample event, post, booth and sponsor (and any story) from the Rawi club.
// While its sample event waits for a post-event report, Rawi cannot publish new events.
// Dry run (changes nothing):  node "changed database script/remove-ui-test-content.cjs"
// Save:                       node "changed database script/remove-ui-test-content.cjs" --apply --database <name>
// Uses the site's own .env database settings. Only items whose title starts with "[UI Test]" are touched.
// A linked request is kept as "deleted" with its history, like the admin's Delete button. Running it again does nothing.
const path = require('node:path');
process.chdir(path.resolve(__dirname, '..'));
require('dotenv').config({ quiet: true });
const apply = process.argv.includes('--apply'),
  named = process.argv[process.argv.indexOf('--database') + 1];
const LISTS = ['events', 'posts', 'booths', 'sponsors', 'stories'];
const isTest = item => /^\[UI Test\]/i.test(String(item?.title || item?.sponsorCompany || item?.boothName || '').trim());

(async () => {
  const database = process.env.SQLSERVER_DATABASE;
  if (apply && (!process.argv.includes('--database') || named !== database))
    throw new Error(`Add --database ${database} to confirm the database to change.`);
  const persistence = require('../database');
  await persistence.connect();
  const { Club, ContentRequest } = require('../database/app-models');
  let items = 0,
    requests = 0;
  const clubs = (await Club.find({}).select('id name').lean()).filter(club => /^rawi$/i.test(String(club.name || '').trim()));
  if (!clubs.length) console.log('No club named Rawi was found.');
  for (const { id, name } of clubs) {
    const club = await Club.findOne({ id });
    const requestIds = new Set();
    for (const list of LISTS) {
      const found = (club[list] || []).filter(isTest);
      for (const item of found) {
        items += 1;
        if (Number(item.requestId) > 0) requestIds.add(Number(item.requestId));
        console.log(
          `${name}: ${apply ? 'removed' : 'would remove'} ${list.slice(0, -1)} "${item.title || item.sponsorCompany || item.boothName}"`
        );
      }
      if (apply && found.length) club[list] = (club[list] || []).filter(item => !isTest(item));
    }
    if (apply) await club.save();
    // Test requests of this club (published, waiting or in review) leave the Event Studio and approval lists too.
    for (const record of await ContentRequest.find({ clubId: id, status: { $ne: 'deleted' } })) {
      if (!isTest(record) && !requestIds.has(Number(record.id))) continue;
      requests += 1;
      console.log(
        `${name}: ${apply ? 'marked deleted' : 'would mark deleted'} request #${record.id} "${record.title || record.sponsorCompany || record.boothName}" (${record.status})`
      );
      if (!apply) continue;
      const previous = record.status;
      record.status = 'deleted';
      record.deletedAt = new Date();
      record.publishedAt = undefined;
      record.clubNotice = 'Administrator deleted this sample content.';
      record.workflowHistory = [
        ...(record.workflowHistory || []),
        {
          role: 'admin',
          actorRole: 'admin',
          actorEmail: 'database script',
          action: 'deleted',
          fromStatus: previous || '',
          toStatus: 'deleted',
          comment: 'Removed [UI Test] sample content.',
          createdAt: new Date()
        }
      ];
      await record.save();
    }
  }
  console.log(`${database}: ${items} sample items, ${requests} sample requests${apply ? ' removed' : ' found (dry run, nothing changed)'}`);
  process.exit(0);
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
