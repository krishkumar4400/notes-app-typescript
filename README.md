# Notes app

## Backend authentication

The backend exposes a bearer-token authentication API. Access tokens are short-lived
(15 minutes); refresh tokens are random, rotated on every refresh, stored only as
SHA-256 hashes in PostgreSQL, and sent in an `HttpOnly`, `SameSite=Strict` cookie.
Refresh sessions have a fixed 30-day lifetime. The access-token middleware checks
the session in the database, so logout revokes the current access token immediately.

### Configuration and setup

From `backend/`, copy `.env.example` to `.env` and set:

- `DATABASE_URL` to the PostgreSQL connection string.
- `JWT_SECRET` to a unique random value of at least 32 bytes.
- `APP_ORIGIN` to the exact frontend origin (including scheme and port). Production
  requires HTTPS. The browser API uses credentialed CORS and rejects mismatched
  `Origin` headers.

Run `npm run db:migrate` to apply the committed Drizzle migrations, then run
`npm run dev`. Use `npm run build` for a production build and `npm start` to run
it. Do not expose `.env` or commit production secrets.

### Authentication endpoints

All endpoints are under `/api/auth`. JSON request bodies are limited to 16 KB.

| Method and path | Authentication | Behavior |
| --- | --- | --- |
| `POST /register` | None | Creates an account and session. Requires `name`, `email`, and a 12-72 byte password. Returns `user` and a bearer `accessToken`. |
| `POST /login` | None | Authenticates with `email` and `password`; returns the same token shape. Invalid credentials use a generic response. |
| `POST /refresh` | Refresh cookie | Rotates the refresh token and returns a new short-lived access token. |
| `POST /logout` | Bearer access token | Revokes the current session immediately and clears the refresh cookie. |
| `GET /me` | Bearer access token | Returns the authenticated user's public profile. |

Send access tokens using `Authorization: Bearer <accessToken>`. Keep them in
memory in browser clients rather than persistent browser storage. Browser refresh
requests must include credentials. Authentication endpoints are rate-limited per
client IP using the in-process store (10 register/login attempts and 60 refresh
attempts per 15 minutes); `/me` and logout are not covered by those limits.
Deployments with multiple backend instances should configure a shared rate-limit
store. Periodically remove expired rows with
`DELETE FROM auth_sessions WHERE "expiresAt" < now()`.
