// Clubs whose short sentence (tagline) was about something else, or was the description cut off in the middle of a word.
// Asked for by the owner on 2026-12-25. Part of fix-club-data.cjs, also with --auto. Only the exact old text is replaced: a sentence that someone wrote since stays.
const TAGLINES = [
  ['ACPC', 'Empowering pharmacists through learning, leadership, and community impact.', 'Problem solving and competitive programming'],
  ['CDC', 'Career skills and professional growth', 'Dental care and charity for people in need'],
  ['DIMAS', 'Media production and creative content', 'Medical and drug awareness'],
  ['MSP', 'Campus events and student community', 'Tech skills, workshops and real projects'],
  [
    'Elwarshä',
    'Elwarsha is an art club that inspires creativity through workshops and creative activities, while empowering students to use art to positive',
    'Inspiring creativity through art workshops and activities'
  ],
  [
    'The Jewellery Makers',
    'About Our Jewellery Club Our Jewellery Club is a creative community where art, craftsmanship, and self-expression come together. We aim to',
    'Jewelry making, handmade crafts and artistic expression'
  ],
  [
    'ActiveX',
    'Active X is MIU’s comeback athlete academy, built for students who were serious athletes before lectures and deadlines took over. We offer d',
    'Sports events and training for athletes making a comeback'
  ],
  [
    'Entity',
    'It’s a Non-Profit student activity that has an educational aim, sustainable social solidarity through charity work for homeless people, and',
    'Charity work, education and awareness'
  ],
  [
    'AIESEC',
    'AIESEC is a global, independent, non-partisan, not-for-profit youth-run organization that provides young people with leadership development',
    'Leadership through internships and volunteering abroad'
  ],
  [
    'Kinetic Ground',
    'Promoting holistic well-being through positive psychology, mindful movement, and engaging community experiences. We create a space for stude',
    'Well-being through positive psychology and mindful movement'
  ]
];
const same = value =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim();

async function fixTaglines({ Club, session }) {
  const fixed = [];
  for (const { id, name, tagline } of await Club.find({}).select('id name tagline').session(session).lean()) {
    const better = TAGLINES.find(([club, old]) => club === same(name) && old === same(tagline))?.[2];
    if (!better) continue;
    await Club.updateOne({ id }, { $set: { tagline: better } }, { session });
    fixed.push(`${name}: the tagline is "${better}" now`);
  }
  return { fixed, ask: [] };
}

module.exports = { TAGLINES, fixTaglines };
