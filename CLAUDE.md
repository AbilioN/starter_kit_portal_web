# CLAUDE.md: starter_kit_portal_web

The customer web portal: where a person signs in, finds a business in the
directory, writes to it, accepts an invitation, reads and signs the
business's proposals and, once they are a client, manages their events
(plan, guests, seating, menu, payments). The Flutter app is the other
client of the same APIs. The contract is root `docs/29-customer-portal-and-platform.md`
(§2–§7); the plan format is root `docs/28` (§4, §15).

## Rules

- **English in files**: code, comments, test names and script output. Screen
  text lives in `i18n/locales/{en,pt,es,fr}.json`, all four kept complete.
  Portuguese follows the admin panel's style (Senha, Entrar, Guardar).
- **Branch**: `crm` is the working branch. Never merge into `main` or `dev`
  on your own; they are frozen and hand-picked from.
- **Do not import across repos.** What is shared with the admin is copied,
  with its origin noted in a comment.
- No emojis.

## Stack

Nuxt 3 single-page app (`ssr: false`) · Vuetify 3 (components auto-imported
by `vite-plugin-vuetify`) · TypeScript strict · `@nuxtjs/i18n` (no URL
prefix; the signed-in account's `locale` wins over the browser) · Konva via
vue-konva (`Konva` prefix: `<konva-stage>`). Shared state is `useState()`;
there is no Pinia.

## Port 3005, and why

`devServer.port` is **3005** (`PORT` overrides it). The platform's
`CORS_ORIGINS` and `PORTAL_WEB_URL` (invitation links) name
`http://localhost:3005`, so a browser on any other origin is refused by the
platform. 3005 is the owner's choice (2026-12-12; it was 3002, and 3001 is
taken on this machine by another project's container). Changing the port
means changing the platform's two variables too.

## Layers

```
pages/, components/        screens; no fetch calls
composables/use*.ts        screen state (loading, errors, shared useState)
services/*.ts              orchestration and normalisation of answers
infrastructure/
  repositories/*.ts        one method per endpoint
  http/request.ts          sendJson, ApiError{status, code, errors, data},
                           unwrapEnvelope, withTenantQuery
  http/PlatformClient.ts   the person's session (platform, :8010)
  http/PortalClient.ts     one business's portal API (the CRM, :8006)
  session/SessionStore.ts  where the tokens live (localStorage)
plugins/03.clients.client  builds both clients, provides $services
types/, utils/, config/
```

Composables have **no side effects when called**: they return state and
functions, and the caller decides when to load. A composable that loads on
call caused "Maximum recursive updates" in the admin. Components in
subfolders are **imported explicitly**, because Nuxt's auto-import name is the
folder path (`components/plans/FurnitureEditor.vue` is `<PlansFurnitureEditor>`),
and the wrong name renders as nothing while `nuxt build` still passes.

`<script setup>` cannot export: types go to `types/`, constants to `utils/`.

## The two API clients

Errors from both are `ApiError` with `{ message, code }` (`code` drives the
text: `useErrorText()` maps `errors.<code>`, else network / 5xx / 404, else
the server's message, which the CRM writes in the person's language).

### PlatformClient: the person's session

- Access token (15 min) and refresh token (30 days, **rotated on every
  use**) are stored together in localStorage (`portal.session`).
- **The new refresh token is stored every time**. The platform revokes the
  whole chain when a rotated token is presented again.
- **One refresh in flight, ever.** Within a tab, concurrent 401s share one
  promise. Across tabs, the refresh runs inside a Web Lock
  (`portal-session-refresh`) and re-reads the store first: if the refresh
  token changed, another tab already rotated it, so that one is used and the
  old one is never sent again. Two concurrent refreshes with the same token
  count as reuse and end the session.
- A request refreshes **at most once**: proactively when the access token
  is within 30 s of expiry, or after a 401. A second 401 ends the session.
- **Only a refused refresh (4xx) signs out.** A network error keeps the
  session for the next attempt.
- Sign-out calls `/v1/auth/logout` (it needs the access token) best-effort,
  then forgets the session and every portal token whatever happens.

### PortalClient: one business

- `POST /v1/businesses/{tenant}/portal-token` (on the platform) mints a
  15-minute token for one business: at level `client`, and at `interested`
  too since root docs/32 (a prospect). Anyone else gets 403 `not_a_client`.
- Tokens are **cached per business** until 30 s before expiry, with one
  mint in flight per business.
- **A CRM 401 re-mints once and repeats the call once.** A 403 is final.
  `not_a_client` means "access ended" for a client and "available once you
  are a client" for a prospect (`useBusiness().refusedAsNotClient()`).
- `blob(tenant, path)` fetches a file (a proposal's PDF) with the token, as
  bytes. **Never link a portal API URL**: it needs the token.
- Calls go to `${api_base_url}/...`. **`api_base_url` has no `?tenant=`.**
  Locally (`runtimeConfig.public.localTenantQuery`, on outside production)
  the client appends `?tenant=<subdomain>`, because localhost has no tenant
  subdomain. It is never appended when the host already starts with
  `<tenant>.`.
- The portal API answers bare shapes. The panel's `{ success, data }`
  envelope is unwrapped too, so either works.

## The plan code is the admin's, and must stay in step

`utils/plans/{geometry,seats,factory}.ts`, `components/plans/PlanElementNode.vue`,
`PlanCanvas.vue` and `composables/usePlanEditor.ts` are copied from
`starter_kit_nuxt_admin` (origin noted in each file) and trimmed.
`utils/seating.ts` holds the admin's `seatIndex` / `parseSeatInput` (seat
labels: `C12` in a row, `7 · 4` at table 7). They read and write the
**docs/28 plan format** (cm, layers structure/furniture/annotation, seats
`<element>.s<n>`). The CRM normalises and validates every save, so **when
docs/28 or the admin's copies change, change these too**. A drift shows up
as seats with the wrong labels or saves refused with 422.

The portal edits the **furniture layer only** (`FurnitureEditor.vue`, when
`can.rearrange`). The CRM keeps the annotations whatever the portal sends.
Saving sends `base_version` and `structure_version` and handles three
refusals, as values from `PortalService.savePlan`:
- 409 `unseat_required`: ask, listing the guests, then repeat with
  `unseat_confirmed`;
- 409 `sold_seat`: refused, naming the seats by their labels in the saved
  plan;
- 409 `version_conflict` (or any other 409): offer a reload.

A sold seat arrives as `{ taken: true }` and never names anyone.

## Modules and the menu (root docs/30)

- **The event screen's tabs are the event's `modules`** (`utils/modules.ts`,
  `eventTabs()`): one per known type, in the server's order, unknown types
  skipped. Without `modules` (a server older than docs/30) the three tabs
  come from `can`. A tab is editable only when the module AND `can` say so.
- **One menu store per event screen** (`composables/useEventMenu.ts`), shared
  by the Menu tab and the Guests tab (each guest's dish), so both read the
  same `version`. It is loaded with the event when the menu module is on,
  and reloaded when the guest list changes (who is counted, children, diets).
- Refusals: 409 `version_conflict` reloads and says so; `menu_locked`
  reloads read-only; `released` and 403 `module_off` reload the event (and
  its tabs); 422 `menu_incomplete` shows one line per course, named by the
  business's name for it. An incomplete send is caught before the round
  trip with the same lines (`incompleteLines()`).
- The server decides every dish and total (`docs/30` §4.5); `utils/menu.ts`
  only decides what to draw. Tags and the 14 EU allergens are fixed keys,
  translated under `menu.tags` / `menu.allergens`; unknown keys are not shown.

## Languages, dish photos and simulated payments (root docs/31)

- **The business's words arrive in the app's language.** `PortalClient`
  sends `Accept-Language` = the UI language (read at each call, never the
  browser's) on every portal call, and the CRM resolves menu names,
  furniture labels and titles with it. After a language switch,
  `useOnLocaleChange()` reloads what is on screen; the menu keeps an unsaved
  draft. Signed in, the language menu is in the bar on every screen and
  changes the account's `locale`.
- **Dish photos**: the first as a thumbnail, the gallery (`DishGallery.vue`)
  with arrows, the keyboard's arrows, swipe and Esc. A dish line is never a
  disabled list item (Vuetify turns off pointer events there, which would
  make a read-only thumbnail dead); it is clickable only while editable.
- **Payments are simulated, and every screen says so.** The Payments tab
  (`EventPaymentsTab.vue`, `useEventCharges()`) shows the charges and the
  totals under a banner; Pay opens a dialog whose ONLY inputs are two
  buttons, "Simulate a successful payment" and "Simulate a declined
  payment". **Never add a card or bank field**: docs/31 §4.2 forbids it, and
  the e2e asserts the dialog has no input. A decline is a 200 with
  `outcome: declined`, not an error. 409 `charge_closed` reloads the list;
  `released` and 403 `module_off` reload the event.

## Prospects, proposals and the signature (root docs/32)

- **Prospect mode.** A business opens when the link is `client`, or
  `interested` with a `portal` from the platform (`utils/business.ts`,
  `opensPortal()`). `useBusiness().relationship` starts from the link's
  level and is replaced by `GET /me`'s `relationship` (the CRM decides;
  the platform's link follows by webhook seconds later). A prospect's home
  draws only what `GET /home` lists (only Proposals, or nothing); every
  other screen meets 403 `not_a_client` and shows `NotYetClient.vue`.
- **Proposals** (`pages/b/[tenant]/proposals/`, `useProposal()`): the list
  with state chips (Waiting for you, Accepted, Declined, Expired; drafts and
  withdrawn ones never show) and the detail (lines, totals, the event, the
  payment schedule, the terms). The route
  `/b/<tenant>/proposals/<id>` is the link in the CRM's e-mail: keep it.
- **The PDF opens from memory** (`usePdfWindow()`): the tab is opened at the
  click, the bytes come through `PortalClient.blob()`, then the tab goes to
  an object URL. A browser that downloads PDFs leaves the tab saying where
  to look.
- **Accept and sign** (`AcceptProposalDialog.vue`): the full name
  (prefilled with the account's), "I have read and accept this proposal and
  its terms", and the **SHA-256 taken when the dialog opened**, never a
  fresher one. `proposal_changed`, `proposal_expired`, `proposal_closed` and
  `date_taken` reload the proposal while the buttons stay busy, close the
  dialog and say why on the page; a 404 (withdrawn) shows "no longer
  available". When the answer's `relationship` is `client` and was not
  before, `useBusiness().becameClient()` reloads `/me` and polls the
  platform's businesses list until the link reads `client`.
- Decline takes an optional reason (500 characters).

## The conversation (root docs/36)

- **Messages** (`pages/b/[tenant]/messages.vue`, `useConversation()`):
  the thread with the business, from the person's first inquiry on, for a
  prospect and a client alike. The home draws a `messages` section with the
  unread count.
- **Live through the business's own Pusher app** (`pusher-js`): `GET
  /realtime` names the key and the person's channel, and a custom
  authoriser asks the CRM to sign the subscription with the portal token
  (`POST /broadcasting/auth`). Never point Pusher at another auth endpoint:
  the CRM signs only this person's channel. The event is a signal; the
  newest page is read again and merged by id.
- **Without Pusher** (`driver: null`, or it cannot connect or subscribe)
  the thread is read every 30 seconds, and the screen says so
  (`data-mode` = `live` | `polling`).
- What the business wrote is marked read only while the tab is visible.

## Commands

```bash
npm run dev          # :3005
npm run typecheck    # nuxi typecheck (vue-tsc); covers tests/ too
npm run test:unit    # Vitest: token logic, seat labels, menu, payments, proposals, conversation, tabs, dates (tests/unit)
npm run test:e2e     # Playwright in Docker against the real stack
```

**`nuxt build` while this repo's dev server runs breaks the dev server**:
both write `.nuxt/`, and the symptom is a blank page with asset 404s and no
error. Use `npm run typecheck`, or stop the dev server first, or build in a
copy of the repo. Never `NUXT_IGNORE_LOCK=1`.

## End-to-end tests

Recipe and rules: `tests/e2e/README.md`. In short:
- `scripts/e2e.sh` checks the portal (:3005), the CRM (:8006), the platform
  (:8010) and Mailpit (:8025);
- it resets the CRM's `e2e` tenant (`php artisan e2e:reset-tenant`);
- it runs Playwright in Docker, with socat mirroring the four ports so the
  page is served from `localhost:3005`. `--network host` does not work on
  this machine.

**The `e2e` tenant is shared** with the panel's and the Flutter app's
suites, and `scripts/e2e.sh` rebuilds it first: never run it while another
suite runs against it.

**The suite needs the CRM's outbox delivered.** Listing a business,
becoming a client and receiving an invitation all reach the platform as
webhooks from the CRM's outbox. Horizon's `platform` queue sends them, and
the scheduler's `platform:deliver-outbox` sweeps every minute. If
`horizon` and `scheduler` in `starter_kit_backend` predate that code, or are
down, the tests time out in `until(...)` while waiting for the directory or
a client link. Restarting them is the backend's call:
`docker compose restart horizon openai-listener scheduler`.

Prepare through the APIs (`tests/e2e/support/{crm,platform,mailpit}.ts`) and
assert through the screen. The platform is never reset, so every test
registers new addresses. The plan is a Konva canvas: seats are read and
clicked through `window.Konva` by their `seatId` / `seatState` attributes
(`support/plan.ts`).
