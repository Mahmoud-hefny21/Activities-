import { useLayoutEffect } from 'react';
import { showApplicantPhoto } from './applicant-photo.jsx';

import { cancelStudentProfileSave, clearApplicantPhotoPreview, saveStudentProfileFromForm, submission } from './application-editor.jsx';

export { submission };

export async function submitApplication(event) {
  event.preventDefault();
  const submitButton = applicationForm.querySelector('[type="submit"]');
  if (submission.pending || submitButton?.disabled || state.applicationQuestionsReady === false) return;
  const formVersion = submission.version;
  const editing = state.editingMyForm;
  const clubName = state.selectedClub.name;
  let closingAfterSuccess = false;

  const formData = new FormData(applicationForm);
  const applicantPhoto = applicantPhotoInput.files[0];
  if (!applicantPhoto && !state.editingMyForm && !state.defaultApplicantPhoto) {
    applicationFeedback.textContent = 'Upload your photo before submitting.';
    applicationFeedback.classList.add('is-error');
    return;
  }
  if (
    applicantPhoto &&
    (!['image/png', 'image/jpeg', 'image/webp'].includes(applicantPhoto.type) || applicantPhoto.size > 10 * 1024 * 1024)
  ) {
    applicationFeedback.textContent = 'Choose a PNG, JPG, or WebP photo up to 10 MB.';
    applicationFeedback.classList.add('is-error');
    return;
  }

  submission.pending = true;
  const submitButtonText = submitButton?.textContent || '';
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = state.editingMyForm ? 'Saving…' : 'Submitting…';
  }

  const payload = {
    clubId: state.selectedClub?.id || 1,
    committee: formData.get('committee'),
    firstName: formData.get('firstName'),
    lastName: formData.get('lastName'),
    studentName: `${formData.get('firstName')} ${formData.get('lastName')}`,
    universityId: formData.get('universityId'),
    major: formData.get('major'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    // Only the club's own interview times (checked again by the server for seats and date).
    ...(document.getElementById('applicationSlotGroup')?.hidden ? {} : { interviewSlotId: formData.get('interviewSlotId') || '' }),
    motivation: formData.get('motivation') || 'Interested in joining this committee.',
    notes: formData.get('notes') || '',
    answers: (state.activeApplicationFields || state.selectedClub?.applicationFields || []).map(field => ({
      key: field.key,
      value: formData.get(`club-answer-${field.key}`) || ''
    })),
    rating: 4
  };

  try {
    if (!state.editingMyForm && state.studentProfile) {
      cancelStudentProfileSave();
      await saveStudentProfileFromForm();
    }
    if (applicantPhoto) {
      const uploadedPhoto = await window.uploadImageToCloudinary(applicantPhoto, 'applicant');
      payload.photo = uploadedPhoto.url;
      payload.photoPublicId = uploadedPhoto.publicId;
      payload.photoUploadSignature = uploadedPhoto.signature;
      payload.photoVersion = uploadedPhoto.version;
    } else if (!state.editingMyForm && state.defaultApplicantPhoto) {
      payload.photo = state.defaultApplicantPhoto.url;
      payload.photoPublicId = state.defaultApplicantPhoto.publicId;
    }
    if (!state.editingMyForm && !payload.photo) throw new Error('Upload your photo before submitting.');
    const response = await fetch(editing ? `/api/my-forms/${encodeURIComponent(editing.id)}` : '/api/applications', {
      method: editing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(editing?.token ? { Authorization: `Bearer ${editing.token}` } : {}) },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || (editing ? 'Could not save your changes.' : 'Could not submit the application.'));

    if (
      !editing &&
      (response.status !== 201 ||
        !result.application?.id ||
        Number(result.application.clubId) !== Number(payload.clubId) ||
        typeof result.managementToken !== 'string' ||
        !result.managementToken.trim())
    ) {
      throw new Error(
        'The server accepted the form but could not link it to My Forms. Check with the club before submitting again to avoid a duplicate application.'
      );
    }

    if (editing && String(result?.id ?? '') !== String(editing.id)) {
      throw new Error('The server did not confirm these application changes.');
    }
    if (!editing) rememberMyForm(result.application.id, result.managementToken);
    if (formVersion !== submission.version || !views.application.classList.contains('active')) return;
    if (editing) {
      editing.application = result;
      state.myForms = state.myForms.map(item => (item.id === editing.id ? { ...item, application: result } : item));
      applicationFeedback.textContent = 'Your changes were saved.';
      if (applicantPhoto) {
        clearApplicantPhotoPreview();
        showApplicantPhoto(result.photo);
        applicationForm.querySelector('.applicant-photo-field small').textContent = 'Current photo kept';
      }
      await loadMyForms();
    } else {
      applicationForm.reset();
      clearApplicantPhotoPreview();
      applicationFeedback.textContent = `Your application to ${clubName} was submitted.`;
      closingAfterSuccess = true;
      submission.autoCloseTimer = setTimeout(() => {
        if (formVersion === submission.version && views.application.classList.contains('active')) {
          document.getElementById('applicationBackHomeBtn').click();
        }
      }, 1200);
    }
    applicationFeedback.classList.remove('is-error');
  } catch (error) {
    if (formVersion === submission.version) {
      applicationFeedback.textContent = error.message;
      applicationFeedback.classList.add('is-error');
    }
  } finally {
    submission.pending = false;
    if (submitButton) {
      submitButton.disabled = closingAfterSuccess && formVersion === submission.version;
      if (formVersion === submission.version) submitButton.textContent = submitButtonText;
    }
  }
}

export function ApplicationSubmission() {
  useLayoutEffect(() => {
    const form = document.getElementById('applicationForm');
    const close = document.getElementById('applicationBackHomeBtn');
    const stopAutoClose = () => clearTimeout(submission.autoCloseTimer);
    form?.addEventListener('submit', submitApplication);
    close?.addEventListener('click', stopAutoClose);
    return () => {
      form?.removeEventListener('submit', submitApplication);
      close?.removeEventListener('click', stopAutoClose);
      stopAutoClose();
    };
  }, []);
  return null;
}
