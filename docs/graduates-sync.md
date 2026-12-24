# Graduates: from the university's system to MIU Activities

When the university graduates a student (closes the student portal and opens Alumni), MIU Activities does by itself what staff
do on the Graduate Students page: the student leaves their clubs, loses their club roles, their waiting applications and coming
attendance tasks close, and they cannot join a club again. Their account, history and attendance stay. The Admin, PR or Dean can
still undo it, and issue the certificate.

**Choose one of three ways.** Each is off until its settings are saved as secret pipeline variables and the pipeline runs.
Never put a key or password in a web page, a chat or git.

| Way | Who does the work | When it arrives | Settings |
|---|---|---|---|
| A. Your system sends it to us | One HTTPS request in your graduation step | At once | `GRADUATES_SYNC_KEY` |
| B. We read an address (API) of yours | You give an address that answers with JSON | Within an hour | `GRADUATES_SOURCE_URL`, `GRADUATES_SOURCE_KEY` |
| C. We read a view in your SQL Server | You give a read-only login on one view | Within an hour | `GRADUATES_SQL_HOST`, `GRADUATES_SQL_DATABASE`, `GRADUATES_SQL_USER`, `GRADUATES_SQL_PASSWORD` |

## The fields

Use the names your system has. These are understood, in any letter case and with or without `_`:

| Field | Names | Needed |
|---|---|---|
| Email | `email`, `studentEmail`, `universityEmail`, `miuEmail`, `emailAddress`, `mail`, `upn` | Email or student code |
| Student code | `studentCode`, `studentId`, `universityId`, `miuId`, `studentNumber`, `studentNo`, `code` | Used when the email is not known here |
| Status | `status`, `academicStatus`, `studentStatus`, `enrollmentStatus`, `isGraduated`, `graduated`, `isAlumni` | In B and C |
| Graduation date | `graduationDate`, `graduatedAt`, `graduatedOn`, `dateOfGraduation` | Optional, see `undone_by_staff` |

Graduates are the ones whose status is exactly `Graduated`, `Graduate`, `Alumni`, `Alumnus`, `Alumna`, `true`, `1`, `Yes`, `خريج` or `متخرج`. Any other
status changes nothing. Tell us if yours is another word.

## A. You send it

Make the key with `openssl rand -hex 32`.

```bash
curl -X POST https://activities.miuegypt.edu.eg/api/integrations/graduates \
  -H "Authorization: Bearer $GRADUATES_SYNC_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "students": [{ "email": "name2100001@miuegypt.edu.eg" }] }'
```

- The key may also be in the header `X-Api-Key`.
- One student, or a list of up to 500. For more, send several requests, one after another.
- `"check": true` next to `students` is a trial: it answers what would happen and changes nothing. Start with it.

The answer is `{ "results": [{ "email": "...", "result": "graduated" }] }`, in the order that was sent.

| Result | Meaning | What to do |
|---|---|---|
| `graduated` | Done now | Nothing |
| `would_graduate` | Trial only | Send without `check` |
| `already_graduated` | Was done before | Nothing |
| `not_a_graduate` | The status says something else | Nothing |
| `not_found` | Never used MIU Activities | Nothing |
| `undone_by_staff` | Staff undid it as a mistake | Nothing. A graduation date after that day graduates them again |
| `invalid` | No email or student code | Correct it |
| `failed` | Could not be saved | Send that student again |

Status codes: 200 everyone was handled, 207 at least one `failed`, 400 the list is missing or too long, 401 the key is wrong,
503 the key is not set here or the database is not available (send it again later). Sending a student twice is safe.

## B. We read your address

It answers `GET` with JSON: a list of students, also inside an object like `{ "data": [...] }`, all in one answer (no pages).
The key is sent as `Authorization: Bearer <key>`; for another header set its name in `GRADUATES_SOURCE_HEADER`.
If the address returns only graduates, without a status, set `GRADUATES_SOURCE_ONLY_GRADUATES` to `true`.

## C. We read your view

The default name is `activities.vw_Student` (section 8.3 of `kubernetes-deployment-plan.md`); set another in `GRADUATES_SQL_VIEW`.
Only the columns of the table above are read. For a server with a self-signed certificate set
`GRADUATES_SQL_ACCEPT_UNVERIFIED_CERTIFICATE` to `true`; for another port, `GRADUATES_SQL_PORT`. A view that holds only
graduates needs `GRADUATES_SOURCE_ONLY_GRADUATES` as in B.

```sql
CREATE LOGIN [miu_activities_reader] WITH PASSWORD = '<strong password>';
CREATE USER  [miu_activities_reader] FOR LOGIN [miu_activities_reader];
GRANT SELECT ON [activities].[vw_Student] TO [miu_activities_reader];
```

In B and C, when more than half of the students here (and more than 20) would graduate at once, nothing is changed and the
server log says so: it is usually a wrong column. If it is right, send that list once with A.
