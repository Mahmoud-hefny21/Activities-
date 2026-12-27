// The clubs' own words with their grammar, spelling and punctuation corrected; what they say is the same.
// Two were about another club and say the right thing now: what ACPC asks for (programming, not healthcare) and the full name of CDC (a dental charity club, not career development).
// Asked for by the owner on 2026-12-25. Part of fix-club-data.cjs, also with --auto. Only the exact old text is replaced: one that someone wrote since stays.
// Runs after fix-taglines.cjs, so some old taglines here are the ones it wrote.
const TEXTS = {
  Utopia: { description: ['Ushering and crowd controlling', 'Ushering and crowd control.'] },
  'MIU-MUNAL': { category: ['Public Speaking,Leadership,Community Development,', 'Public Speaking, Leadership, Community Development'] },
  CDC: {
    committee: ['Career Development Club', 'CDC Club'],
    category: ['Charitable, dental focused club', 'Charitable, Dental-Focused Club']
  },
  DIMAS: {
    category: ['Awareness, medical, drug information', 'Awareness, Medical, Drug Information'],
    description: ['Awareness and Charity', 'A student club for medical awareness, drug information, and charity.']
  },
  'IEEE MIU SB': { description: ['Technical Club', 'A technical student club for engineering and technology.'] },
  ACPC: {
    tagline: ['Problem solving and competitive programming', 'Empowering minds through coding, competition, and collaboration.'],
    requirements: [
      'Passion for healthcare, teamwork, communication skills, responsibility, commitment, leadership, and willingness to learn.',
      'Passion for programming, teamwork, communication skills, responsibility, commitment, leadership, and willingness to learn.'
    ]
  },
  Tuners: {
    committee: ['Tunners Club', 'Tuners Club'],
    tagline: ['MIU Official Music Club', 'MIU’s official music club'],
    description: ['Official music club in MIU', 'The official music club at MIU.'],
    requirements: [
      'Passion for Music, MIU Student, Commitment, Teamwork, Creativity, Respect, Discipline, Collaboration, Performance, Communication, Dedication, Positive Attitude.',
      'Being an MIU student, passion for music, commitment, teamwork, creativity, respect, discipline, collaboration, performance, communication, dedication, and a positive attitude.'
    ]
  },
  'MIU Theatre': {
    committee: ['Theater Club', 'Theatre Club'],
    description: ['MIU’s official theatre club', 'MIU’s official theatre club.']
  },
  MSP: {
    category: ['Software , AI , Cybersecurity', 'Software, AI, Cybersecurity'],
    tagline: ['Tech skills, workshops and real projects', 'Tech skills, workshops, and real projects']
  },
  'Gamers Legacy': {
    description: [
      'What we do We organize gaming events indoor and outdoor the university in order to spread the gaming industry. Also, we introduce the students to the game development field through our AC sessions to teach them how to create their own games!',
      'What we do\nWe organize gaming events inside and outside the university to promote the gaming industry.\n\nWe also introduce students to game development through our AC sessions, which teach them how to create their own games!'
    ]
  },
  PACE: {
    category: ['Sports activity club', 'Sports Activity Club'],
    tagline: ['Sports activity club', 'Bringing students together through sports, fitness, and teamwork']
  },
  Rawi: {
    category: ['Official club for trips', 'Official Trips Club'],
    tagline: ['Trips club', 'MIU’s official trips club'],
    description: ['Trips club', 'The official student club for trips at MIU.']
  },
  Elwarshä: {
    description: [
      'Elwarsha is an art club at Misr International University that aims to inspire art lovers, enrich their creativity, and empower them to use art to impact their lives and the lives of others positively. Providing a supportive and inclusive environment for university artists to develop their skills, explore techniques, and collaborate on creative projects.',
      'Elwarshä is an art club at Misr International University that aims to inspire art lovers, enrich their creativity, and empower them to use art to make a positive impact on their own lives and the lives of others.\n\nIt provides a supportive and inclusive environment for university artists to develop their skills, explore techniques, and collaborate on creative projects.'
    ]
  },
  'The Jewellery Makers': {
    committee: ['The Jewellery makers', 'The Jewellery Makers'],
    category: ['Artistic , creative ,handmade', 'Artistic, Creative, Handmade'],
    tagline: ['Jewelry making, handmade crafts and artistic expression', 'Jewellery making, handmade crafts, and artistic expression'],
    description: [
      'A creative student community that brings together art enthusiasts to explore jewelry making, handmade crafts, and artistic expression through workshops, collaborations, and creative experiences.',
      'A creative student community that brings together art enthusiasts to explore jewellery making, handmade crafts, and artistic expression through workshops, collaborations, and creative experiences.'
    ]
  },
  ActiveX: {
    description: [
      'A student club that organizes sports events and mainly training sessions in most sports for retired athletes.',
      'A student club that organizes sports events and, mainly, training sessions in most sports for retired athletes.'
    ]
  },
  Entity: {
    category: ['Charity , Human Development', 'Charity, Human Development'],
    tagline: ['Charity work, education and awareness', 'Charity work, education, and awareness'],
    description: [
      'It’s a Non-Profit student activity that has an educational aim, sustainable social solidarity through charity work for homeless people, and behavioral awareness to develop the youth’s moral.',
      'A non-profit student activity with an educational aim: sustainable social solidarity through charity work for homeless people, and behavioral awareness to develop young people’s morals.'
    ]
  },
  Ventures: {
    tagline: ['Marketing and Business workshops for Business students', 'Marketing and business workshops for business students'],
    description: ['Marketing workshops for Business Students', 'Marketing workshops for business students.']
  },
  ASCC: {
    category: ['Awareness / service / charity club', 'Awareness / Service / Charity Club'],
    tagline: ['Charity club', 'Awareness, service, and charity'],
    description: ['Charity club', 'A student club for awareness, service, and charity.']
  },
  AIESEC: {
    category: ['Cross culture exchange', 'Cross-Cultural Exchange'],
    description: [
      'AIESEC is a global, independent, non-partisan, not-for-profit youth-run organization that provides young people with leadership development through cross-cultural internships and volunteer exchange experiences across the globe in collaboration with like-minded partners.',
      'AIESEC is a global, independent, non-partisan, not-for-profit, youth-run organization that provides young people with leadership development through cross-cultural internships and volunteer exchange experiences across the globe, in collaboration with like-minded partners.'
    ]
  },
  'Kinetic Ground': {
    description: [
      'Promoting holistic well-being through positive psychology, mindful movement, and engaging community experiences. We create a space for students to reconnect with themselves, build resilience, foster meaningful connections, and develop healthier habits for a more balanced and fulfilling university life.',
      'Kinetic Ground promotes holistic well-being through positive psychology, mindful movement, and engaging community experiences. We create a space for students to reconnect with themselves, build resilience, foster meaningful connections, and develop healthier habits for a more balanced and fulfilling university life.'
    ]
  },
  'Sketch Hub': {
    committee: ['Sketch hub', 'Sketch Hub'],
    tagline: [
      'Sketching Club is a creative space where we explore the art of drawing using graphite pencils and charcoal.',
      'Exploring the art of drawing with graphite pencils and charcoal'
    ],
    description: [
      'Sketching Club is a creative space where we explore the art of drawing using graphite pencils and charcoal.',
      'Sketch Hub is a creative space where we explore the art of drawing using graphite pencils and charcoal.'
    ]
  },
  'MIU Choir': {
    category: ['Old musical style', 'Old Musical Style'],
    tagline: ['Musical club', 'A musical club in the old style'],
    description: ['Musical club', 'A student musical club for the old musical style.']
  }
};
const same = value =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim();

async function fixTexts({ Club, session }) {
  const fixed = [];
  for (const club of await Club.find({}).select('id name committee category tagline description requirements').session(session).lean()) {
    const better = Object.fromEntries(
      Object.entries(TEXTS[same(club.name)] || {})
        .filter(([field, [old]]) => same(club[field]) === old)
        .map(([field, [, text]]) => [field, text])
    );
    if (!Object.keys(better).length) continue;
    await Club.updateOne({ id: club.id }, { $set: better }, { session });
    fixed.push(`${club.name}: corrected ${Object.keys(better).join(', ')}`);
  }
  return { fixed, ask: [] };
}

module.exports = { TEXTS, fixTexts };
