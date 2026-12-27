function catalog() {
  const models = {
    ...require('./app-models'),
    AccountPhoto: require('../services/accounts/account-photo').AccountPhoto,
    EventReport: require('../services/reports/event-reports').EventReport,
    EventEvaluation: require('../services/reports/post-event-reports').EventEvaluation,
    StudentFeedback: require('../services/content/student-feedback').StudentFeedback,
    FeedInteraction: require('../services/content/feed-interactions').FeedInteraction,
    SavedContent: require('../services/content/saved-content').SavedContent,
    QuizSubmission: require('../services/clubs/quiz-analytics').QuizSubmission,
    ...require('../services/workflow/workflow-models'),
    ...require('../services/attendance/attendance-device-model'),
    ...require('../services/attendance/circle-pass-model'),
    ...require('../services/graduates/graduate-models'),
    ChatMessage: require('../services/platform/chats').ChatMessage,
    ChatFile: require('../services/platform/chats').ChatFile,
    ...require('../services/staff/custom-staff-role-model')
  };
  // Parent order is explicit; references cannot be inferred from field names.
  const parents = ['Club', 'StudentAccount', 'ClubAccount', 'SpeakerInvite', 'AttendanceSession'];
  return Object.values(models)
    .sort((a, b) => {
      const rank = m => (parents.includes(m.modelName) ? parents.indexOf(m.modelName) : 100);
      return rank(a) - rank(b) || a.modelName.localeCompare(b.modelName);
    })
    .map(require('./schema').describe);
}
module.exports = { catalog };
