const test = require('node:test');
const assert = require('node:assert/strict');
const { decidedName, oneName, planSpellings, standardMajor, tidyPerson, checkStaff } = require('../changed database script/fix-club-data.cjs');

test('the data script joins only two spellings of the same committee name, and asks about the rest', () => {
  const plan = (people, used = []) => { const { rename, ask } = planSpellings(new Map(Object.entries(people)), new Set(used)); return [Object.fromEntries(rename), ask]; };
  assert.deepEqual(plan({ AC: 32, 'A.C': 1, PR: 4, General: 3, general: 1, '': 2 }), [{ 'A.C': 'AC' }, []]);
  assert.deepEqual(plan({ 'H.R': 1, HR: 1 }), [{ 'H.R': 'HR' }, []]);
  // The name a head or the club's settings use wins, however few people have it; two used names are never joined.
  assert.deepEqual(plan({ 'Creative design': 9, 'Creative & Design': 1 }, ['Creative & Design']), [{ 'Creative design': 'Creative & Design' }, []]);
  assert.deepEqual(plan({ AC: 5, 'A.C': 1 }, ['AC', 'A.C'])[0], {});
  // Same initials is not the same name.
  assert.deepEqual(plan({ PR: 1, 'Psychology & Research': 1 }), [{}, [['PR', 'Psychology & Research']]]);
});

test('the data script joins the committees the owner decided, only in their own club', () => {
  assert.equal(decidedName('DIMAS', 'DI'), 'Drug information');
  assert.equal(decidedName('DIMAS', 'drug info '), 'Drug information');
  assert.equal(decidedName('Kinetic Ground', 'PR'), 'Psychology & Research');
  assert.deepEqual([decidedName('DIMAS', 'PR'), decidedName('MIU-MUNAL', 'PR'), decidedName('Kinetic Ground', 'Psychology & Research')], ['', '', '']);
});

test('the data script writes majors like the site and leaves unclear ones', () => {
  for (const [typed, name] of [['2023-Pharmacy', 'Faculty of Pharmacy'], ['BI', 'Department of Business Intelligence'], ['(2023-Business Administration)', 'Faculty of Business Administration and International Trade'],
    ['Alsun 2 year', 'Faculty of Al-Alsun'], ['24/dentistry', 'Faculty of Oral and Dental Medicine'], ['Faculty of Pharmacy', 'Faculty of Pharmacy'], ['2024 - Architecture', '2024 - Architecture'], ['', '']]) assert.equal(standardMajor(typed), name, typed);
});

test('the data script follows the MIU email for the ID and fills only what is missing', () => {
  const person = { email: 'a2599999@miuegypt.edu.eg', universityId: '2025/99998', major: '', phone: '010' };
  assert.deepEqual(tidyPerson(person, { major: 'Faculty of Pharmacy', phone: '011' }), { universityId: '2025/99999', major: 'Faculty of Pharmacy' });
  assert.deepEqual(tidyPerson({ email: 'staff@miuegypt.edu.eg', universityId: '', major: 'Faculty of Pharmacy', phone: '' }), {});
});

test('the data script lists staff roles that lead nowhere and clubs without a Faculty Advisor', () => {
  const role = (name, clubId, extra) => ({ role: name, clubId, assignedClubIds: [], committee: '', ...extra });
  const ask = checkStaff([{ email: 'a@miuegypt.edu.eg', roleAssignments: [role('head', 1), role('supervisor', 1, { assignedClubIds: [1] })] }, { email: 'b@gmail.com', roleAssignments: [role('president', 9)] }],
    [{ id: 1, name: 'One' }, { id: 2, name: 'Two' }, { id: 3, name: 'Old', archivedAt: new Date() }]);
  assert.deepEqual(ask, ['a@miuegypt.edu.eg: head without a committee', 'b@gmail.com is not an MIU email', 'b@gmail.com: president of a club that does not exist (9)', 'Two has no Faculty Advisor']);
});

test('the data script gives a person one full name, and asks when it may be two people', () => {
  const name = (...names) => oneName(names, 'someone2599999@miuegypt.edu.eg');
  assert.deepEqual(name('Mona Mohamed', 'Mona Mohammed Tarek'), { name: 'Mona Mohamed Tarek' });
  assert.deepEqual(name('Mona Adel Samir', 'Mona Adel'), { name: 'Mona Adel Samir' });
  assert.deepEqual(name('Mona Emadeldin Adel', 'Mona Emad Eldin Adel'), { name: 'Mona Emadeldin Adel' });
  assert.deepEqual(name('Mona (Momo) Adel', 'Mona Adel'), { name: 'Mona Adel' });
  assert.deepEqual(name('Someone2599999', 'Mona Adel'), { name: 'Mona Adel' });
  assert.deepEqual(name('Mona', 'Mona Adel'), { name: 'Mona Adel' });
  assert.ok(name('Mona Adel', 'Mona Samir').ask);
  assert.ok(name('Mona Adel', 'Karim Adel').ask);
  assert.deepEqual(name('Someone2599999'), {});
});

test('the automatic data script only edits: it has no command that deletes saved data', () => {
  const read = file => require('node:fs').readFileSync(require('node:path').join(__dirname, '../changed database script', file), 'utf8');
  for (const file of ['fix-club-data.cjs', 'database-structure.cjs']) assert.doesNotMatch(read(file), /\b(deleteOne|deleteMany|findOneAndDelete|splice|removeHead|removeVicePresident|DELETE|TRUNCATE|DROP)\b/, file);
  assert.doesNotMatch(read('fix-club-data.cmd'), /remove-ui-test-content/);
});
