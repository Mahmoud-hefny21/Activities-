// The tools of the admin dashboard (/admin/<id>). Tools of one page are its tabs; the sidebar lists only the pages.
// The words are never shown: the Ctrl K search also looks in them. The last word is the tool's icon under "All tools".
const pageRows = [
  [
    'applications',
    'Applications',
    'clipboard',
    '',
    [['applications', 'Applications', 'review interview notes ratings decisions accept reject applicants']]
  ],
  [
    'approvals',
    'Approvals',
    'flow',
    '',
    [
      ['blocked-requests', 'Requests', 'approval requests blocked stuck missing reviewers messages', 'mail'],
      ['workflows', 'Approval stages', 'workflow stages reviewers permissions corrections', 'sliders']
    ]
  ],
  ['support', 'Help & support', 'mail', '', [['support', 'Help & support', 'student messages problem help contact admin chat reply']]],
  [
    'clubs',
    'Clubs',
    'users',
    'Manage',
    [
      ['clubs', 'All clubs', 'club details logo images registration president', 'clubs'],
      ['committees', 'Committees', 'committee registration open close full', 'users'],
      ['application-forms', 'Application forms', 'club form fields answers', 'form'],
      ['archives', 'Archived clubs', 'restore archive deleted', 'archive'],
      ['excel-review', 'Import clubs', 'excel sheet upload logos presidents undo', 'upload']
    ]
  ],
  ['home-order', 'Home page order', 'home', 'Manage', [['club-order', 'Home page order', 'arrange sort club cards position first top']]],
  [
    'members',
    'Members',
    'addressBook',
    'Manage',
    [
      ['members', 'All members', 'member directory rosters profiles phone', 'addressBook'],
      ['member-import', 'Import members', 'excel sheet upload roster', 'upload']
    ]
  ],
  [
    'graduates',
    'Graduate students',
    'cap',
    'Manage',
    [['graduates', 'Graduate students', 'graduated alumni history certificate template generate']]
  ],
  [
    'staff',
    'Staff & roles',
    'shield',
    'Manage',
    [
      ['staff', 'Staff accounts', 'dashboard access roles permissions', 'key'],
      ['club-leaders', 'Club leaders', 'president vice president students dashboard access', 'crown'],
      ['heads', 'Committee heads', 'head co-head', 'userCheck'],
      ['supervisors', 'Faculty Advisors', 'advisor supervisor clubs', 'cap'],
      ['custom-roles', 'Roles', 'create role dashboards custom', 'shield']
    ]
  ],
  [
    'website',
    'Publishing',
    'megaphone',
    'Manage',
    [
      ['publishing', 'Publish', 'university events announcements polls evaluations news', 'megaphone'],
      ['website-content', 'Published content', 'club events news booths sponsors updates', 'file'],
      ['homepage', 'Welcome text', 'home page homepage title introduction', 'edit']
    ]
  ],
  [
    'attendance',
    'Attendance',
    'calendarCheck',
    'Manage',
    [
      ['secure-attendance', 'Scanner & capacity', 'scan qr check in event capacity', 'scan'],
      ['miu-attendance', 'Event teams', 'ushers university attendance teams faculty advisor', 'users'],
      ['student-attendance', 'Student attendance', 'student event attendance counts', 'userCheck'],
      ['reports', 'Downloads', 'event reports attendance sheets excel open events members', 'download']
    ]
  ],
  [
    'analytics',
    'Analytics',
    'chart',
    'Insights',
    [
      ['club-analytics', 'Club performance', 'views demand acceptance', 'trend'],
      ['event-analytics', 'Event performance', 'views registrations interest check-ins', 'calendarChart'],
      ['quiz-points', 'Quiz points', 'club quiz ranking', 'star'],
      ['analytics', 'Visitors', 'visitor analytics online devices', 'eye']
    ]
  ],
  [
    'feedback',
    'Feedback',
    'messageStar',
    'Insights',
    [
      ['club-feedback', 'Club ratings', 'student feedback comments', 'messageStar'],
      ['university-feedback', 'Polls & evaluations', 'miu votes answers', 'vote']
    ]
  ],
  [
    'activity',
    'Activity',
    'history',
    'Insights',
    [
      ['all-activity-log', 'Activity log', 'changes audit history developer', 'history'],
      ['data', 'System status', 'database saved records security', 'database']
    ]
  ],
  // Opened from the account menu of the header, not from the sidebar.
  ['account', 'My account', 'camera', null, [['admin-settings', 'My account', 'administrator login profile photo email']]]
];
const tools = pageRows.flatMap(([page, pageTitle, symbol, , rows]) =>
  rows.map(([id, title, words, icon]) => ({ id, title, words, icon, symbol, page, pageTitle }))
);
const pages = pageRows.map(([key, title, symbol, section, rows]) => ({ key, title, symbol, section, toolIds: rows.map(([id]) => id) }));
Object.defineProperty(tools, 'pages', { value: pages });
// Tools that became part of another one: their old addresses still work.
Object.defineProperty(tools, 'moved', {
  value: {
    recovery: 'staff',
    'account-passwords': 'staff',
    profile: 'admin-settings',
    attendance: 'reports',
    'open-attendance': 'reports?audience=all_students',
    'developer-activity-log': 'all-activity-log?role=Software+Development'
  }
});

export default tools;
