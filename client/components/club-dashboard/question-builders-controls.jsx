import { confirmAction } from '../shared/site-dialog.jsx';
import { mountInHost } from '../../lib/mount.jsx';
import { ownCommitteeOnly } from '../../lib/club-access.js';
import { ApplicationQuestionList, CurrentFormDialog, InterviewSectionList, ReadyQuestions } from './question-builders.jsx';

export function initializeQuestionBuilders() {
  const QUESTION_LIMIT = 12;
  const SECTION_LIMIT = 10;
  const OPTION_LIMIT = 20;
  const RATING = ['Weak', 'Fair', 'Good', 'Excellent'];
  const HOURS = ['1–3 hours', '4–6 hours', '7–10 hours', 'More than 10 hours'];
  // Ready questions for the application form (the standard fields such as motivation are already on every form).
  const APPLICATION_QUESTION_TEMPLATES = [
    {
      title: 'Study and time',
      questions: [
        {
          label: 'Which year are you in?',
          type: 'select',
          required: true,
          options: ['First year', 'Second year', 'Third year', 'Fourth year', 'Fifth year']
        },
        { label: 'How many hours per week can you give to the club?', type: 'select', required: true, options: HOURS },
        { label: 'Which days are you usually free?', type: 'text', required: false }
      ]
    },
    {
      title: 'Experience',
      questions: [
        { label: 'Have you been a member of a student club before?', type: 'select', required: false, options: ['Yes', 'No'] },
        { label: 'Are you in another club now?', type: 'select', required: false, options: ['Yes', 'No'] },
        { label: 'Tell us about any experience related to this committee', type: 'textarea', required: false },
        { label: 'Tell us about a project or event you worked on', type: 'textarea', required: false },
        { label: 'What skills would you bring to the team?', type: 'textarea', required: false },
        { label: 'Link to your LinkedIn or portfolio', type: 'text', required: false }
      ]
    },
    {
      title: 'Other',
      questions: [
        {
          label: 'How did you hear about us?',
          type: 'select',
          required: false,
          options: ['Instagram', 'Facebook', 'A friend', 'Club booth', 'Other']
        }
      ]
    }
  ];
  // The standard interview evaluation used by clubs.
  const INTERVIEW_TEMPLATE = [
    {
      title: 'First impression',
      questions: [
        { label: 'Communication skills', type: 'select', required: true, options: RATING },
        { label: 'Confidence', type: 'select', required: true, options: RATING },
        { label: 'Punctuality and appearance', type: 'select', required: false, options: RATING }
      ]
    },
    {
      title: 'Motivation and commitment',
      questions: [
        { label: 'Why does the applicant want to join?', type: 'textarea', required: true },
        { label: 'Hours per week they can commit', type: 'select', required: true, options: HOURS },
        { label: 'Teamwork', type: 'select', required: false, options: RATING }
      ]
    },
    {
      title: 'Skills and experience',
      questions: [
        { label: 'Relevant skills or experience', type: 'textarea', required: false },
        { label: 'Fit for the chosen committee', type: 'select', required: true, options: RATING }
      ]
    },
    {
      title: 'Final decision',
      questions: [
        {
          label: 'Overall rating',
          type: 'select',
          required: true,
          options: ['1 – Poor', '2 – Fair', '3 – Good', '4 – Very good', '5 – Excellent']
        },
        { label: 'Recommendation', type: 'select', required: true, options: ['Accept', 'Waiting list', 'Reject'] },
        { label: 'Interviewer notes', type: 'textarea', required: false }
      ]
    }
  ];
  const newKey = prefix => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;
  const newQuestion = (template = {}) => ({
    key: newKey('q'),
    label: template.label || '',
    type: template.type || 'text',
    required: Boolean(template.required),
    options: Array.isArray(template.options) ? [...template.options] : []
  });
  const cloneQuestion = question => ({ ...question, options: Array.isArray(question.options) ? [...question.options] : [] });
  // Turns editor state into the saved shape, or explains the first problem (and which input to focus).
  function cleanQuestions(questions, where = '') {
    const cleaned = [];
    for (const [index, question] of questions.entries()) {
      const name = `${where}question ${index + 1}`;
      const label = String(question.label || '').trim();
      if (!label) return { error: `Write the text for ${name}.`, index, focus: '[data-qp="label"]' };
      if (label.length > 100) return { error: `Keep ${name} within 100 characters.`, index, focus: '[data-qp="label"]' };
      let options = [];
      if (question.type === 'select') {
        options = question.options.map(option => String(option || '').trim()).filter(Boolean);
        if (options.length < 2) return { error: `Add at least two choices to ${name}.`, index, focus: '[data-qo]' };
        if (new Set(options.map(option => option.toLowerCase())).size !== options.length)
          return { error: `Each choice in ${name} must be different.`, index, focus: '[data-qo]' };
      }
      cleaned.push({ key: question.key, label, type: question.type, required: Boolean(question.required), options });
    }
    return { questions: cleaned };
  }

  // The field to correct: its question and the list may be closed.
  function showInvalid(field) {
    for (let box = field?.closest('details'); box; box = box.parentElement.closest('details')) box.open = true;
    field?.classList.add('is-invalid');
    field?.focus();
  }

  // Shared editing of one question list (clicks and typing inside the cards).
  function editQuestionList(questions, event, rerender) {
    const card = event.target.closest('[data-q]');
    if (!card) return false;
    const index = Number(card.dataset.q);
    const question = questions[index];
    if (!question) return false;
    if (event.type === 'click') {
      const action = event.target.closest('[data-qb]')?.dataset.qb;
      if (!action) return false;
      if (action === 'up' && index > 0) [questions[index - 1], questions[index]] = [questions[index], questions[index - 1]];
      else if (action === 'down' && index < questions.length - 1)
        [questions[index + 1], questions[index]] = [questions[index], questions[index + 1]];
      else if (action === 'remove') questions.splice(index, 1);
      else if (action === 'add-option') {
        if (question.options.length < 2) question.options = [...question.options, '', ''].slice(0, 2);
        if (question.options.length < OPTION_LIMIT) question.options.push('');
      } else if (action === 'remove-option') {
        question.options.splice(Number(event.target.closest('li').querySelector('[data-qo]').dataset.qo), 1);
      } else return false;
      const focusAfter =
        action === 'add-option'
          ? { q: index, option: question.options.length - 1 }
          : action === 'up'
            ? { q: index - 1, tool: 'up' }
            : action === 'down'
              ? { q: index + 1, tool: 'down' }
              : null;
      rerender(focusAfter);
      return true;
    }
    const property = event.target.dataset.qp;
    if (property === 'required') question.required = event.target.checked;
    else if (property === 'label') question.label = event.target.value;
    else if (property === 'type') {
      question.type = event.target.value;
      if (question.type === 'select' && question.options.filter(option => option.trim()).length < 2)
        question.options = [...question.options.filter(option => option.trim()), '', ''].slice(0, Math.max(2, question.options.length));
      if (event.type === 'change') rerender({ q: index, type: true });
    } else if (event.target.dataset.qo !== undefined) question.options[Number(event.target.dataset.qo)] = event.target.value;
    else return false;
    return true;
  }

  function focusAfterRender(list, focus) {
    if (!focus) return;
    list.closest('.qb-mine').open = true;
    const card = list.querySelector(`[data-q="${focus.q}"]`) || list.querySelector('[data-q]:last-of-type');
    const target =
      focus.option !== undefined
        ? card?.querySelector(`[data-qo="${focus.option}"]`)
        : focus.tool
          ? card?.querySelector(`[data-qb="${focus.tool}"]:not(:disabled)`) || card?.querySelector('[data-qp="label"]')
          : focus.type
            ? card?.querySelector('[data-qp="type"]')
            : card?.querySelector('[data-qp="label"]');
    target?.focus();
    if (focus.scroll) card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function markQuestionFormDirty(kind, dirty = true) {
    state[kind === 'application' ? 'applicationFormDirty' : 'interviewFormDirty'] = dirty;
    document.getElementById(kind === 'application' ? 'presidentFormUnsaved' : 'interviewFormUnsaved')?.toggleAttribute('hidden', !dirty);
    showReload(kind, dirty && 'Undo changes');
  }
  // Only when it does something: edits to undo, or questions that could not be loaded.
  function showReload(kind, label) {
    const button = document.getElementById(kind === 'application' ? 'reloadApplicationQuestionsBtn' : 'reloadInterviewQuestionsBtn');
    if (label) button.textContent = label;
    button.hidden = !label;
  }

  // Both forms belong to one club record with one version. Saving one moves it, so the other, opened from the same version, moves too.
  function keepVersions(saved, other, version) {
    if (state[other] === state[saved]) state[other] = version;
    state[saved] = version;
  }

  function setQuestionFeedback(id, message, isError = false) {
    const feedback = document.getElementById(id);
    feedback.textContent = message;
    feedback.classList.toggle('is-error', isError);
  }

  document.getElementById('reloadApplicationQuestionsBtn').addEventListener('click', () => loadPresidentApplicationForm().catch(() => {}));
  document.getElementById('reloadInterviewQuestionsBtn').addEventListener('click', () => loadInterviewForm().catch(() => {}));
  // "Current form": what is saved now, with the questions every form has.
  async function showCurrentForm(kind) {
    const application = kind === 'application',
      feedback = application ? 'presidentFormFeedback' : 'interviewFormFeedback';
    try {
      const response = await fetch(
        application
          ? `/api/clubs/${state.clubAccount.id}/application-form`
          : '/api/club/interview-form?committee=' + encodeURIComponent(questionEditorScope(kind).value || ''),
        { cache: 'no-store' }
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not load the form.');
      const committee = ownCommitteeOnly(state.clubAccount, 'recruitment') ? state.clubAccount.committee : questionEditorScope(kind).value;
      let groups = result.sections;
      if (application) {
        // A committee's applicants answer the club's questions and their own.
        const same = name => !committee || !name || name.trim().toLowerCase() === committee.trim().toLowerCase();
        const names = [...new Set(result.applicationFields.map(field => field.committee || ''))].filter(same).sort();
        groups = names.map(name => ({
          title: name || 'Whole club',
          questions: result.applicationFields.filter(field => (field.committee || '') === name)
        }));
      }
      const host = document.body.appendChild(document.createElement('div'));
      const { root } = mountInHost(
        host,
        <CurrentFormDialog
          application={application}
          committee={committee}
          groups={groups}
          onClose={() =>
            setTimeout(() => {
              root.unmount();
              host.remove();
            })
          }
        />
      );
    } catch (error) {
      setQuestionFeedback(feedback, error.message, true);
    }
  }
  document.getElementById('showApplicationFormBtn').addEventListener('click', () => showCurrentForm('application'));
  document.getElementById('showInterviewFormBtn').addEventListener('click', () => showCurrentForm('interview'));
  function questionEditorScope(kind) {
    return document.getElementById(kind === 'application' ? 'applicationQuestionScope' : 'interviewQuestionScope');
  }
  function updateQuestionScope(kind, result) {
    const select = questionEditorScope(kind);
    select.replaceChildren();
    if (!ownCommitteeOnly(state.clubAccount, 'recruitment'))
      select.add(new Option(kind === 'application' ? 'Whole club' : 'Club interviews', ''));
    for (const committee of result.committees || []) select.add(new Option(committee, committee));
    if (Array.isArray(result.committees) && result.committees.length && typeof state === 'object' && state) {
      const merged = new Map();
      for (const name of [...(state.clubCommittees || []), ...result.committees]) {
        const clean = String(name || '').trim();
        if (clean && clean.toLowerCase() !== 'general' && !merged.has(clean.toLowerCase())) merged.set(clean.toLowerCase(), clean);
      }
      state.clubCommittees = [...merged.values()].sort((left, right) => left.localeCompare(right));
      window.refreshClubApplicantFilters?.();
    }
    select.value = result.committee || '';
    select.disabled = ownCommitteeOnly(state.clubAccount, 'recruitment');
    if (kind === 'application')
      document.getElementById('presidentApplicationIntro').closest('.field-group').classList.toggle('hidden', Boolean(result.committee));
  }
  for (const kind of ['application', 'interview']) {
    questionEditorScope(kind)?.addEventListener('change', () => {
      const load = kind === 'application' ? loadPresidentApplicationForm : loadInterviewForm;
      load().catch(() => {});
    });
  }

  // ---- Application form ----
  async function loadPresidentApplicationForm() {
    const button = document.getElementById('savePresidentApplicationFormBtn');
    button.disabled = true;
    setQuestionFeedback('presidentFormFeedback', 'Loading questions…');
    try {
      const scope = ownCommitteeOnly(state.clubAccount, 'recruitment')
        ? state.clubAccount.committee
        : questionEditorScope('application').value;
      const response = await fetch('/api/club/application-form?committee=' + encodeURIComponent(scope || ''), { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not load your application form.');
      updateQuestionScope('application', result);
      state.applicationQuestionVersion = result.version;
      document.getElementById('presidentApplicationIntro').value = result.applicationIntro || '';
      state.presidentApplicationFields = (result.applicationFields || []).map(cloneQuestion);
      renderPresidentApplicationFields();
      presidentApplicationFieldList.closest('.qb-mine').open = false;
      markQuestionFormDirty('application', false);
      setQuestionFeedback('presidentFormFeedback', '');
      button.disabled = false;
    } catch (error) {
      showReload('application', 'Try again');
      setQuestionFeedback('presidentFormFeedback', error.message, true);
      throw error;
    }
  }

  function renderPresidentApplicationFields(focus = null) {
    const list = document.getElementById('presidentApplicationFieldList');
    const fields = state.presidentApplicationFields;
    mountInHost(list, <ApplicationQuestionList fields={fields} optionLimit={OPTION_LIMIT} />);
    document.getElementById('presidentQuestionCount').textContent = `${fields.length} of ${QUESTION_LIMIT}`;
    document.getElementById('addPresidentApplicationFieldBtn').disabled = fields.length >= QUESTION_LIMIT;
    mountInHost(
      document.getElementById('applicationReadyQuestions'),
      <ReadyQuestions
        groups={APPLICATION_QUESTION_TEMPLATES}
        questions={fields}
        isFull={() => fields.length >= QUESTION_LIMIT}
        onAdd={(group, picked) => {
          fields.push(...picked.slice(0, QUESTION_LIMIT - fields.length).map(newQuestion));
          markQuestionFormDirty('application');
          renderPresidentApplicationFields();
          setQuestionFeedback('presidentFormFeedback', 'Added. Edit it above, then save.');
        }}
      />
    );
    focusAfterRender(list, focus);
  }

  const presidentApplicationFieldList = document.getElementById('presidentApplicationFieldList');
  for (const type of ['click', 'input', 'change']) {
    presidentApplicationFieldList.addEventListener(type, event => {
      if (type === 'input' && event.target.dataset.qp === 'type') return;
      if (editQuestionList(state.presidentApplicationFields, event, focus => renderPresidentApplicationFields(focus))) {
        event.target.classList?.remove('is-invalid');
        markQuestionFormDirty('application');
      }
    });
  }
  document.getElementById('presidentApplicationIntro').addEventListener('input', () => markQuestionFormDirty('application'));
  // Enter never saves by accident: in a choice it adds the next choice; elsewhere it does nothing.
  function questionListKeydown(event) {
    if (event.key !== 'Enter' || event.target.tagName !== 'INPUT' || event.target.type === 'checkbox') return;
    event.preventDefault();
    if (event.target.dataset.qo !== undefined)
      event.target.closest('[data-q]')?.querySelector('[data-qb="add-option"]:not(:disabled)')?.click();
  }
  presidentApplicationFieldList.addEventListener('keydown', questionListKeydown);

  document.getElementById('addPresidentApplicationFieldBtn').addEventListener('click', () => {
    state.presidentApplicationFields.push(newQuestion());
    markQuestionFormDirty('application');
    renderPresidentApplicationFields({ q: state.presidentApplicationFields.length - 1, scroll: true });
  });

  document.getElementById('presidentFormEditor').addEventListener('submit', async event => {
    event.preventDefault();
    const button = document.getElementById('savePresidentApplicationFormBtn');
    if (button.disabled) return;
    const { questions, error, index, focus } = cleanQuestions(state.presidentApplicationFields);
    if (error) {
      setQuestionFeedback('presidentFormFeedback', error, true);
      showInvalid(presidentApplicationFieldList.querySelector(`[data-q="${index}"] ${focus}`));
      return;
    }
    button.disabled = true;
    setQuestionFeedback('presidentFormFeedback', 'Saving…');
    try {
      const response = await fetch('/api/club/application-form', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationIntro: document.getElementById('presidentApplicationIntro').value,
          committee: questionEditorScope('application').value,
          version: state.applicationQuestionVersion,
          applicationFields: questions
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not save your application form.');
      keepVersions('applicationQuestionVersion', 'interviewQuestionVersion', result.version);
      state.presidentApplicationFields = (result.applicationFields || []).map(cloneQuestion);
      renderPresidentApplicationFields();
      presidentApplicationFieldList.closest('.qb-mine').open = false;
      markQuestionFormDirty('application', false);
      const club = state.clubs.find(item => item.id === state.clubAccount.id);
      if (club) {
        club.applicationIntro = result.applicationIntro;
        club.applicationFields = [
          ...(club.applicationFields || []).filter(f => (f.committee || '') !== (result.committee || '')),
          ...result.applicationFields
        ];
      }
      setQuestionFeedback('presidentFormFeedback', '');
    } catch (error) {
      setQuestionFeedback('presidentFormFeedback', error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  // ---- Interview form ----
  function setInterviewFeedback(message, isError = false) {
    setQuestionFeedback('interviewFormFeedback', message, isError);
  }

  async function loadInterviewForm() {
    const button = document.getElementById('saveInterviewFormBtn');
    button.disabled = true;
    setInterviewFeedback('Loading questions…');
    try {
      const scope = ownCommitteeOnly(state.clubAccount, 'recruitment')
        ? state.clubAccount.committee
        : questionEditorScope('interview').value;
      const response = await fetch('/api/club/interview-form?committee=' + encodeURIComponent(scope || ''), { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not load the interview form.');
      updateQuestionScope('interview', result);
      state.interviewQuestionVersion = result.version;
      state.interviewSections = (result.sections || []).map(section => ({
        ...section,
        questions: (section.questions || []).map(cloneQuestion)
      }));
      renderInterviewSections();
      interviewSectionList.closest('.qb-mine').open = false;
      markQuestionFormDirty('interview', false);
      setInterviewFeedback('');
      button.disabled = false;
    } catch (error) {
      showReload('interview', 'Try again');
      setInterviewFeedback(error.message, true);
      throw error;
    }
  }

  function renderInterviewSections(focus = null) {
    const list = document.getElementById('interviewSectionList');
    const sections = state.interviewSections;
    mountInHost(list, <InterviewSectionList sections={sections} questionLimit={QUESTION_LIMIT} optionLimit={OPTION_LIMIT} />);
    const count = sections.reduce((sum, section) => sum + section.questions.length, 0);
    document.getElementById('interviewQuestionCount').textContent = count;
    document.getElementById('addInterviewSectionBtn').disabled = sections.length >= SECTION_LIMIT;
    // A ready question goes into the section of its name, which is added when the form does not have it.
    const sectionOf = group => sections.find(section => section.title.trim().toLowerCase() === group.title.toLowerCase());
    mountInHost(
      document.getElementById('interviewReadyQuestions'),
      <ReadyQuestions
        groups={INTERVIEW_TEMPLATE}
        questions={sections.flatMap(section => section.questions)}
        isFull={group => (sectionOf(group) ? sectionOf(group).questions.length >= QUESTION_LIMIT : sections.length >= SECTION_LIMIT)}
        onAdd={(group, picked) => {
          let section = sectionOf(group);
          if (!section) sections.push((section = { key: newKey('s'), title: group.title, questions: [] }));
          section.questions.push(...picked.slice(0, QUESTION_LIMIT - section.questions.length).map(newQuestion));
          markQuestionFormDirty('interview');
          renderInterviewSections();
          setInterviewFeedback('Added. Edit it above, then save.');
        }}
      />
    );
    if (!focus) return;
    list.closest('.qb-mine').open = true;
    const sectionElement = list.querySelector(`[data-s="${focus.s}"]`);
    if (focus.title) {
      const title = sectionElement?.querySelector('[data-sp="title"]');
      title?.focus();
      if (focus.scroll) sectionElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (focus.sectionTool) sectionElement?.querySelector(`[data-qb="${focus.sectionTool}"]:not(:disabled)`)?.focus();
    else if (sectionElement) focusAfterRender(sectionElement, focus);
  }

  const interviewSectionList = document.getElementById('interviewSectionList');
  interviewSectionList.addEventListener('keydown', questionListKeydown);
  for (const type of ['click', 'input', 'change']) {
    interviewSectionList.addEventListener(type, async event => {
      const sectionElement = event.target.closest('[data-s]');
      if (!sectionElement) return;
      const sectionIndex = Number(sectionElement.dataset.s);
      const sections = state.interviewSections;
      const section = sections[sectionIndex];
      if (!section) return;
      if (type === 'click') {
        const action = event.target.closest('[data-qb]')?.dataset.qb;
        if (action === 'section-up' && sectionIndex > 0) {
          [sections[sectionIndex - 1], sections[sectionIndex]] = [sections[sectionIndex], sections[sectionIndex - 1]];
          markQuestionFormDirty('interview');
          renderInterviewSections({ s: sectionIndex - 1, sectionTool: 'section-up' });
          return;
        }
        if (action === 'section-down' && sectionIndex < sections.length - 1) {
          [sections[sectionIndex + 1], sections[sectionIndex]] = [sections[sectionIndex], sections[sectionIndex + 1]];
          markQuestionFormDirty('interview');
          renderInterviewSections({ s: sectionIndex + 1, sectionTool: 'section-down' });
          return;
        }
        if (action === 'remove-section') {
          const name = section.title.trim() || `Section ${sectionIndex + 1}`;
          if (
            section.questions.length &&
            !(await confirmAction(
              `Delete “${name}” and its ${section.questions.length} question${section.questions.length === 1 ? '' : 's'}? “Undo changes” brings it back until you save.`
            ))
          )
            return;
          sections.splice(sectionIndex, 1);
          markQuestionFormDirty('interview');
          renderInterviewSections();
          return;
        }
        if (action === 'add-question') {
          if (section.questions.length >= QUESTION_LIMIT)
            return setInterviewFeedback(`A section can have up to ${QUESTION_LIMIT} questions.`, true);
          section.questions.push(newQuestion());
          markQuestionFormDirty('interview');
          renderInterviewSections({ s: sectionIndex, q: section.questions.length - 1, scroll: true });
          return;
        }
      }
      if (event.target.dataset.sp === 'title') {
        if (type !== 'click') {
          section.title = event.target.value;
          event.target.classList.remove('is-invalid');
          markQuestionFormDirty('interview');
        }
        return;
      }
      if (type === 'input' && event.target.dataset.qp === 'type') return;
      if (editQuestionList(section.questions, event, focus => renderInterviewSections(focus && { ...focus, s: sectionIndex }))) {
        event.target.classList?.remove('is-invalid');
        markQuestionFormDirty('interview');
      }
    });
  }

  document.getElementById('addInterviewSectionBtn').addEventListener('click', () => {
    if (state.interviewSections.length >= SECTION_LIMIT)
      return setInterviewFeedback(`An interview form can have up to ${SECTION_LIMIT} sections.`, true);
    state.interviewSections.push({ key: newKey('s'), title: '', questions: [newQuestion()] });
    markQuestionFormDirty('interview');
    renderInterviewSections({ s: state.interviewSections.length - 1, title: true, scroll: true });
  });
  document.getElementById('saveInterviewFormBtn').addEventListener('click', async () => {
    const button = document.getElementById('saveInterviewFormBtn');
    if (button.disabled) return;
    const sections = [];
    const seen = new Set();
    for (const [sectionIndex, section] of state.interviewSections.entries()) {
      const sectionElement = interviewSectionList.querySelector(`[data-s="${sectionIndex}"]`);
      const title = String(section.title || '').trim();
      if (!title) {
        setInterviewFeedback(`Give section ${sectionIndex + 1} a name.`, true);
        showInvalid(sectionElement?.querySelector('[data-sp="title"]'));
        return;
      }
      const { questions, error, index, focus } = cleanQuestions(section.questions, `section ${sectionIndex + 1}, `);
      if (error) {
        setInterviewFeedback(error, true);
        showInvalid(sectionElement?.querySelector(`[data-q="${index}"] ${focus}`));
        return;
      }
      for (const question of questions) {
        if (seen.has(question.key)) question.key = newKey('q');
        seen.add(question.key);
      }
      sections.push({ key: section.key, title, questions });
    }
    button.disabled = true;
    setInterviewFeedback('Saving…');
    try {
      const response = await fetch('/api/club/interview-form', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sections, committee: questionEditorScope('interview').value, version: state.interviewQuestionVersion })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not save the interview form.');
      keepVersions('interviewQuestionVersion', 'applicationQuestionVersion', result.version);
      state.interviewSections = (result.sections || []).map(section => ({
        ...section,
        questions: (section.questions || []).map(cloneQuestion)
      }));
      renderInterviewSections();
      interviewSectionList.closest('.qb-mine').open = false;
      markQuestionFormDirty('interview', false);
      setInterviewFeedback('');
    } catch (error) {
      setInterviewFeedback(error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  return { loadPresidentApplicationForm, loadInterviewForm };
}
