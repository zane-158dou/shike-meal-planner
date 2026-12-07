#!/usr/bin/env bash
set -euo pipefail
base=/opt/shike-beta
cd "$base"
exec 9>"$base/release.lock"
flock -w 600 9
export GIT_TERMINAL_PROMPT=0

read_state() {
  if [[ -f $base/$1 ]]; then cat "$base/$1"; fi
}

save_state() {
  printf '%s\n' "$2" > "$base/$1.new"
  mv -f "$base/$1.new" "$base/$1"
}

valid_sha() { [[ $1 =~ ^[a-f0-9]{40}$ ]]; }
compose() {
  SHIKE_RELEASE="$1" docker compose --project-directory "$base" -f "$base/compose.yml" "${@:2}"
}

probe() {
  local expected="$1"
  curl -fsS --max-time 5 http://127.0.0.1:18763/healthz | grep -Fq "\"release\":\"$expected\""
}

wait_for_app() {
  local release="$1"
  for attempt in {1..30}; do
    if probe "$release" &&
       curl -fsS --max-time 8 http://127.0.0.1:18763/ -o /dev/null; then return 0; fi
    sleep 2
  done
  return 1
}

build_image() {
  local release="$1" tree
  if docker image inspect "shike-beta:$release" >/dev/null 2>&1; then return 0; fi
  tree=$(mktemp -d "$base/build.XXXXXXXX")
  if ! (git -C "$base/source" archive "$release" | tar -xf - -C "$tree" &&
    docker build -f "$tree/deployment/ecs/Dockerfile" -t "shike-beta:$release" "$tree"); then
    rm -rf -- "$tree"
    return 1
  fi
  rm -rf -- "$tree"
}

migrate() {
  compose "$1" run --no-deps --rm -T app node node_modules/wrangler/bin/wrangler.js \
    d1 migrations apply DB --local --config deployment/ecs/d1.json --persist-to /var/lib/shike
}

prune_release_images() {
  local current="$1" previous="$2" tag
  docker image ls shike-beta --format '{{.Tag}}' | while read -r tag; do
    if valid_sha "$tag" && [[ $tag != "$current" && $tag != "$previous" ]]; then
      docker image rm "shike-beta:$tag" >/dev/null || true
    fi
  done
}

activate() {
  local release="$1" current recovery
  valid_sha "$release" || { echo 'Invalid release hash' >&2; return 1; }
  current=$(read_state current)
  if [[ $release == "$current" ]] && probe "$current"; then return 0; fi
  build_image "$release" || return 1
  if ! compose "$release" run --no-deps --rm -T app node --input-type=module -e '
    import { betaOrigin, runtimeBindings } from "./deployment/ecs/edge.mjs";
    try { runtimeBindings(process.env, betaOrigin); }
    catch { process.exitCode = 1; }
  ' </dev/null; then
    echo "Candidate $release cannot load the existing runtime configuration; leaving incoming traffic on the active release" >&2
    return 1
  fi

  if valid_sha "$current"; then
    # The proxy is stopped during migration and verification so no user can write
    # to the candidate database before a successful promotion.
    compose "$current" stop proxy app || return 1
  fi
  recovery=$(mktemp -d "$base/backups/$release.XXXXXXXX")
  cp -a "$base/state" "$recovery/state" || {
    if valid_sha "$current"; then compose "$current" up -d app proxy || true; fi
    return 1
  }
  if migrate "$release" && compose "$release" up -d --no-deps app && wait_for_app "$release" &&
     compose "$release" up -d --no-deps proxy; then
    if valid_sha "$current" && [[ $current != "$release" ]]; then save_state previous "$current"; fi
    save_state current "$release"
    # Retain three offline snapshots and the previous tagged image for recovery.
    find "$base/backups" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\0' |
      sort -z -nr | tail -z -n +4 | cut -z -d ' ' -f2- | xargs -0r rm -rf --
    prune_release_images "$release" "$(read_state previous)" || true
    echo "Active beta release: $release"
    return 0
  fi

  echo "Candidate $release failed health checks; restoring the prior beta state" >&2
  compose "$release" stop proxy app || return 1
  # The backup belongs to the exact moment before migration, with ingress offline.
  mv "$base/state" "$recovery/failed-state"
  mv "$recovery/state" "$base/state"
  if valid_sha "$current"; then
    compose "$current" up -d app proxy && wait_for_app "$current" ||
      echo "Previous release needs attention: $current" >&2
  fi
  return 1
}

reconcile() {
  local current desired failed status
  current=$(read_state current)
  if valid_sha "$current"; then
    status=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' shike-beta-app-1 2>/dev/null || true)
    case "$status" in
      unhealthy) compose "$current" restart app ;;
      ''|exited|dead) compose "$current" up -d app ;;
    esac
    compose "$current" up -d --no-deps proxy
  fi

  if ! git -C "$base/source" fetch --quiet origin refs/heads/shike-ecs-beta-release; then
    echo 'Beta release ref unavailable; keeping the active release'
    return 0
  fi
  desired=$(git -C "$base/source" rev-parse FETCH_HEAD)
  failed=$(read_state failed)
  if [[ $desired != "$failed" && $desired != "$current" ]]; then
    if activate "$desired"; then save_state failed ''; else save_state failed "$desired"; return 1; fi
  fi
}

case "${1:-}" in
  reconcile) reconcile ;;
  activate) activate "${2:?Specify an approved release SHA}" ;;
  rollback)
    active=$(read_state current)
    if git -C "$base/source" fetch --quiet origin refs/heads/shike-ecs-beta-release; then
      active=$(git -C "$base/source" rev-parse FETCH_HEAD)
    fi
    activate "$(read_state previous)" && save_state failed "$active"
    ;;
  retry) save_state failed ''; reconcile ;;
  *) echo 'Usage: release.sh {reconcile|activate SHA|rollback|retry}' >&2; exit 2 ;;
esac
