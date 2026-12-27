// Compatibility bridge for pages that still use the feedback form's HTML renderer.
// Built as /assets/react/student-feedback.js (scripts/react-site/build.mjs).
import { ensureFeedbackStyle, feedbackFormHtml, submitFeedbackForm } from '../components/content/student-feedback.jsx';

window.studentFeedbackForm = feedbackFormHtml;
ensureFeedbackStyle();
document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-feedback-kind]');
  if (!form) return;
  event.preventDefault();
  const status = form.querySelector('[role="status"]');
  const button = form.querySelector('button');
  button.disabled = true;
  status.textContent = 'Saving…';
  try {
    const message = await submitFeedbackForm(form);
    if (message != null) status.textContent = message;
  } catch (error) {
    status.textContent = error.message || 'Could not save your response.';
  } finally {
    button.disabled = false;
  }
});
