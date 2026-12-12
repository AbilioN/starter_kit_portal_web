# starter_kit_portal_web

The customer web portal of the starter kit: sign in, the business
directory, inquiries, invitations, and, for a business's clients, their
events with floor plan, guest list and seating. Nuxt 3 (SPA) · Vuetify 3 ·
TypeScript · vue-konva. Contract: root `docs/29-customer-portal-and-platform.md`.

## Run

Needs the platform (`starter_kit_platform`, :8010) and the CRM
(`starter_kit_backend`, :8006) running.

```bash
npm install
npm run dev            # http://localhost:3002
```

The port must be 3002: the platform's `CORS_ORIGINS` allows that origin only.

## Test

```bash
npm run typecheck
npm run test:unit      # Vitest
npm run test:e2e       # Playwright in Docker, against the running stack
```

The end-to-end suite also needs Mailpit (:8025, started with the platform)
and the CRM's Horizon and scheduler running, since they deliver the CRM's
webhooks to the platform. See `tests/e2e/README.md`.

Do not run `npm run build` while `npm run dev` is running: both use `.nuxt/`.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3002` | Dev server port |
| `NUXT_PUBLIC_PLATFORM_URL` | `http://localhost:8010` | The platform API |
| `NUXT_PUBLIC_LOCAL_TENANT_QUERY` | `true` outside production | Append `?tenant=<subdomain>` to CRM calls (localhost has no tenant subdomain) |

The CRM's address is not configured here: the platform hands it out with
each portal token (`api_base_url`).
