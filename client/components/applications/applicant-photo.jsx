import { useLayoutEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

let preview = null;
const listeners = new Set();
const getPreview = () => preview;
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function showApplicantPhoto(src, objectUrl) {
  if (preview?.objectUrl) URL.revokeObjectURL(preview.objectUrl);
  preview = { src, objectUrl };
  listeners.forEach(listener => listener());
}

export function ApplicantPhotoPreview({ image } = {}) {
  const visible = Boolean(image?.src);
  return <>
    <img id="applicantPhotoPreview" className={'applicant-photo-preview' + (visible ? '' : ' hidden')}
      alt="Applicant photo preview" src={image?.src} data-object-url={image?.objectUrl} />
    {' '}
    <span id="applicantPhotoPlaceholder" className={visible ? 'hidden' : undefined}>Photo preview</span>
  </>;
}

const claimedFrames = new WeakSet();
export function ApplicantPhoto() {
  const image = useSyncExternalStore(subscribe, getPreview, getPreview);
  const input = document.getElementById('applicantPhotoInput');
  const frame = input?.parentElement.querySelector('.applicant-photo-preview-frame');
  const feedback = document.getElementById('applicationFeedback');

  useLayoutEffect(() => {
    if (!input || !feedback) return;
    const clear = () => showApplicantPhoto(!state.editingMyForm ? state.defaultApplicantPhoto?.url : undefined);
    const onChange = () => {
      const file = input.files[0];
      if (!file) {
        clear();
        return;
      }
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
        input.value = '';
        clear();
        feedback.textContent = 'Choose a PNG, JPG, or WebP photo up to 10 MB.';
        feedback.classList.add('is-error');
        return;
      }
      const url = URL.createObjectURL(file);
      showApplicantPhoto(url, url);
      feedback.textContent = '';
      feedback.classList.remove('is-error');
    };
    input.addEventListener('change', onChange);
    return () => input.removeEventListener('change', onChange);
  }, [input, feedback]);

  if (!image || !frame) return null;
  if (!claimedFrames.has(frame)) {
    frame.replaceChildren();
    claimedFrames.add(frame);
  }
  return createPortal(<ApplicantPhotoPreview image={image} />, frame);
}
