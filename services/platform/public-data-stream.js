// SQL/Azure publish a committed revision row; visitors are notified without
// repeatedly reading public lists.
function registerPublicDataStream(app, { ready, duration = 25000 }) {
  app.get('/api/site/public-data-stream', async (req, res) => {
    if (!ready()) {
      return res.status(503).json({ message: 'Live public updates are unavailable.' });
    }
    return require('./sql-public-data-stream').serveSqlPublicDataStream(req, res, { duration });
  });
}

module.exports = { registerPublicDataStream };
