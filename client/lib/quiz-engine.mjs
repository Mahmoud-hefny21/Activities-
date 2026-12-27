// The questions follow the clubs on the site: the first one offers every interest an open club has, answers no club can
// match are left out, and the last one shows the clubs themselves. A club added by the administrator is in the quiz at once.

// Interests, and the words that reveal them in a club's details. A word matches from its beginning ("art " only as a whole word).
const TAGS = {
  tech: {
    icon: '💻',
    option: 'Tech',
    label: 'technology',
    words: [
      'technolog',
      'technical',
      'tech ',
      'code ',
      'coding',
      'programming',
      'programmer',
      'software',
      'engineer',
      'computer',
      'developer',
      'hackathon',
      'robot',
      'ai ',
      'artificial',
      'cyber',
      'web ',
      'app ',
      'apps ',
      'data ',
      'electronic'
    ]
  },
  art: {
    icon: '🎨',
    option: 'Design',
    label: 'art & design',
    words: ['art ', 'arts ', 'artist', 'design', 'draw', 'paint', 'sketch', 'photo', 'jewel', 'craft', 'fashion', 'handmade']
  },
  performance: {
    icon: '🎭',
    option: 'Performing',
    label: 'stage & music',
    words: ['theat', 'drama', 'acting', 'actor', 'music', 'singing', 'singer', 'band ', 'perform', 'stage ', 'danc', 'choir', 'tuner']
  },
  sports: {
    icon: '⚽',
    option: 'Sports',
    label: 'sports',
    words: ['sport', 'athlet', 'fitness', 'football', 'basketball', 'volleyball', 'tennis', 'gym ', 'swim', 'running']
  },
  community: {
    icon: '🤝',
    option: 'Volunteering',
    label: 'helping people',
    words: [
      'volunt',
      'charit',
      'community service',
      'donat',
      'awareness',
      'humanit',
      'homeless',
      'people in need',
      'sustainab',
      'environment'
    ]
  },
  health: {
    icon: '🩺',
    option: 'Health',
    label: 'health',
    words: [
      'health',
      'medic',
      'pharma',
      'dental',
      'hepatitis',
      'drug',
      'hospital',
      'blood',
      'first aid',
      'wellbeing',
      'well being',
      'mindful',
      'relax',
      'psycholog',
      'nutrition'
    ]
  },
  business: {
    icon: '💼',
    option: 'Business',
    label: 'business & careers',
    words: ['business', 'entrepreneur', 'startup', 'start up', 'marketing', 'finance', 'career', 'econom', 'employ', 'internship']
  },
  debate: {
    icon: '🗣️',
    option: 'Debate',
    label: 'debate & public speaking',
    words: ['debat', 'united nations', 'mun ', 'diplomac', 'diplomat', 'public speaking', 'politic', 'negotiat', 'parliament']
  },
  media: {
    icon: '🎙️',
    option: 'Media',
    label: 'media & storytelling',
    words: ['media ', 'ted ', 'tedx', 'film', 'video', 'podcast', 'journal', 'storytell', 'content', 'writing', 'writer']
  },
  games: { icon: '🎮', option: 'Gaming', label: 'gaming', words: ['gaming', 'gamer', 'game ', 'games ', 'esport', 'anime', 'chess'] },
  trips: { icon: '🧳', option: 'Trips', label: 'trips', words: ['trip', 'travel', 'hiking', 'camping', 'adventure', 'tourism'] },
  events: {
    icon: '🎪',
    option: 'Events',
    label: 'running events',
    words: ['usher', 'crowd', 'organizer', 'organiser', 'organizing', 'organising', 'event planning', 'event management']
  },
  leadership: { icon: '🧭', option: 'Leadership', label: 'leadership', words: ['leader', 'innovation', 'initiative', 'management'] },
  international: {
    icon: '🌍',
    option: 'Cultures',
    label: 'international culture',
    words: ['international', 'exchange', 'global', 'cultur', 'cross cultur', 'language', 'abroad']
  }
};

const QUESTIONS = [
  {
    id: 'q2',
    text: 'Pick a weekend plan',
    options: [
      ['🧩', 'Hackathon', { tech: 2 }],
      ['🎤', 'Workshop', { media: 1, business: 1 }],
      ['🌱', 'Volunteering', { community: 2 }],
      ['🎬', 'Live show', { performance: 2 }],
      ['🕹️', 'Game night', { games: 2 }],
      ['⚽', 'Workout', { sports: 2 }],
      ['🧳', 'Trip', { trips: 2 }],
      ['🖍️', 'Drawing', { art: 2 }]
    ]
  },
  {
    id: 'q3',
    text: 'Which skill do you want?',
    options: [
      ['⌨️', 'Coding', { tech: 2 }],
      ['🗣️', 'Speaking', { debate: 2, leadership: 1 }],
      ['✏️', 'Design', { art: 2 }],
      ['🧭', 'Leading', { leadership: 2, business: 1 }],
      ['📖', 'Storytelling', { media: 2, performance: 1 }],
      ['🏋️', 'Fitness', { sports: 2 }]
    ]
  },
  {
    id: 'q4',
    text: 'In a team, you are the…',
    options: [
      ['📋', 'Planner', { leadership: 1, events: 2 }],
      ['💡', 'Creative', { art: 1, media: 1 }],
      ['🔧', 'Fixer', { tech: 2 }],
      ['📣', 'Speaker', { debate: 2 }],
      ['💛', 'Helper', { community: 2 }],
      ['⚡', 'Motivator', { sports: 1, performance: 1 }]
    ]
  },
  {
    id: 'q5',
    text: 'What would you read about?',
    options: [
      ['🤖', 'Tech & AI', { tech: 2 }],
      ['📰', 'World news', { debate: 1, international: 1 }],
      ['🩺', 'Health', { health: 2 }],
      ['📈', 'Startups', { business: 2 }],
      ['🎞️', 'Movies', { media: 1, performance: 1 }],
      ['🏅', 'Sports', { sports: 2 }]
    ]
  },
  {
    id: 'q6',
    text: 'Pick an event',
    options: [
      ['🏆', 'Code contest', { tech: 2 }],
      ['🏛️', 'Debate', { debate: 2 }],
      ['❤️', 'Charity', { community: 1, health: 1 }],
      ['🎶', 'Concert', { performance: 2 }],
      ['🎙️', 'TED talk', { media: 2 }],
      ['🏟️', 'Sports day', { sports: 2 }]
    ]
  },
  {
    id: 'q7',
    text: 'How do you like to work?',
    options: [
      ['🎉', 'Big crowds', { performance: 1, debate: 1, events: 2 }],
      ['👥', 'Small team', { tech: 1, art: 1 }],
      ['🔀', 'Both', { leadership: 1 }],
      ['🙋', 'One-to-one', { health: 1, community: 1 }]
    ]
  },
  {
    id: 'q8',
    text: 'Your dream impact',
    options: [
      ['📱', 'Build an app', { tech: 2 }],
      ['⚖️', 'Change minds', { debate: 2 }],
      ['📢', 'Awareness', { health: 1, community: 1 }],
      ['🚀', 'Own business', { business: 2 }],
      ['😄', 'Entertain', { performance: 1, games: 1 }],
      ['🖼️', 'Make art', { art: 2 }],
      ['💪', 'Get fit', { sports: 2 }]
    ]
  },
  {
    id: 'q9',
    text: 'Other cultures & travel?',
    options: [
      ['✈️', 'Love it', { international: 2, trips: 1 }],
      ['🙂', 'Sometimes', { international: 1 }],
      ['🏠', 'Not really', {}]
    ]
  }
].map(q => ({ ...q, options: q.options.map(([icon, label, tags], i) => ({ id: q.id + String.fromCharCode(97 + i), icon, label, tags })) }));

const normalize = text =>
  ' ' +
  String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9؀-ۿ]+/g, ' ')
    .trim() +
  ' ';
const details = text => normalize(text).replaceAll(' misr international university ', ' ');
const isOpen = club => Boolean(club) && club.status !== 'closed';

// A club no known word describes is an interest of its own, named after its category.
function ownInterest(club) {
  const category = String(club.category || '')
    .split(',')[0]
    .trim();
  const option = (/^other$/i.test(category) ? '' : category) || String(club.name || '').trim();
  return { tag: 'own:' + normalize(option).trim(), option, label: option };
}

// How strongly a club relates to each interest: what it calls itself counts more than its long description.
function clubProfile(club) {
  const main = details([club.name, club.category].join(' | ')),
    tagline = details(club.tagline),
    description = details(club.description);
  const profile = {};
  for (const [tag, { words }] of Object.entries(TAGS)) {
    let score = 0;
    for (const word of words)
      score += (main.includes(' ' + word) ? 3 : 0) + (tagline.includes(' ' + word) ? 2 : 0) + (description.includes(' ' + word) ? 1 : 0);
    if (score) profile[tag] = Math.min(score, 6);
  }
  if (!Object.keys(profile).length) profile[ownInterest(club).tag] = 6;
  return profile;
}

// Every interest the open clubs have, in a fixed order; all of them while the clubs are unknown.
function interests(clubs) {
  const open = (clubs || []).filter(isOpen),
    found = new Set(),
    own = new Map();
  for (const club of open)
    for (const tag of Object.keys(clubProfile(club))) {
      found.add(tag);
      if (!TAGS[tag]) own.set(tag, { tag, icon: '✨', ...ownInterest(club) });
    }
  return [
    ...Object.entries(TAGS)
      .filter(([tag]) => !open.length || found.has(tag))
      .map(([tag, value]) => ({ tag, ...value })),
    ...own.values()
  ];
}

function userTags(answers) {
  const tags = {};
  const first = String(answers.q1 || '');
  // No other question speaks of an interest only one club has, so it weighs more.
  if (first.startsWith('q1-')) tags[first.slice(3)] = first.startsWith('q1-own:') ? 20 : 8;
  for (const q of QUESTIONS) {
    const option = q.options.find(o => o.id === answers[q.id]);
    if (option) for (const [tag, value] of Object.entries(option.tags)) tags[tag] = (tags[tag] || 0) + value;
  }
  return tags;
}

// Equal clubs take turns: the order depends on the answers, so no club is always first, and the server and the browser agree.
const turn = (club, answers) => {
  let hash = 0;
  for (const letter of QUESTIONS.map(q => answers[q.id]).join() + club.id) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  return Math.imul(hash ^ (hash >>> 15), 2246822519) >>> 0;
};

// Top clubs for these answers; closed clubs are left out. The club picked in the last question comes first.
function recommend(clubs, answers, count = 3) {
  const tags = userTags(answers),
    picked = String(answers.q10 || '').replace('q10-', '');
  const rows = (clubs || [])
    .filter(isOpen)
    .map(club => {
      const profile = clubProfile(club),
        size = Math.hypot(...Object.values(profile));
      const reasons = Object.entries(tags)
        .filter(([tag]) => profile[tag])
        .map(([tag, weight]) => [tag, (weight * profile[tag]) / size])
        .sort((a, b) => b[1] - a[1]);
      const isPicked = picked !== '' && String(club.id) === picked;
      return {
        club,
        isPicked,
        score: reasons.reduce((sum, [, value]) => sum + value, 0),
        reasons: reasons.length
          ? reasons.slice(0, 2).map(([tag]) => TAGS[tag]?.label || ownInterest(club).label)
          : [ownInterest(club).label]
      };
    })
    .filter(row => row.score > 0 || row.isPicked)
    .sort(
      (a, b) =>
        b.isPicked - a.isPicked ||
        b.score - a.score ||
        turn(b.club, answers) - turn(a.club, answers) ||
        Number(b.club.id) - Number(a.club.id)
    );
  const best = Math.max(...rows.map(row => row.score), 0);
  if (rows[0]?.isPicked) rows[0].score = best || 1;
  const top = rows[0]?.score || 1;
  return rows
    .slice(0, count)
    .map(row => ({ ...row, match: Math.max(40, Math.min(98, Math.round(50 + 48 * Math.pow(row.score / top, 2)))) }));
}

// The clubs of the last question: the best matches so far, and the newest clubs where there is room.
const CHOICES = 6;
function lastQuestion(clubs, answers) {
  const best = recommend(clubs, { ...answers, q10: '' }, CHOICES).map(row => row.club);
  const newest = clubs.filter(club => isOpen(club) && !best.includes(club)).sort((a, b) => Number(b.id) - Number(a.id));
  return {
    id: 'q10',
    text: 'Which club feels like you?',
    options: [...best, ...newest]
      .slice(0, CHOICES)
      .map(club => ({
        id: 'q10-' + club.id,
        label: club.name,
        note: ownInterest(club).option,
        image: club.image || '',
        icon: '✨',
        tags: {}
      }))
  };
}

// Later questions ask about these, so the first one offers them only when they are what a club is mostly about.
const LATER = ['trips', 'events', 'leadership', 'international'];

const COUNT = QUESTIONS.length + 2;
function quizQuestions(clubs, answers = {}) {
  const open = (clubs || []).filter(isOpen),
    all = interests(open),
    known = new Set(all.map(item => item.tag));
  const mainly = new Set(
    open
      .map(club => {
        const profile = Object.entries(clubProfile(club)),
          most = Math.max(...profile.map(([, value]) => value));
        return profile.filter(([, value]) => value === most).map(([tag]) => tag);
      })
      .filter(tags => tags.every(tag => LATER.includes(tag)))
      .flat()
  );
  return [
    {
      id: 'q1',
      text: 'What do you enjoy most?',
      options: all
        .filter(({ tag }) => !LATER.includes(tag) || mainly.has(tag))
        .map(({ tag, icon, option }) => ({ id: 'q1-' + tag, icon, label: option, tags: { [tag]: 8 } }))
    },
    ...QUESTIONS.map(q => {
      const options = q.options.filter(({ tags }) => !Object.keys(tags).length || Object.keys(tags).some(tag => known.has(tag)));
      return options.length > 1 ? { ...q, options } : q;
    }),
    lastQuestion(open, answers)
  ];
}

// The server checks with its own list of clubs, which can be a moment newer than the one the student saw.
const validAnswers = (answers, clubs) =>
  Boolean(answers) &&
  typeof answers === 'object' &&
  [...Object.keys(TAGS), ...interests(clubs).map(item => item.tag)].some(tag => answers.q1 === 'q1-' + tag) &&
  QUESTIONS.every(q => q.options.some(o => o.id === answers[q.id])) &&
  (clubs || []).some(club => answers.q10 === 'q10-' + club.id);

export { TAGS, QUESTIONS, COUNT, clubProfile, userTags, recommend, validAnswers, quizQuestions };
