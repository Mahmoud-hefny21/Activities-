import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { ApplicantPhoto, showApplicantPhoto } from '../../client/components/applications/applicant-photo.jsx';

afterEach(() => vi.unstubAllGlobals());

test('the application photo preview validates files, restores the account photo and revokes old previews', () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ApplicantPhoto />);
  const input = container.querySelector('#applicantPhotoInput');
  const feedback = container.querySelector('#applicationFeedback');
  const preview = () => container.querySelector('#applicantPhotoPreview');
  const placeholder = () => container.querySelector('#applicantPhotoPlaceholder');
  const revoke = vi.fn();
  const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');
  const url = class extends URL {};
  url.revokeObjectURL = revoke;
  url.createObjectURL = create;
  vi.stubGlobal('URL', url);
  vi.stubGlobal('state', { editingMyForm: null, defaultApplicantPhoto: { url: '/account-photo.png' } });

  expect(preview().classList.contains('hidden')).toBe(true);
  expect(placeholder().classList.contains('hidden')).toBe(false);
  act(() => showApplicantPhoto('/account-photo.png'));
  expect(preview().getAttribute('src')).toBe('/account-photo.png');
  const upload = new File(['image'], 'photo.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [upload] } });
  expect(preview().dataset.objectUrl).toBe('blob:first');
  expect(placeholder().classList.contains('hidden')).toBe(true);
  fireEvent.change(input, { target: { files: [upload] } });
  expect(revoke).toHaveBeenCalledWith('blob:first');
  expect(preview().getAttribute('src')).toBe('blob:second');

  fireEvent.change(input, { target: { files: [new File(['bad'], 'bad.gif', { type: 'image/gif' })] } });
  expect(revoke).toHaveBeenLastCalledWith('blob:second');
  expect(preview().getAttribute('src')).toBe('/account-photo.png');
  expect(feedback.textContent).toBe('Choose a PNG, JPG, or WebP photo up to 10 MB.');
  expect(feedback.classList.contains('is-error')).toBe(true);

  state.editingMyForm = {};
  fireEvent.change(input, { target: { files: [] } });
  expect(preview().hasAttribute('src')).toBe(false);
  expect(preview().classList.contains('hidden')).toBe(true);
  expect(placeholder().classList.contains('hidden')).toBe(false);
  expect(create).toHaveBeenCalledTimes(2);
});
