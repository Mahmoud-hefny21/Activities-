# MIU Activities

The website of MIU's student clubs: club pages, applications, events with QR attendance, the approval of requests,
staff dashboards, certificates for graduates and the administrator's tools.

Node.js 22, Express and SQL Server on the server; React pages, rendered by the server and continued in the browser.

## Start

```
npm ci
npm start
```

It needs a SQL Server database and a `.env` file first: [docs/local-setup.md](docs/local-setup.md) has every step.
`npm start` also updates the database named in `.env`, so check that name before you run it.

## Where things are

| Folder | What is in it |
| --- | --- |
| `server.js` | Starts the server and connects the modules in `services/`, in order; no route logic of its own |
| `services/` | The rules and routes of each feature, one folder each |
| `database/` | Tables, queries and `migrations/` |
| `client/` | React pages (`views/`), components, styles |
| `public/` | Files the browser loads; `assets/react/` is built |
| `tests/` | Node tests; `tests/react/` for the pages |

## Before a commit

`npm run build:react` after a change in `client/`, then the checks listed in [AGENTS.md](AGENTS.md#checks-all-must-pass-before-every-commit).

## More

- [AGENTS.md](AGENTS.md): the rules of the project and how each feature works
- [docs/database.md](docs/database.md): what every table is for
- [docs/graduates-sync.md](docs/graduates-sync.md): the link with the university's system
- [docs/kubernetes-deployment-plan.md](docs/kubernetes-deployment-plan.md): deployment
