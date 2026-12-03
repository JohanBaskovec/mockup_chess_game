#!/usr/bin/env bash
# Deploys the game (Phaser client + Worker) to Cloudflare with Wrangler.
#
# Usage:
#   scripts/deploy.sh production             Deploy to production
#   scripts/deploy.sh preview [name]         Create/update a Worker Preview (default name: current git branch)
#   scripts/deploy.sh delete-preview [name]  Delete a Worker Preview (default name: current git branch)
#
# Authentication: run `pnpm --filter server exec wrangler login` once on your machine.
# In Cloudflare Workers Builds, authentication is automatic and the branch name comes from
# WORKERS_CI_BRANCH.
# SKIP_CHECKS=1 skips lint, typecheck and tests; SKIP_BUILD=1 skips the client build.
set -euo pipefail

cd "$(dirname "$0")/.."

usage() {
  sed -n '4,8p' "$0" | sed 's/^# \{0,1\}//'
}

# Preview names come from branch names: keep them URL-safe (lowercase, digits, dashes).
sanitize() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//' | cut -c1-40 | sed -E 's/-+$//'
}

preview_name() {
  local raw="${1:-${WORKERS_CI_BRANCH:-$(git rev-parse --abbrev-ref HEAD)}}"
  local name
  name="$(sanitize "$raw")"
  if [[ -z "$name" || "$name" == "head" ]]; then
    echo "Cannot guess a preview name from '$raw': pass one, e.g. scripts/deploy.sh preview my-feature" >&2
    exit 1
  fi
  printf '%s' "$name"
}

checks() {
  if [[ "${SKIP_CHECKS:-}" == "1" ]]; then return; fi
  pnpm lint
  pnpm typecheck
  pnpm test
}

build() {
  if [[ "${SKIP_BUILD:-}" == "1" ]]; then return; fi
  pnpm build
}

wrangler() {
  pnpm --filter server exec wrangler "$@"
}

commit_message() {
  git log -1 --pretty='%h %s' 2>/dev/null | cut -c1-100 || true
}

target="${1:-}"
shift || true
# `pnpm deploy:preview -- name` forwards the `--`: ignore it.
if [[ "${1:-}" == "--" ]]; then shift; fi
name_arg="${1:-}"

case "$target" in
  production)
    checks
    build
    wrangler deploy --message "$(commit_message)"
    ;;
  preview)
    name="$(preview_name "$name_arg")"
    checks
    build
    echo "Deploying preview '$name'"
    wrangler preview --name "$name" --message "$(commit_message)"
    ;;
  delete-preview)
    name="$(preview_name "$name_arg")"
    echo "Deleting preview '$name'"
    wrangler preview delete --name "$name" --skip-confirmation
    ;;
  *)
    usage
    exit 1
    ;;
esac
