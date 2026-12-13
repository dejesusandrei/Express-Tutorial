# Security review and runbook

Review date: December 2026. Scope: the Express + TypeScript + PostgreSQL API.
Standard used: **OWASP Top 10:2025**.

This is a LIVING document. When you fix or accept a risk, change this file in the
same commit. Every "Done" points to the code and the test that protects it.

Status: **Done** (fixed and tested), **Partial** (fixed, with a known gap),
**Open** (not fixed yet).

---

## 1. OWASP Top 10:2025, checked against this project

### A01 Broken Access Control (now also includes SSRF) : Done

| Check | Evidence |
|---|---|
| Every task query filters by `owner_id` (no IDOR) | `task.repository.ts`, `tasks.security.test.ts` |
| Someone else's task answers 404, not 403 (existence not revealed) | `tasks.security.test.ts` |
| The owner always comes from the token, never from the body | `tasks.security.test.ts` |
| Admin-only routes use `requireRole("admin")` | `user.route.ts`, `usersSecurity.test.ts` |
| An admin cannot delete their own account | `user.service.ts`, `securityReview.test.ts` |
| A deleted user's token stops working at once | `securityReview.test.ts` |
| SSRF: the only outbound requests go to fixed provider URLs; no user-supplied URL is ever fetched | `email.transport.ts` |

Keep it that way: **never** `fetch()` an address that a user typed.

### A02 Security Misconfiguration : Partial

| Check | Status |
|---|---|
| `helmet`, no `X-Powered-By`, strict CSP (relaxed only on `/api/docs`) | Done (`docs.test.ts`) |
| CORS allows one origin, normalized | Done |
| Environment validated at startup, secrets have no default | Done (`parseEnv.ts`, `env.test.ts`) |
| API docs OFF in production by default | Done |
| Request body limit (10 kB), pagination limits | Done (`pagination.schema.ts`) |
| Unknown routes use the standard error shape | Done (`notFound.ts`) |
| `TRUST_PROXY` has the right value on the host | **Open**: verify with the IP DEBUG steps. Logs showed `10.x` addresses |
| Database connection encrypted (`DB_SSL`) | **Open**: confirm in production |

### A03 Software Supply Chain Failures : Partial

| Check | Status |
|---|---|
| `package-lock.json` committed, `npm ci` in CI and on the host | Done |
| `npm audit --omit=dev --audit-level=high` in CI | Done |
| Dependabot for npm and GitHub Actions | Done (`.github/dependabot.yml`) |
| Actions pinned by version tag | Partial: a tag can be moved. Pinning by commit SHA is stricter |
| Review each new dependency before adding it | Open (a habit, not a tool): check maintainers, downloads, last update |

### A04 Cryptographic Failures : Partial

| Check | Status |
|---|---|
| Passwords hashed with argon2 | Done |
| Refresh, reset, and verification tokens: 32 random bytes, only the SHA-256 hash is stored | Done (`secureToken.ts`) |
| JWT: HS256 pinned, issuer and audience checked, secret of 32+ characters | Done (`jwt.test.ts`) |
| HTTPS and HSTS | Done at the host; HSTS by helmet |
| Rotating `JWT_SECRET` logs everybody out | Accepted. Plan: support two secrets for a short time if it ever matters |

### A05 Injection : Done

| Check | Evidence |
|---|---|
| Every query is parameterized (`$1`, `$2`); user input never goes into SQL text | Repositories |
| The only values placed in SQL text are constants written in the code (`PUBLIC_COLUMNS`) | `user.repository.ts`, `task.repository.ts` |
| Input validated by zod; unknown fields dropped (no mass assignment) | Schemas, tests |
| HTML in emails is escaped; line breaks refused in recipient and subject | `email.templates.test.ts`, `email.transport.test.ts` |

Rule for the future: a column name or sort direction from a user can NOT be a
parameter. Use an allow-list (`{ created_at: "created_at" }`), never string
concatenation.

### A06 Insecure Design : Partial

| Check | Status |
|---|---|
| Password reset: single-use, expires, newest link only, ends all sessions | Done |
| Forgot-password and resend-verification answer the same for any email | Done |
| Login: rate limit per IP AND lockout per account; the same error for every failure | Done |
| Refresh token rotation with reuse detection | Done |
| **Register reveals which emails exist** (409 EMAIL_ALREADY_EXISTS) | **Open**. See section 2 |
| **Email quota can be burned** by many reset requests from many IPs | **Open**. Plan: a per-account cooldown |
| Two admins deleting each other at the same instant | Accepted (needs a database lock) |

### A07 Authentication Failures : Partial

| Check | Status |
|---|---|
| Password policy (10 to 128 characters, common passwords refused) | Done |
| Brute force protection, lockout, constant-time login for unknown users | Done |
| Email must be verified before login | Done |
| Instant logout (sessions are checked on every request) | Done |
| **No multi-factor authentication** | **Open** |
| **A session can last forever**: every refresh gives 7 more days | **Open**. Plan: an absolute maximum session age (for example 30 days) |

### A08 Software or Data Integrity Failures : Partial

| Check | Status |
|---|---|
| Tokens are signed and the algorithm is pinned | Done |
| Required status check on `main`, deploy only after CI passes | Done once the rule name matches the job (`test`) |
| Database migrations are run by hand | Partial: write them so the old code still works |
| Commits are not signed | Accepted for now |

### A09 Security Logging and Alerting Failures : Partial

| Check | Status |
|---|---|
| Structured logs with a request id; secrets redacted | Done (`logger.test.ts`) |
| Security events: `auth.login_failed`, `auth.login_blocked`, `auth.refresh_reuse_detected`, `admin.user_deleted`, `email.send_failed`, `db.slow_query` | Done |
| **Nobody is alerted** when these events happen | **Open**. Events exist, notifications don't |
| Real client IP in the logs | **Open** (see A02, `TRUST_PROXY`) |
| Log retention and who may read the logs | **Open** |

### A10 Mishandling of Exceptional Conditions : Partial

| Check | Status |
|---|---|
| One error handler; the client never sees a stack trace | Done (`observability.test.ts`) |
| Bad JSON, bad UUID, too-large body: 4xx, not 500 | Done |
| Database down: 503, no crash; pool errors handled | Done |
| Timeouts on queries, connections, and email requests | Done |
| Graceful shutdown; uncaught errors are logged and the process exits | Done |
| Password reset steps are separate queries | Partial: it fails closed (the user asks for a new link) |
| An email lost when the server restarts mid-send | Accepted. Plan: an outbox table |

---

## 2. Residual risks, in order of priority

| # | Risk | Likelihood | Impact | Plan |
|---|---|---|---|---|
| 1 | Wrong `TRUST_PROXY`: shared rate-limit counters and wrong IPs in the logs | High (seen in the logs) | Medium | Measure with the IP DEBUG steps, then set the right value |
| 2 | No alerts on security events | High | Medium | Uptime monitor on `/api/health/ready`; log alerts for the events above |
| 3 | Register reveals existing emails | Medium | Low to medium | Always answer "check your email"; if the address exists, send a "you already have an account" email |
| 4 | No MFA | Medium | High for admin accounts | Add TOTP for admins first |
| 5 | Unlimited session age | Low | Medium | Maximum session age |
| 6 | Email quota exhaustion | Medium | Medium | Per-account cooldown; bigger plan or own domain |
| 7 | Lost emails on restart | Low | Low | Outbox table with retries |
| 8 | Emails land in spam | High without a domain | Medium | Own domain with SPF, DKIM, DMARC |
| 9 | Admin deletion race | Very low | Medium | Database lock |

---

## 3. Before every release

- [ ] CI is green (build, tests, `npm audit`)
- [ ] New environment variables are set on the host BEFORE deploying
- [ ] New migrations were run on the production database (and a backup exists)
- [ ] `node scripts/smoke-test.mjs https://YOUR-API https://YOUR-FRONTEND` passes
- [ ] The logs show no `http.unhandled_error` or `db.unavailable` after the deploy
- [ ] This file is updated if a risk changed

---

## 4. If something goes wrong

| Situation | Do this, in this order |
|---|---|
| **A secret leaked** (committed, pasted in a chat or a screenshot) | 1. Replace it now (new `JWT_SECRET` logs everybody out; that is the point). 2. Replace the database password and the email API key if they were exposed. 3. Look in the logs for strange activity since the leak. 4. Remove it from Git history, but assume it was already copied |
| **Refresh token reuse detected** (`auth.refresh_reuse_detected`) | The system already ended all sessions of that user. Check for more events from the same IP. Tell the user to change their password |
| **Many `auth.login_failed` with `unknown_user`** | Credential stuffing. Lower the rate limits for a while, check that the real IP is logged, consider blocking at the host or a CDN |
| **The database may have leaked** | Passwords are argon2 hashes and tokens are hashed, which buys time. Force a password reset for everybody, replace the JWT secret, and tell the affected users |
| **A dependency has a serious vulnerability** | Update it (Dependabot opens the PR), run CI, deploy, then check the logs |
| **A bad deploy** | Redeploy the previous commit from the host's dashboard |

---

## 5. Accounts that can hurt you

Turn on two-factor authentication on: GitHub, the hosting dashboard (Render), the
email provider (Brevo), and the email account you use to sign up for them. Use a
password manager. Give each service its own password. Anyone who gets into these
accounts can read your secrets and deploy their own code.

GitHub: turn on **secret scanning** and **push protection** (Settings, Code
security), so a pasted key is blocked before it reaches the repository.

---

## 6. Reporting a vulnerability

Write here the address where people can report a problem privately, for example
`security@your-domain`. Do not ask people to open a public issue for a security
bug. Answer within a few days, fix, and say thank you.