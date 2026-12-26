// "Time stayed" text for one attendance record, from the server's checkoutStatus:
// the time stayed once checked out, "Not checked out" once check-out time is over (2 h after the event end).
export function stayText(record) {
  if (record?.checkoutStatus === 'checked_out') return record.timeStayed || 'Checked out';
  if (record?.checkoutStatus === 'not_checked_out') return 'Not checked out';
  if (record?.checkoutStatus === 'open') return 'Check-out open';
  if (record?.checkoutStatus === 'added') return 'No check-in';
  return '';
}

// Someone added after the end never checked in: the time is when they were added.
export const arrival = record => record?.checkoutStatus === 'added' ? 'Added' : 'Checked in';

function checkoutTime(record) {
  return record?.checkedOutAt ? new Date(record.checkedOutAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}

// One line for cards: "Checked out 3:15 PM · stayed 1 h 5 min", "Not checked out" or "Check-out open".
export function checkoutLine(record) {
  if (record?.checkoutStatus === 'checked_out') return `Checked out ${checkoutTime(record)}${record.timeStayed ? ` · stayed ${record.timeStayed}` : ''}`;
  return stayText(record);
}
