// The numbers in the club's menu: only what is missing, never how many there are.
export const countMissingHeads = committees =>
  window.dashboardUnread?.update(
    'committeeHeads',
    committees.filter(item => !item.heads.length).map(item => item.committee)
  );
export const countWaitingMembers = members =>
  window.dashboardUnread?.update(
    'clubMembers',
    members.filter(member => member.unassignedFrom).map(member => member.email || member.id)
  );
