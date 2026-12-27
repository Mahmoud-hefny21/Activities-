// The Graduate model for tests of places that ask whether someone graduated: only these addresses did.
const graduatesOf = (...emails) => ({
  find: ({ email }) => ({
    select() {
      return this;
    },
    session() {
      return this;
    },
    lean: async () => emails.filter(item => email.$in.includes(item)).map(item => ({ email: item }))
  })
});
module.exports = { graduatesOf };
