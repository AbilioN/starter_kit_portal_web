# The browser the end-to-end tests run in (scripts/e2e.sh builds and tags it).
# Copied from starter_kit_nuxt_admin/tests/e2e/Dockerfile.
#
# The tag must match @playwright/test in package.json exactly: the npm package
# looks for the browser build it was released with. scripts/e2e.sh reads the
# installed version and passes it in, so bumping the package is enough.
ARG PLAYWRIGHT_VERSION
FROM mcr.microsoft.com/playwright:v${PLAYWRIGHT_VERSION}-noble

# socat mirrors the portal, CRM, platform and Mailpit ports from the host into
# the container, so the page is served from localhost like in a real browser
# (see scripts/e2e.sh).
RUN apt-get update -qq \
    && apt-get install -y -qq --no-install-recommends socat \
    && rm -rf /var/lib/apt/lists/*
