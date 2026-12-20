#!/usr/bin/env bash
# The screen baselines' own stack (README.md): `wayfare-screens`, every port moved up by 10000.
#
#   stack.sh up    — empty databases and bucket, migrated, seeded, the services built and running
#   stack.sh down  — stopped, and its volumes removed
#   stack.sh reset — down, then up: the fresh stack every `test:screens` run needs
#
# STACK_SUITE says which suites the stack is for: `screens` (the default) or `flows`. The screens
# draw fixed dates, so analytics' last seeded day is pinned for them; the flows check what a person
# sees, the default range back from today, so they seed up to yesterday.
#
# The host-side steps (migrations, seeds, the bucket, the super admin) run the services' own
# scripts with this stack's addresses; dotenv never overrides a variable already set, so each
# service's .env supplies only the rest.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../../../.." && pwd)
cd "$repo"
compose=(docker compose --progress quiet -p wayfare-screens -f compose.yaml -f infra/docker/compose.screens.yaml)
# CI's end-to-end jobs lay the image build cache over it (infra/docker/compose.ci.yaml).
[[ -n "${STACK_COMPOSE_FILE:-}" ]] && compose+=(-f "$STACK_COMPOSE_FILE")
infra=(identity-db catalog-db narration-db billing-db analytics-db redis nats mailpit fake-gcs)
apps=(identity catalog narration billing analytics gateway)
declare -A port=([identity]=25433 [catalog]=25434 [narration]=25435 [billing]=25436 [analytics]=25437)
case "${STACK_SUITE:-screens}" in
  screens) seed_day=(ANALYTICS_SEED_END_DAY=2026-11-06) ;;
  flows) seed_day=() ;;
  *) echo "STACK_SUITE: screens or flows" >&2; exit 2 ;;
esac

# A host step's own output (turbo, Prisma, the seeds) is kept and printed only if the step fails,
# so a passing reset says one line. Compose is quiet by its own flag; a failed step's containers
# are printed by on_exit below.
quietly() {
  local log status=0
  log=$(mktemp)
  "$@" > "$log" 2>&1 || status=$?
  if [[ "$status" -ne 0 ]]; then cat "$log" >&2; fi
  rm -f "$log"
  return "$status"
}

# A host-side step's addresses for this stack: its database, and the shared Redis, NATS, mail and
# bucket (a seed that boots its service's app connects to them all).
on() {
  env "DATABASE_URL=postgresql://wayfare:wayfare@localhost:${port[$1]}/wayfare_$1?schema=public" \
    REDIS_URL=redis://localhost:26379 NATS_URL=nats://localhost:24222 SMTP_URL=smtp://localhost:21025 \
    IDENTITY_GRPC_URL=localhost:30051 CATALOG_GRPC_URL=localhost:30052 \
    NARRATION_GRPC_URL=localhost:30053 BILLING_GRPC_URL=localhost:30054 \
    ANALYTICS_GRPC_URL=localhost:30055 \
    GCS_API_ENDPOINT=http://localhost:24443 GCS_PUBLIC_BASE_URL=http://localhost:24443/wayfare-media-local \
    "${@:2}"
}

up() {
  "${compose[@]}" up -d --wait "${infra[@]}"
  quietly pnpm --silent turbo run build --filter='./services/*' --output-logs=errors-only
  for s in "${apps[@]:0:5}"; do
    quietly on "$s" pnpm --silent --filter "@wayfare/$s" db:deploy
  done
  quietly on catalog pnpm --silent --filter @wayfare/catalog storage:setup -- \
    --cors-origin http://localhost:5183 --cors-origin http://localhost:5184
  "${compose[@]}" --profile apps up -d --build --wait "${apps[@]}"
  # turbo.json's order for `pnpm seed:dev`: identity's owners open their billing accounts (by event),
  # billing's plans go on those accounts, and catalog's Venues ask billing for them.
  # Billing seeds the fake Stripe's `price_dev_*` prices, never a developer's sandbox ones: the
  # baselines draw the same catalogue on every machine and in CI.
  # Analytics last: its events name catalog's pilot Places. For the screens its last day is fixed,
  # and catalog's Venues went live against it, so *My stats* and the dashboards draw the same dates
  # every run; for the flows both seeds count to yesterday.
  for s in identity billing narration catalog analytics; do
    quietly on "$s" env "${seed_day[@]}" STRIPE_SECRET_KEY= STRIPE_PRICE_GROWTH_MONTHLY= STRIPE_PRICE_GROWTH_ANNUAL= \
      STRIPE_PRICE_PRO_MONTHLY= STRIPE_PRICE_PRO_ANNUAL= \
      pnpm --silent --filter "@wayfare/$s" seed:dev
  done
  # The suite's super admin (e2e/support/people.ts), unless the environment names another.
  quietly on identity env \
    "BOOTSTRAP_SUPER_ADMIN_EMAIL=${BOOTSTRAP_SUPER_ADMIN_EMAIL:-superadmin@wayfare.local}" \
    "BOOTSTRAP_SUPER_ADMIN_PASSWORD=${BOOTSTRAP_SUPER_ADMIN_PASSWORD:-super admin pass 1}" \
    pnpm --silent --filter @wayfare/identity bootstrap:super-admin
  echo "✓ wayfare-screens is up: the gateway on :23000, Mailpit on :28025, media on :24443"
}

down() { "${compose[@]}" --profile apps down -v --remove-orphans; }

# A failed step leaves its record before anything resets the stack: each container's last lines
# (a database that closed a connection, a service that exited), to stderr.
on_exit() {
  local status=$?
  if [[ "$status" -ne 0 ]]; then
    echo "stack.sh failed ($status): each container's last lines" >&2
    "${compose[@]}" --profile apps logs --no-color --timestamps --tail=40 >&2 || true
  fi
}
trap on_exit EXIT

case "${1:-}" in
  up) up ;;
  down) down ;;
  reset) down && up ;;
  *) echo "usage: $0 up|down|reset" >&2; exit 2 ;;
esac
