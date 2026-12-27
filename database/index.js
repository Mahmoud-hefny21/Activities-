const { Types, isValidObjectId } = require('./document');
const { loadEnvironment, provider } = require('./config');
loadEnvironment();
const name = provider();
const runtime = require('./runtime');
module.exports = {
  providerName: name,
  isSqlProvider: true,
  Types,
  isValidObjectId,
  bindModel: model => require('./models').bindModel(model),
  connection: runtime.connection,
  connect: () => runtime.connect(),
  disconnect: runtime.disconnect,
  startSession: async () => new runtime.Session()
};
