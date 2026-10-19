#!/usr/bin/env bash
# Run BOSS HR the way users will get it: a production build, which opens pages
# about 5-8x faster than `npm run dev` (no on-demand compiling, pages fetched
# ahead on hover). Stop `npm run dev` first if it uses the same port.
#
#   npm run fast              # build, then serve on http://localhost:3101
#   PORT=3200 npm run fast    # another port
#   SKIP_BUILD=1 npm run fast # serve the last build again
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3101}"
URL="http://localhost:${PORT}"

# Production refuses a placeholder AUTH_SECRET. Keep a local one so sign-ins survive restarts.
if [ -z "${AUTH_SECRET:-}" ] && grep -qiE '^AUTH_SECRET=.*(change.?me|dev|secret)' .env 2>/dev/null; then
  [ -f .fast-secret ] || { openssl rand -base64 48 | tr -d '\n' > .fast-secret; chmod 600 .fast-secret; }
  AUTH_SECRET="$(cat .fast-secret)"
  export AUTH_SECRET
  echo "Using a local signing secret in .fast-secret (sign in again once after switching from npm run dev)."
fi

export NEXT_DIST_DIR=.next-fast AUTH_URL="$URL" APP_URL="$URL" NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}"
cd apps/web
if [ -z "${SKIP_BUILD:-}" ]; then
  npm run generate --workspace=@keka/db --prefix ../.. >/dev/null
  # next build rewrites tsconfig/next-env for the build folder; put them back afterwards.
  cp tsconfig.json /tmp/boss-tsconfig.json; cp next-env.d.ts /tmp/boss-next-env.d.ts
  npx next build || { cp /tmp/boss-tsconfig.json tsconfig.json; cp /tmp/boss-next-env.d.ts next-env.d.ts; exit 1; }
  cp /tmp/boss-tsconfig.json tsconfig.json; cp /tmp/boss-next-env.d.ts next-env.d.ts
fi
echo "BOSS HR (production mode) on ${URL}"
exec npx next start -p "$PORT"
