// Isolated verification server using the selected SQL profile.
let reason = 'pending';
const originalError = console.error;
console.error = (...args) => {
  if (String(args[0]).startsWith('SQL Server unavailable')) reason = String(args[1] || 'database failure');
  originalError(...args);
};
const app = require('../server');
let server;
async function stop() {
  if (server) await new Promise(resolve => server.close(resolve));
  await require('../database')
    .disconnect()
    .catch(() => {});
  process.exit(0);
}
process.on('message', message => {
  if (message?.type === 'stop') void stop();
});
process.on('disconnect', () => void stop());
(async () => {
  if (!(await app.ensureReady())) throw new Error('Staging database did not become ready.');
  server = app.listen(0, '127.0.0.1', () => process.send?.({ type: 'ready', port: server.address().port }));
})().catch(() => {
  process.send?.({ type: 'failed', reason });
  process.exit(1);
});
