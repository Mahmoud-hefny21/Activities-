// The tools of the admin dashboard (/admin/<id>). Tools of one page are its tabs; the sidebar lists only the pages.
// The words are never shown: the Ctrl K search also looks in them.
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
      ['blocked-requests', 'Requests', 'approval requests blocked stuck missing reviewers messages'],
      ['workflows', 'Approval stages', 'workflow stages reviewers permissions corrections']
    ]
  ],
  ['support', 'Help & support', 'mail', '', [['support', 'Help & support', 'student messages problem help contact admin chat reply']]],
  [
    'clubs',
    'Clubs',
    'users',
    'Manage',
    [
      ['clubs', 'All clubs', 'club details logo images registration president'],
      ['committees', 'Committees', 'committee registration open close full'],
      ['application-forms', 'Application questions', 'club form fields answers'],
      ['archives', 'Archived clubs', 'restore archive deleted'],
      ['excel-review', 'Import clubs', 'excel sheet upload logos presidents undo']
    ]
  ],
  ['home-order', 'Home page order', 'home', 'Manage', [['club-order', 'Home page order', 'arrange sort club cards position first top']]],
  [
    'members',
    'Members',
    'addressBook',
    'Manage',
    [
      ['members', 'All members', 'member directory rosters profiles phone'],
      ['member-import', 'Import members', 'excel sheet upload roster']
    ]
  ],
  [
    'graduates',
    'Graduate Students',
    'cap',
    'Manage',
    [['graduates', 'Graduate Students', 'graduated alumni history certificate template generate']]
  ],
  [
    'staff',
    'Staff & roles',
    'shield',
    'Manage',
    [
      ['staff', 'Staff accounts', 'dashboard access roles permissions'],
      ['club-leaders', 'Club leaders', 'president vice president students dashboard access'],
      ['heads', 'Committee heads', 'head co-head'],
      ['supervisors', 'Faculty Advisors', 'advisor supervisor clubs'],
      ['custom-roles', 'Roles', 'create role dashboards custom']
    ]
  ],
  [
    'website',
    'Publishing',
    'megaphone',
    'Manage',
    [
      ['publishing', 'Publish', 'university events announcements polls evaluations news'],
      ['website-content', 'Published content', 'club events news booths sponsors updates'],
      ['homepage', 'Welcome text', 'home page homepage title introduction']
    ]
  ],
  [
    'attendance',
    'Attendance',
    'calendarCheck',
    'Manage',
    [
      ['secure-attendance', 'Scanner & capacity', 'scan qr check in event capacity'],
      ['miu-attendance', 'Event teams', 'ushers university attendance teams faculty advisor'],
      ['student-attendance', 'Students', 'student event attendance counts'],
      ['reports', 'Downloads', 'event reports attendance sheets excel open events members']
    ]
  ],
  [
    'analytics',
    'Analytics',
    'chart',
    'Insights',
    [
      ['club-analytics', 'Club performance', 'views demand acceptance'],
      ['event-analytics', 'Event performance', 'views registrations interest check-ins'],
      ['quiz-points', 'Quiz points', 'club quiz ranking'],
      ['analytics', 'Visitors', 'visitor analytics online devices']
    ]
  ],
  [
    'feedback',
    'Feedback',
    'messageStar',
    'Insights',
    [
      ['club-feedback', 'Club ratings', 'student feedback comments'],
      ['university-feedback', 'Polls & evaluations', 'miu votes answers']
    ]
  ],
  [
    'activity',
    'Activity',
    'history',
    'Insights',
    [
      ['all-activity-log', 'Activity log', 'changes audit history developer'],
      ['data', 'System status', 'database saved records security']
    ]
  ],
  // Opened from the account menu of the header, not from the sidebar.
  ['account', 'My account', 'camera', null, [['admin-settings', 'My account', 'administrator login profile photo email']]]
];
const tools = pageRows.flatMap(([page, pageTitle, symbol, , rows]) =>
  rows.map(([id, title, words]) => ({ id, title, words, symbol, page, pageTitle }))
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
