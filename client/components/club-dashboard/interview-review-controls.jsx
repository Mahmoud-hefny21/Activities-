import { mountInHost } from '../../lib/mount.jsx';
import { ownCommitteeOnly } from '../../lib/club-access.js';
import { detailOr } from './applicants.jsx';
import { InterviewAnswers, InterviewQuestions } from './interview-review.jsx';

export async function openReviewModal(appId) {
  const app = state.applications.find(item => item.id === appId);
  if (!app) return;

  state.selectedApplication = app;
  reviewModal.dataset.reviewMode = app.interviewed ? 'preview' : 'interview';
  reviewModal.querySelector('.modal-header .committee-label').textContent = app.interviewed ? 'Interview preview' : 'Applicant interview';
  if (state.pendingInterviewPhotoPreview) URL.revokeObjectURL(state.pendingInterviewPhotoPreview);
  state.pendingInterviewPhotoPreview = '';
  state.pendingInterviewPhoto = '';
  document.getElementById('modalPhoto').value = '';
  modalName.textContent = app.studentName;
  modalEmail.textContent = app.email;
  mountInHost(
    document.getElementById('modalApplicantDetails'),
    Object.entries({
      'MIU ID': window.MiuStudentFields?.displayMiuId(app.universityId, app.email) ?? app.universityId,
      Phone: app.phone,
      Faculty: app.major,
      Committee: app.committee,
      'Interview slot': app.slot || 'Not selected'
    }).map(([label, value]) => (
      <div key={label}>
        <span>{label}</span>
        <strong>{detailOr(value)}</strong>
      </div>
    ))
  );
  modalMotivation.value = app.motivation || '';
  modalNotes.value = app.notes || '';
  modalRating.value = String(app.rating || 4);
  document.getElementById('modalInterviewFeedback').textContent = '';
  photoName.textContent = app.photo ? 'Uploaded' : '';
  modalApplicantPhoto.classList.toggle('hidden', !app.photo);
  modalApplicantAvatar.classList.toggle('hidden', Boolean(app.photo));
  if (app.photo) modalApplicantPhoto.src = app.photo;
  const answers = Array.isArray(app.answers) ? app.answers.filter(answer => answer.value) : [];
  mountInHost(modalCustomAnswers, <InterviewAnswers answers={answers} />);
  modalCustomAnswers.classList.toggle('hidden', answers.length === 0);

  const reviewButton = document.getElementById('saveReviewBtn');
  reviewButton.disabled = true;
  state.reviewInterviewSections = [];
  mountInHost(document.getElementById('modalInterviewQuestions'), null);
  document.getElementById('modalInterviewFeedback').textContent = 'Loading interview questions…';
  reviewModal.classList.remove('hidden');
  try {
    const response = await fetch(
      '/api/club/interview-form' + (getInterviewScope(app) === '__president__' && state.clubAccount?.role === 'head' ? '?committee=' : ''),
      { cache: 'no-store' }
    );
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Could not load interview questions.');
    if (state.selectedApplication?.id !== appId) return;
    state.reviewInterviewSections = result.sections || [];
    renderInterviewReviewQuestions(app);
    document.getElementById('modalInterviewFeedback').textContent = '';
    reviewButton.disabled = false;
  } catch (error) {
    document.getElementById('modalInterviewFeedback').textContent = error.message + ' Close and reopen this interview to retry.';
    return;
  }

  reviewModal.querySelector('.modal-card').scrollTop = 0;
  reviewModal.classList.remove('hidden');
}

// The server picks the same questions (getInterviewFormScope): a head's own committee, or the club's for another one.
function getInterviewScope(app) {
  const club = state.clubAccount,
    name = value =>
      String(value || '')
        .trim()
        .toLowerCase();
  return ownCommitteeOnly(club, 'recruitment') || (club?.role === 'head' && name(app.committee) === name(club.committee))
    ? club.committee
    : '__president__';
}

function renderInterviewReviewQuestions(app) {
  const container = document.getElementById('modalInterviewQuestions');
  const evaluation = (app.interviewEvaluations || []).find(item => item.scope === getInterviewScope(app));
  mountInHost(container, <InterviewQuestions sections={state.reviewInterviewSections || []} evaluation={evaluation} />);
  container.classList.toggle('hidden', !container.childElementCount);
}

function collectInterviewReviewAnswers() {
  const answers = [];
  for (const section of state.reviewInterviewSections || []) {
    for (const question of section.questions) {
      const input = document.querySelector(`#modalInterviewQuestions [data-interview-answer="${CSS.escape(question.key)}"]`);
      const value = input?.value.trim() || '';
      if (question.required && !value) {
        document.getElementById('modalInterviewFeedback').textContent = `Answer “${question.label}” before saving.`;
        input?.focus();
        return null;
      }
      answers.push({ key: question.key, label: question.label, value });
    }
  }
  document.getElementById('modalInterviewFeedback').textContent = '';
  return answers;
}

async function saveInterviewReview(status) {
  if (!state.selectedApplication) return;
  const interviewAnswers = collectInterviewReviewAnswers();
  if (!interviewAnswers) return;
  const modalPhotoInput = document.getElementById('modalPhoto');
  if (modalPhotoInput.files[0] && !state.pendingInterviewPhoto) {
    try {
      const uploadedPhoto = await window.uploadImageToCloudinary(modalPhotoInput.files[0], 'applicant');
      state.pendingInterviewPhoto = uploadedPhoto;
    } catch (error) {
      document.getElementById('modalInterviewFeedback').textContent = error.message;
      return;
    }
  }
  const response = await fetch(`/api/applications/${state.selectedApplication.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(status ? { status } : {}),
      notes: modalNotes.value,
      rating: Number(modalRating.value),
      interviewAnswers,
      ...(state.pendingInterviewPhoto
        ? {
            photo: state.pendingInterviewPhoto.url,
            photoPublicId: state.pendingInterviewPhoto.publicId
          }
        : {})
    })
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    document.getElementById('modalInterviewFeedback').textContent = result.message || 'Could not save this interview.';
    return;
  }
  if (state.pendingInterviewPhoto) state.selectedApplication.photo = state.pendingInterviewPhoto.url;
  if (state.pendingInterviewPhotoPreview) URL.revokeObjectURL(state.pendingInterviewPhotoPreview);
  state.pendingInterviewPhotoPreview = '';
  state.pendingInterviewPhoto = '';
  reviewModal.classList.add('hidden');
  await loadApplications();
}

export function initializeInterviewReview() {
  document.getElementById('closeModalBtn')?.addEventListener('click', () => {
    reviewModal.classList.add('hidden');
  });

  document.getElementById('saveReviewBtn')?.addEventListener('click', async () => {
    await saveInterviewReview();
  });

  document.getElementById('acceptReviewBtn')?.addEventListener('click', async () => {
    await saveInterviewReview('accepted');
  });

  document.getElementById('rejectReviewBtn')?.addEventListener('click', async () => {
    await saveInterviewReview('rejected');
  });

  document.getElementById('modalPhoto')?.addEventListener('change', event => {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      input.value = '';
      document.getElementById('modalInterviewFeedback').textContent = 'Choose a PNG, JPG, or WebP photo up to 10 MB.';
      return;
    }
    if (state.pendingInterviewPhotoPreview) URL.revokeObjectURL(state.pendingInterviewPhotoPreview);
    state.pendingInterviewPhoto = '';
    state.pendingInterviewPhotoPreview = URL.createObjectURL(file);
    modalApplicantPhoto.src = state.pendingInterviewPhotoPreview;
    modalApplicantPhoto.classList.remove('hidden');
    modalApplicantAvatar.classList.add('hidden');
    photoName.textContent = ''; // the field shows the file's name itself
    document.getElementById('modalInterviewFeedback').textContent = 'New photo selected. Save the interview to upload and apply it.';
  });
}
