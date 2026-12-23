// What the signed-in person may do in their club, from the session: everything for the president and vice president,
// and for a committee head the permissions they were given (services/clubs/head-permissions.js). The server checks again.
export const isClubOwner = club => ['president', 'vice_president'].includes(club?.role);
export const clubCan = (club, key) => isClubOwner(club) || Boolean(club?.permissions?.includes(key));
// A committee head who sees only their own committee's part of this.
export const ownCommitteeOnly = (club, key) => club?.role === 'head' && !clubCan(club, key);
