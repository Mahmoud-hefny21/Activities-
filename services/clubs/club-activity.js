// An event or booth is known by its request. Items older than requests are counted: -1 is the first event, -1000001 the first booth
// (apart, because older databases have a unique index without itemType).
function activityId(item, itemType, index) {
  const requestId = Number(item.requestId);
  return Number.isInteger(requestId) && requestId > 0 ? requestId : -((itemType === 'booth' ? 1_000_000 : 0) + index + 1);
}
function findActivity(club, itemType, eventRequestId) {
  const items = (itemType === 'event' ? club?.events : club?.booths) || [];
  if (eventRequestId > 0) return items.find((item) => Number(item.requestId) === eventRequestId);
  const legacy = items[-eventRequestId - (itemType === 'booth' ? 1_000_000 : 0) - 1];
  return legacy?.requestId ? null : legacy;
}

module.exports = { activityId, findActivity };
