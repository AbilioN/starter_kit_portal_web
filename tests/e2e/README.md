# End-to-end tests

Playwright against the real stack: this portal's dev server (:3005), the CRM
(`starter_kit_backend`, :8006), the platform (`starter_kit_platform`, :8010)
and its Mailpit (:8025). Modelled on `starter_kit_nuxt_admin/tests/e2e`.

```bash
npm run dev                              # in another terminal, on :3005
npm run test:e2e                         # everything
npm run test:e2e -- client               # one file
npx playwright show-report               # after a failure
```

`scripts/e2e.sh` checks the four services, rebuilds the CRM's `e2e` tenant
(`php artisan e2e:reset-tenant`), and runs the browser in Docker with socat
mirroring the four ports, so the page is served from `localhost:3005`: the
platform's `CORS_ORIGINS` names that origin and refuses any other.
`--network host` does not work on this machine.

## Rules

- **The `e2e` tenant is shared** with the panel's and the Flutter app's
  suites, and `scripts/e2e.sh` rebuilds it before every run. Never run this
  suite while another one is running against it: the reset pulls the tenant
  out from under the other run.
- **Only the CRM's `e2e` tenant.** The platform is not reset, so every test
  registers new accounts under a unique address (`unique()`).
- **Prepare through the APIs, assert through the screen.** `support/crm.ts`
  is the business's panel (as `owner@e2e.test`), `support/platform.ts` is a
  person's account, `support/mailpit.ts` reads the codes the platform
  e-mails. A person made through the API is verified the way the screen does
  it, with the code from Mailpit.
- **"The e-mail this action sent" is the one not already in the mailbox.**
  Take `mailbox(address)` before the action and pass it to `codeFor()` /
  `invitationFor()`. Never compare timestamps: this machine's clock steps
  backwards by a second or two every half minute (WSL2 syncing it), and a
  reset code stamped by Mailpit before the moment the test asked for it was
  skipped as old.
- **The platform learns about the CRM through webhooks**, delivered from the
  CRM's outbox by Horizon's `platform` queue (and a sweep every minute).
  Anything that crosses that gap is waited for with `until()`, never a sleep.
- **The plan is a Konva canvas**: `support/plan.ts` reads a seat's
  `seatState` and clicks it through `window.Konva`.
- **Images are made in memory** (`support/images.ts`, a solid-colour PNG)
  and uploaded with `Crm.upload()`: no binary files in the repository.
- `inquiry.spec.ts` runs on a phone viewport (the `phone` project); the rest
  on a desktop one. `menu.spec.ts` is root docs/30 §7, `payments.spec.ts`
  docs/31 §7 (a second language, a dish gallery, simulated payments),
  `proposals.spec.ts` docs/32 §9 (a prospect opens the business, reads a
  proposal, opens its PDF, accepts and signs it and becomes a client with
  the event; a proposal replaced while signing; a decline with a reason).
- **The CRM's own e-mails go to its log**, not to Mailpit, so the proposal
  link the CRM e-mails is opened by its path (`/b/<tenant>/proposals/<id>`).
- **Headless Chromium downloads a PDF instead of showing it**, and
  Playwright reports an empty body for the CRM's chunked PDF read as a
  blob. Assert the response (status, type, the bearer token) and read the
  bytes from the new tab's `download`.
