// 'student', 'staff' (a staff account signed in with a password: it has no student identity) or 'none'.
export async function studentSessionState() {
  try {
    const response = await fetch('/api/student-auth/session', { cache: 'no-store', credentials: 'same-origin' });
    if (response.ok) return 'student';
    const body = response.status === 401 ? await response.json().catch(() => ({})) : {};
    return body.code === 'STUDENT_SESSION_REQUIRED' ? 'staff' : 'none';
  } catch {
    return 'none';
  }
}
// Staff accounts get &student=1: the sign-in page then explains that Google with the MIU email is
// needed, instead of signing the staff account in again and sending it straight back here (a loop).
export const studentSignInUrl = (target, staff) =>
  `/pages/applicant-login.html?redirect=${encodeURIComponent(target)}${staff ? '&student=1' : ''}`;
