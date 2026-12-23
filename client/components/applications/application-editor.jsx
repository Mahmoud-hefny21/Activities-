import { studentSessionState, studentSignInUrl } from '../../lib/student-session.js';
import { useLayoutEffect } from 'react';
import { showApplicantPhoto } from './applicant-photo.jsx';
import { loadApplicationSlots } from './application-slots.jsx';

export const submission = { pending: false, version: 0, autoCloseTimer: null };

export async function openApplicationForm(clubId, allowClosedClub = false) {
  const club = state.clubs.find((item) => item.id === clubId);
  if (!club || (!allowClosedClub && club.status !== 'open')) return;
  // Applying needs a student account; send guests to sign in, then straight back to this form.
  const session = await studentSessionState();
  if (session !== 'student') {
    window.location.assign(studentSignInUrl(`/?apply=${club.id}`, session === 'staff'));
    return;
  }
  // Members and people with a role in this club cannot apply to it again (the server refuses it too).
  if (!allowClosedClub) {
    const membership = await loadClubMembership(clubId);
    if (membership?.member) {
      window.showSavedToast?.({ title: membership.message, variant: 'error' });
      return;
    }
  }
  submission.version++;
  clearTimeout(submission.autoCloseTimer);

  const activeView = Object.keys(views).find((name) => views[name]?.classList.contains('active'));
  if (activeView && activeView !== 'application') state.applicationReturnView = activeView;

  state.selectedClub = club;
  state.editingMyForm = null;
  state.defaultApplicantPhoto = null;
  applicationForm.reset();
  applicationForm.elements.namedItem('major')?.querySelector('option[data-legacy-faculty]')?.remove();
  clearApplicantPhotoPreview();
  applicantPhotoInput.required = true;
  applicationForm.querySelector('.applicant-photo-field small').textContent = 'PNG, JPG, or WebP. Maximum size: 10 MB.';
  applicationForm.querySelector('[type="submit"]').textContent = 'Submit Application';
  applicationForm.querySelector('[type="submit"]').disabled = submission.pending;
  applicationFeedback.textContent = '';
  applicationFeedback.classList.remove('is-error');
  applicationTitle.textContent = `Join ${club.name}`;
  applicationClubLogo.src = club.image;
  applicationClubLogo.alt = `${club.name} logo`;
  applicationClubLogo.classList.toggle('application-club-logo-contain', club.imageFit === 'contain');
  applicationFormIntro.textContent = club.applicationIntro || `Complete your details and answer ${club.name}'s questions.`;
  state.applicationQuestionsReady = false;
  renderApplicationFields({ applicationFields: [] });
  showView('application');
  const [profile, , accountPhoto] = await Promise.all([
    loadStudentProfile(), loadApplicationCommittees(clubId).then(() => loadPublicApplicationQuestions(clubId)), loadApplicationSlots(clubId),
    window.loadAccountPhoto?.().catch(() => null)
  ]);
  if (state.selectedClub?.id !== clubId || state.editingMyForm) return;
  if (accountPhoto?.url && !applicantPhotoInput.files[0]) {
    state.defaultApplicantPhoto = accountPhoto;
    applicantPhotoInput.required = false;
    showApplicantPhoto(accountPhoto.url);
    applicationForm.querySelector('.applicant-photo-field small').textContent = 'Your account photo is selected. Choose a file to use a different photo.';
  }
  state.studentProfile = profile;
  if (profile) {
    const emailLocalPart = String(profile.email || '').split('@')[0];
    const miuEmailMatch = /@miuegypt\.edu\.eg$/i.test(String(profile.email || ''))
      ? emailLocalPart.match(/^([a-z]+)(\d{5,})$/i)
      : null;
    const nameParts = String(profile.name || '').trim().split(/\s+/).filter(Boolean);
    const defaults = {
      firstName: nameParts.shift() || miuEmailMatch?.[1] || '', lastName: nameParts.join(' '),
      universityId: window.MiuStudentFields ? window.MiuStudentFields.displayMiuId(profile.universityId, profile.email) : profile.universityId || '',
      major: window.MiuStudentFields?.facultyName(profile.major) || profile.major, email: profile.email, phone: profile.phone
    };
    for (const [field, value] of Object.entries(defaults)) {
      const input = applicationForm.elements.namedItem(field);
      if (input && !input.value) input.value = value || '';
    }
  }
  const emailInput = applicationForm.elements.namedItem('email');
  emailInput.readOnly = Boolean(profile?.email);
  if (profile?.email) emailInput.value = profile.email;
}

async function loadClubMembership(clubId) {
  try {
    const response = await fetch(`/api/student/club-membership/${encodeURIComponent(clubId)}`, { cache: 'no-store' });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function loadStudentProfile() {
  try {
    const response = await fetch('/api/student-auth/profile', { cache: 'no-store' });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

let studentProfileSaveTimer = null;
export function cancelStudentProfileSave() { clearTimeout(studentProfileSaveTimer); }
let studentProfileSaveQueue = Promise.resolve();
function getStudentProfileFormData() {
  const value = (name) => String(applicationForm.elements.namedItem(name)?.value || '').trim();
  return {
    name: `${value('firstName')} ${value('lastName')}`.trim(),
    universityId: value('universityId'), major: value('major'), phone: value('phone')
  };
}

export async function saveStudentProfileFromForm() {
  if (!state.studentProfile) return;
  const profile = getStudentProfileFormData();
  const fields = window.MiuStudentFields;
  if (fields) {
    // Wait for a complete MIU ID before saving the profile.
    const universityId = fields.normalizeMiuId(profile.universityId);
    if (universityId === null) return state.studentProfile;
    profile.universityId = universityId;
  }
  return saveStudentProfile(profile);
}

export function saveStudentProfile(profile) {
  const save = studentProfileSaveQueue.then(async () => {
    const response = await fetch('/api/student-auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(profile)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'Your profile was not saved. Please try again.');
    state.studentProfile = result;
    return result;
  });
  studentProfileSaveQueue = save.catch(() => {});
  return save;
}

export function clearApplicantPhotoPreview() {
  showApplicantPhoto(!state.editingMyForm ? state.defaultApplicantPhoto?.url : undefined);
}

let publicQuestionRequest = 0;
export async function loadPublicApplicationQuestions(clubId) {
  const request = ++publicQuestionRequest, version = submission.version;
  const values = new Map([...applicationCustomFields.querySelectorAll('input, textarea, select')].map(input => [input.name, input.value]));
  const button = applicationForm.querySelector('[type="submit"]');
  button.disabled = true;
  state.applicationQuestionsReady = false;
  applicationFeedback.textContent = 'Loading application questions...';
  try {
    const response = await fetch('/api/clubs/' + clubId + '/application-form', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Could not load application questions.');
    if (request !== publicQuestionRequest || version !== submission.version || state.selectedClub?.id !== clubId) return;
    Object.assign(state.selectedClub, result);
    applicationFormIntro.textContent = result.applicationIntro || 'Complete your details and answer the questions below.';
    renderApplicationFields(state.selectedClub);
    for (const [name, value] of values) {
      const input = applicationForm.elements.namedItem(name);
      if (input) input.value = value;
    }
    state.applicationQuestionsReady = true;
    button.disabled = submission.pending || applicationCommitteeInput.disabled || ![...applicationCommitteeInput.options].some(option => option.value && !option.disabled);
    applicationFeedback.textContent = '';
    applicationFeedback.classList.remove('is-error');
  } catch (error) {
    if (request !== publicQuestionRequest || version !== submission.version) return;
    applicationFeedback.textContent = error.message + ' ';
    applicationFeedback.classList.add('is-error');
    const retry = document.createElement('button');
    retry.type = 'button'; retry.className = 'secondary-btn'; retry.textContent = 'Retry loading questions';
    retry.addEventListener('click', () => loadPublicApplicationQuestions(clubId));
    applicationFeedback.append(retry);
  }
}
export function renderApplicationFields(club) {
  const fields = (club.applicationFields || []).filter(field => !field.committee || field.committee.toLowerCase() === String(applicationCommitteeInput.value || '').toLowerCase());
  state.activeApplicationFields = fields;
  applicationCustomFields.classList.toggle('hidden', fields.length === 0);
  window.mountApplicationFields(applicationCustomFields, fields);
}

export async function startEditingMyForm(item) {
  const app = item.application;
  await openApplicationForm(app.clubId, true);
  // The form can also be restored after a reload; in either case its X returns
  // to the student's forms dashboard, where editing started.
  state.applicationReturnView = 'myForms';
  state.editingMyForm = item;
  persistCurrentViewState();
  const currentCommitteeOption = [...applicationCommitteeInput.options]
    .find((option) => option.value === app.committee);
  if (currentCommitteeOption) {
    currentCommitteeOption.disabled = false;
    applicationCommitteeInput.disabled = false;
    applicationForm.querySelector('[type="submit"]').disabled = state.applicationQuestionsReady === false;
  }
  const nameParts = String(app.studentName || '').trim().split(/\s+/);
  applicationForm.elements.namedItem('firstName').value = nameParts.shift() || '';
  applicationForm.elements.namedItem('lastName').value = nameParts.join(' ');
  const savedFaculty = window.MiuStudentFields?.facultyName(app.major) || app.major;
  const select = applicationForm.elements.namedItem('major');
  if (select && savedFaculty && !Array.from(select.options).some(option => option.value === savedFaculty)) {
    const legacy = new Option(savedFaculty, savedFaculty);
    legacy.dataset.legacyFaculty = '';
    select.add(legacy);
  }
  for (const [field, value] of Object.entries({
    universityId: window.MiuStudentFields?.displayMiuId(app.universityId, app.email) ?? app.universityId, major: savedFaculty,
    email: (item.studentOwned && state.studentProfile?.email) || app.email, phone: app.phone,
    committee: app.committee, motivation: app.motivation, notes: app.notes
  })) {
    const input = applicationForm.elements.namedItem(field);
    if (input) input.value = value || '';
  }
  applicationForm.elements.namedItem('email').readOnly = item.studentOwned === true && Boolean(state.studentProfile?.email);
  void loadApplicationSlots(state.selectedClub?.id, app.interviewSlotId || '', app.slot || '');
  renderApplicationFields(state.selectedClub);
  const answers = new Map((Array.isArray(app.answers) ? app.answers : []).map((answer) => [answer.key, answer.value]));
  for (const field of state.selectedClub?.applicationFields || []) {
    const input = applicationForm.elements.namedItem(`club-answer-${field.key}`);
    if (input) input.value = answers.get(field.key) || '';
  }
  applicantPhotoInput.required = false;
  if (app.photo) {
    showApplicantPhoto(app.photo);
  }
  applicationForm.querySelector('.applicant-photo-field small').textContent = 'Current photo is kept. Upload a new photo only if you want to replace it.';
  applicationForm.querySelector('[type="submit"]').textContent = 'Save changes';
}

export function ApplicationEditor() {
  useLayoutEffect(() => {
    const cleanup = [];
    const form = document.getElementById('applicationForm');
    const committee = document.getElementById('applicationCommitteeInput');
    if (!form || !committee) return;
    const onCommitteeChange = () => {
      if (state.selectedClub) loadPublicApplicationQuestions(state.selectedClub.id);
    };
    committee.addEventListener('change', onCommitteeChange);
    for (const fieldName of ['firstName', 'lastName', 'universityId', 'major', 'phone']) {
      const input = form.elements.namedItem(fieldName);
      const onInput = () => {
        if (!state.studentProfile || state.editingMyForm) return;
        clearTimeout(studentProfileSaveTimer);
        studentProfileSaveTimer = setTimeout(() => {
          saveStudentProfileFromForm().catch((error) => {
            applicationFeedback.textContent = error.message;
            applicationFeedback.classList.add('is-error');
          });
        }, 700);
      };
      const onChange = () => {
        if (!state.studentProfile || state.editingMyForm) return;
        clearTimeout(studentProfileSaveTimer);
        saveStudentProfileFromForm().catch((error) => {
          applicationFeedback.textContent = error.message;
          applicationFeedback.classList.add('is-error');
        });
      };
      input?.addEventListener('input', onInput);
      input?.addEventListener('change', onChange);
      cleanup.push(() => input?.removeEventListener('input', onInput), () => input?.removeEventListener('change', onChange));
    }
    return () => {
      for (const remove of cleanup) remove();
      committee.removeEventListener('change', onCommitteeChange);
      cancelStudentProfileSave();
    };
  }, []);
  return null;
}
