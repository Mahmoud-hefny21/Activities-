// How often each club and event was opened: one record in the database (SiteSetting 'view-counts'), so every server
// counts together and nothing is lost when one restarts (on Vercel a file disappears with its server).
// `oldCounts` are the numbers of the JSON files used before; the first counted view takes them over.
const KEY = 'view-counts';
// "2:request:18" as a field name the database layer accepts: "_2_request_18".
const field = id => `_${String(id).replaceAll(':', '_')}`;
const fields = counts => Object.fromEntries(Object.entries(counts || {}).map(([id, views]) => [field(id), Number(views) || 0]));

function createViewCounts({ SiteSetting, oldCounts }) {
  const start = { clubs: fields(oldCounts.clubs), events: fields(oldCounts.events) };
  return {
    // The current totals, as a function: (kind, id) => views.
    async read() {
      const views = (await SiteSetting.findOne({ key: KEY }).lean())?.views || start;
      return (kind, id) => Number(views[kind]?.[field(id)]) || 0;
    },
    // Counts one view and returns the new total.
    async add(kind, id) {
      const saved = await SiteSetting.findOneAndUpdate({ key: KEY }, {
        $setOnInsert: { title: 'View counts', subtitle: 'Clubs and events', views: start },
        $inc: { [`views.${kind}.${field(id)}`]: 1 }
      }, { upsert: true, new: true }).lean();
      return saved.views[kind][field(id)];
    }
  };
}

module.exports = { createViewCounts };
