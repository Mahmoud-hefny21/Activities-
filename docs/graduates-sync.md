# Graduates: from the university's system to MIU Activities

When the university's system graduates a student (closes the student portal and opens Alumni), it sends one request to MIU
Activities. The site then does by itself what staff do on the Graduate Students page: the student leaves their clubs, loses
their club roles, their waiting applications and coming attendance tasks close, and they cannot join a club again.
Their account, history and attendance stay. The Admin, PR or Dean can still undo it, and issue the certificate.

## Turn it on

1. Make a key: `openssl rand -hex 32`.
2. Save it as the secret pipeline variable `GRADUATES_SYNC_KEY` and run the pipeline. Without it the address answers 503.
3. Give the same key to the team of the university's system. Never put it in a web page or in git.

## The request

```bash
curl -X POST https://activities.miuegypt.edu.eg/api/integrations/graduates \
  -H "Authorization: Bearer $GRADUATES_SYNC_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "students": [{ "email": "name2100001@miuegypt.edu.eg", "graduationDate": "2027-07-01" }] }'
```

- `email`: the student's MIU email, the one they sign in with.
- `graduationDate`: optional. It is only used after staff undid a graduation, see `undone_by_staff`.
- 1 to 500 students in one request. For more, send several requests, one after another.
- `"check": true` next to `students` is a trial: it answers what would happen and changes nothing. Start with it.

## The answer

`{ "results": [{ "email": "...", "result": "graduated" }] }`, in the order that was sent.

| Result | Meaning | What to do |
|---|---|---|
| `graduated` | Done now | Nothing |
| `would_graduate` | Trial only | Send without `check` |
| `already_graduated` | Was done before | Nothing |
| `not_found` | Never used MIU Activities | Nothing |
| `undone_by_staff` | Staff undid it as a mistake | Nothing. A `graduationDate` after that day graduates them again |
| `invalid` | Not an email address | Correct it |
| `failed` | Could not be saved | Send that student again |

| Status | Meaning |
|---|---|
| 200 | Everyone was handled |
| 207 | At least one is `failed` |
| 400 | The list is missing, empty or longer than 500 |
| 401 | The key is missing or wrong |
| 503 | The key is not set on the site, or the database is not available: send it again later |

Sending the same student twice is safe. A nightly request with all graduates of the year is a good safety net for a day when
one of the two systems was down.
