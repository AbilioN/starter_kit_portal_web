#!/usr/bin/env bash
# Runs the customer portal's end-to-end tests (tests/e2e) against the running
# local stack: the portal's dev server on :3005, the CRM on :8006, the
# platform on :8010 and Mailpit on :8025. Adapted from
# starter_kit_nuxt_admin/scripts/e2e.sh.
#
#   npm run test:e2e                     # the whole suite
#   npm run test:e2e -- client           # only files matching "client"
#   npm run test:e2e -- -g "inquiry"     # only tests whose title matches
#
# What it does:
#   1. Gives the CRM's "e2e" tenant a fresh database (`php artisan
#      e2e:reset-tenant` in the backend), so every run starts from a newly
#      provisioned business. The platform is not reset: every run registers
#      new accounts under a unique address.
#   2. Runs Playwright inside Docker (`--network host` does not work on this
#      machine). socat mirrors the four ports into the container, so the page
#      is served from localhost:3005 exactly as in a real browser: the
#      platform's CORS_ORIGINS names that origin, and any other one is refused.
#
# Environment:
#   BACKEND_DIR  the backend checkout (default: ../starter_kit_backend)
#   PORTAL_PORT  the portal's port (default: 3005)
#   E2E_HOST     how the container reaches the host (default:
#                host.docker.internal; on Linux without Docker Desktop try
#                172.17.0.1)
#
# After a failure, `npx playwright show-report` opens the HTML report, and
# test-results/ holds a trace and a screenshot of each failed test.
set -euo pipefail

PORTAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_DIR="${BACKEND_DIR:-$PORTAL_DIR/../starter_kit_backend}"
PORTAL_PORT="${PORTAL_PORT:-3005}"
CRM_PORT=8006
PLATFORM_PORT=8010
MAILPIT_PORT=8025
HOST_ADDR="${E2E_HOST:-host.docker.internal}"

fail() { echo "e2e: $*" >&2; exit 1; }

[ -d "$PORTAL_DIR/node_modules/@playwright/test" ] || fail "run npm install first."
[ -d "$BACKEND_DIR" ] || fail "no backend at $BACKEND_DIR (set BACKEND_DIR)."

curl -s -o /dev/null -m 5 "http://localhost:$CRM_PORT/api/health" \
  || fail "the CRM is not answering on :$CRM_PORT. Start the backend stack."
curl -sf -o /dev/null -m 5 "http://localhost:$PLATFORM_PORT/health" \
  || fail "the platform is not answering on :$PLATFORM_PORT. Start starter_kit_platform (docker compose up -d)."
curl -sf -o /dev/null -m 5 "http://localhost:$MAILPIT_PORT/api/v1/messages?limit=1" \
  || fail "Mailpit is not answering on :$MAILPIT_PORT (it runs with starter_kit_platform)."
curl -s -o /dev/null -m 30 "http://localhost:$PORTAL_PORT/" \
  || fail "the portal is not answering on :$PORTAL_PORT. Start it: npm run dev."

echo "e2e: resetting the e2e tenant..."
(cd "$BACKEND_DIR" && docker compose exec -T app php artisan e2e:reset-tenant 2>/dev/null) \
  || fail "e2e:reset-tenant failed (is the backend's app container up, with APP_ENV=local?)."

PW_VERSION="$(node -p "require('$PORTAL_DIR/node_modules/@playwright/test/package.json').version")"
IMAGE="starter-kit-portal-e2e:$PW_VERSION"

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "e2e: building $IMAGE (once per Playwright version)..."
  docker build -q -t "$IMAGE" --build-arg PLAYWRIGHT_VERSION="$PW_VERSION" "$PORTAL_DIR/tests/e2e" >/dev/null
fi

# Run as the host user so test-results/ and playwright-report/ are not
# root-owned. Every port is above 1024, so socat needs no privileges.
status=0
docker run --rm --init --ipc=host \
  --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PORTAL_DIR":/w -w /w \
  -e CI="${CI:-}" \
  -e E2E_BASE_URL="http://localhost:$PORTAL_PORT" \
  -e E2E_CRM_URL="http://localhost:$CRM_PORT" \
  -e E2E_PLATFORM_URL="http://localhost:$PLATFORM_PORT" \
  -e E2E_MAILPIT_URL="http://localhost:$MAILPIT_PORT" \
  -e PORTS="$PORTAL_PORT $CRM_PORT $PLATFORM_PORT $MAILPIT_PORT" -e HOST_ADDR="$HOST_ADDR" \
  "$IMAGE" sh -c '
    for port in $PORTS; do
      socat TCP-LISTEN:$port,fork,reuseaddr TCP:$HOST_ADDR:$port &
    done
    exec npx playwright test "$@"
  ' sh "$@" || status=$?

# The suite lists the e2e tenant in the platform's directory under a
# throwaway name, and that directory is the one a person browses locally:
# take it out again, whatever the outcome. Never changes the exit status.
(cd "$BACKEND_DIR" && docker compose exec -T app php artisan e2e:unlist 2>/dev/null) >/dev/null \
  || echo "e2e: could not unlist the e2e tenant (php artisan e2e:unlist)."

exit "$status"
