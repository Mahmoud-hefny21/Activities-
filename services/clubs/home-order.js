// A club that opens its registration goes first on the home page. The administrator can move it afterwards.
// Never 0: the home page reads 0 as "no place saved".
async function topOfHomePage(Club) {
  const first = await Club.findOne({ archivedAt: null }).sort({ sortOrder: 1 }).select('sortOrder').lean();
  return Math.min(Number(first?.sortOrder) || 0, 0) - 1;
}

module.exports = { topOfHomePage };
