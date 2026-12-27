// "Dear <name>," for the person an email goes to. Staff accounts have no name of their own: it is on the same person's
// student account, or in the officers of a club. Unknown: undefined, and the email's own general greeting is used.
const createEmailGreeting =
  ({ StudentAccount, Club }) =>
  async email => {
    try {
      const address = String(email || '')
        .trim()
        .toLowerCase();
      const student = await StudentAccount.findOne({ email: address }).select('name').lean();
      const officer =
        !student?.name &&
        (await Club.find({}).select('officers').lean())
          .flatMap(club => Object.values(club.officers || {}))
          .find(
            person =>
              person?.name &&
              String(person.email || '')
                .trim()
                .toLowerCase() === address
          );
      const name = String(student?.name || officer?.name || '')
        .replace(/\s+/g, ' ')
        .trim();
      return name ? `Dear ${name},` : undefined;
    } catch (error) {
      console.error('Email greeting failed:', error.name);
      return undefined;
    } // the email matters more than the name
  };
// The writer of a message already greets in their own words.
const greetsAlready = message => new RegExp(require('./email-words.json').greetsAlready, 'i').test(message);

module.exports = { createEmailGreeting, greetsAlready };
