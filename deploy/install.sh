#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." || exit 1

for command in node npm pm2; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Missing required command: %s\n' "$command" >&2
    exit 1
  fi
done

NODE_MAJOR="$(node --version)"
NODE_MAJOR="${NODE_MAJOR#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
if [ "$NODE_MAJOR" -lt 20 ]; then
  printf 'Node.js 20 or newer is required. Found: %s\n' "$(node --version)" >&2
  exit 1
fi

if [ ! -f server/.env ]; then
  cp deploy/env.production.example server/.env
  chmod 600 server/.env
  printf 'Created server/.env from the production template. Edit it, then run this script again.\n' >&2
  exit 1
fi

if grep -Eq '^DATABASE_URL=postgresql://USER:PASSWORD@HOST/DBNAME|^(JWT_ACCESS_SECRET|JWT_REFRESH_SECRET)=replace|^CLIENT_ORIGIN=https://portal\.example\.com' server/.env; then
  printf 'Replace the placeholder values in server/.env before deploying.\n' >&2
  exit 1
fi

chmod 600 server/.env
npm ci
npm run build
npm run db:migrate
npm run db:catalog
pm2 startOrRestart deploy/ecosystem.config.cjs --update-env
pm2 save

printf '\nDeployment complete. Configure Nginx with deploy/nginx.conf.example and enable HTTPS.\n'
printf 'Enable PM2 on reboot with: sudo pm2 startup\n'
printf 'Health check: https://your-domain.example/api/health\n'
