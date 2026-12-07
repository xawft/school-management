# Authentication

All staff, parent and student accounts share one authentication system backed by the `users`, `auth_sessions`, `login_attempts` and `password_requests` tables.

## How it works

- **Login identifier**: students log in with their registration number, parents with their registered login identifier, staff with their account identifier. All resolve to a single `users` row.
- **Passwords**: hashed with bcrypt (never stored or logged in plain text). New accounts carry `mustChangePassword` until the user changes it.
- **Sessions**: refresh-token rotation with reuse detection. Each login creates an `auth_sessions` row in a session "family"; a refresh rotates the token and revokes the old one. Reusing a revoked token revokes the whole family.
- **Lockout**: repeated failed logins increment `failedAttempts` and lock the account temporarily (`lockedUntil`). Every attempt is recorded in `login_attempts`.
- **Cookies**: refresh tokens are issued as HTTP-only, Secure, SameSite=Lax cookies; access tokens are short-lived JWTs.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/auth/login` | none | Log in; sets refresh cookie, returns access token + user |
| POST | `/api/v1/auth/logout` | cookie/session | Revokes the current session |
| POST | `/api/v1/auth/refresh` | cookie | Rotates the refresh token, returns a new access token |
| GET | `/api/v1/auth/me` | bearer | Current user, roles and permissions |
| GET | `/api/v1/auth/sessions` | bearer | Lists the caller's active sessions |
| DELETE | `/api/v1/auth/sessions/:sessionId` | bearer | Revokes one session |
| POST | `/api/v1/auth/change-password` | bearer | Changes password (requires current password) |
| POST | `/api/v1/auth/forgot-password` | none | Submits an admin-mediated recovery request (parents) |
| POST | `/api/v1/auth/reset-password` | none | Explicit error: self-service reset links are not used |
| POST | `/api/v1/auth/verify-reset-token` | none | Explicit error: no reset tokens are issued |
| POST | `/api/v1/auth/switch-role` | bearer | Switches the user's active role among their assigned roles |

## Password recovery workflow

There are no email reset links or reset tokens by design.

1. A parent submits `POST /api/v1/auth/forgot-password` with their identifier (and optionally a child's registration number). The response is identical whether or not the account exists, so account existence is never revealed.
2. Staff and students are told to contact the administrator.
3. An administrator lists pending requests (`GET /api/v1/auth/password-requests`) and approves or rejects each one (`POST /api/v1/auth/password-requests/:id`).
4. On approval the system sets a one-time temporary password (generated server-side, or provided by the admin), forces a password change at next login, and revokes all of the user's existing sessions. The temporary password is returned once to the administering admin and is never emailed or stored in plain text.
