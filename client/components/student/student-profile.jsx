// Home page, student dashboard "Profile" panel (React port of pages/student-profile.js).
// The panel stays server-rendered; this fills it in and runs its photo button and edit dialog.
// window.loadStudentProfileView() loads it; calls made before React mounts wait for it.
import { useEffect } from 'react';
import { whenReady } from '../../lib/when-ready.js';

let loader = null;
const waiting = [];
if (typeof window !== 'undefined') {
  window.loadStudentProfileView = () =>
    loader
      ? loader()
      : new Promise(resolve => {
          waiting.push(resolve);
        });
}

export function StudentProfile() {
  useEffect(() => {
    const byId = id => document.getElementById(id);
    const details = byId('studentProfileDetails');
    if (!details) return undefined;
    const status = byId('studentProfileStatus'),
      signIn = byId('studentProfileSignIn'),
      photo = byId('studentProfilePhoto');
    const initial = byId('studentProfileInitial'),
      photoStatus = byId('studentProfilePhotoStatus'),
      editor = byId('studentProfileEditor');
    const form = byId('studentProfileForm'),
      editStatus = byId('studentProfileEditStatus'),
      saveButton = form.querySelector('[type="submit"]');
    let profile,
      loading,
      photoRevision = 0,
      photoStatusObserver;

    function renderProfile(account) {
      profile = account;
      byId('studentProfileName').textContent = profile.name || 'Student';
      byId('studentProfileMajor').textContent = profile.major || 'MIU student';
      initial.textContent = Array.from(profile.email || profile.name || 'S')[0].toUpperCase();
      details.hidden = false;
    }
    function renderPhoto(accountPhoto) {
      photo.hidden = !accountPhoto?.url;
      if (accountPhoto?.url) photo.src = accountPhoto.url;
      else photo.removeAttribute('src');
    }
    function load() {
      if (loading) return loading;
      status.classList.remove('is-error');
      status.textContent = profile ? '' : 'Loading your profile…';
      signIn.hidden = true;
      loading = (async () => {
        try {
          const response = await fetch('/api/student-auth/profile?optional=1', { cache: 'no-store' });
          if (response.status === 204 || response.status === 401) {
            profile = null;
            details.hidden = true;
            signIn.hidden = false;
            status.textContent = 'Sign in to view your profile.';
            return;
          }
          if (!response.ok) throw new Error('Your profile could not be loaded.');
          renderProfile(await response.json());
          status.textContent = '';
          const revision = photoRevision;
          const accountPhoto = await window.loadAccountPhoto?.().catch(() => null);
          if (revision === photoRevision) renderPhoto(accountPhoto);
        } catch {
          status.classList.add('is-error');
          status.textContent = 'Your profile could not be loaded. Try again shortly.';
        } finally {
          loading = null;
        }
      })();
      return loading;
    }

    const onPhotoError = () => renderPhoto(null);
    const onPhotoChanged = event => {
      photoRevision++;
      renderPhoto(event.detail);
    };
    const onPhotoButton = () => {
      const upload = byId('headerAccountPhotoButton'),
        uploadStatus = byId('headerAccountPhotoStatus');
      if (!upload || !uploadStatus) {
        photoStatus.textContent = 'The photo picker is still loading. Try again shortly.';
        return;
      }
      photoStatus.textContent = '';
      photoStatusObserver?.disconnect();
      photoStatusObserver = new MutationObserver(() => {
        photoStatus.textContent = uploadStatus.hidden ? '' : uploadStatus.textContent;
      });
      photoStatusObserver.observe(uploadStatus, { childList: true, characterData: true, subtree: true, attributeFilter: ['hidden'] });
      upload.click();
    };
    const onEdit = () => {
      if (!profile) return;
      for (const input of form.querySelectorAll('input[name], select[name]')) {
        input.value =
          input.name === 'universityId' && window.MiuStudentFields
            ? window.MiuStudentFields.displayMiuId(profile.universityId, profile.email)
            : input.name === 'major' && window.MiuStudentFields
              ? window.MiuStudentFields.facultyName(profile.major)
              : profile[input.name] || '';
      }
      editStatus.textContent = '';
      editor.showModal();
    };
    const onCancel = () => editor.close();
    const onSubmit = async event => {
      event.preventDefault();
      if (!profile || saveButton.disabled) return;
      const changes = Object.fromEntries(new FormData(form).entries());
      saveButton.disabled = true;
      editStatus.textContent = 'Saving…';
      editStatus.classList.remove('is-error');
      try {
        renderProfile(await window.saveStudentProfile({ ...profile, ...changes }));
        editor.close();
        status.textContent = 'Profile updated.';
      } catch (error) {
        editStatus.classList.add('is-error');
        editStatus.textContent = error.message;
      } finally {
        saveButton.disabled = false;
      }
    };
    const listeners = [
      [photo, 'error', onPhotoError],
      [window, 'miu:account-photo-changed', onPhotoChanged],
      [byId('studentProfilePhotoButton'), 'click', onPhotoButton],
      [byId('studentProfileEditButton'), 'click', onEdit],
      [byId('studentProfileCancelButton'), 'click', onCancel],
      [form, 'submit', onSubmit]
    ];
    listeners.forEach(([target, type, listener]) => target.addEventListener(type, listener));
    loader = load;
    whenReady(() => waiting.splice(0).forEach(resolve => resolve(load())));
    return () => {
      loader = null;
      photoStatusObserver?.disconnect();
      listeners.forEach(([target, type, listener]) => target.removeEventListener(type, listener));
    };
  }, []);
  return null;
}
