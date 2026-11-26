#!/usr/bin/env bash
# Install or update prepmithra.com on the server (run as root). Safe to re-run.
# Expects the release uploaded to /tmp/prepmitra.tgz (backend, deploy, docs/question-bank, docs/neet-bank) and /tmp/web.tgz (frontend/dist).
# docs/neet-bank needs only exam_patterns.json, taxonomy.json, syllabus_version.json and batches/BATCH_*.json
# (not tools/ or batches/parts/).
# Everything lives in its own places: /opt/prepmitra, /var/www/prepmitra, compose project "prepmitra",
# API on 127.0.0.1:8110 and one nginx site file. No other site's config or containers are touched.
set -euo pipefail

DOMAIN=prepmithra.com
OLD_DOMAIN=prepmitra.influencioweb.com
APP=/opt/prepmitra
WEB=/var/www/prepmitra
COMPOSE="docker compose -f $APP/deploy/docker-compose.prod.yml"

# 0. Prerequisites
for bin in docker nginx certbot curl openssl; do
  command -v "$bin" >/dev/null || { echo "Missing on server: $bin (install it first)"; exit 1; }
done
docker compose version >/dev/null || { echo "Missing: docker compose plugin"; exit 1; }

# 1. Code and web build (old web files are replaced)
mkdir -p "$APP" "$WEB"
find "$WEB" -mindepth 1 -delete
tar -xzf /tmp/prepmitra.tgz -C "$APP"
tar -xzf /tmp/web.tgz -C "$WEB"
mkdir -p "$APP/backend/secrets" && chmod 700 "$APP/backend/secrets"

# 2. Config, generated here and kept only on the server (skipped if it already exists)
umask 077
[ -f "$APP/deploy/.env" ] || printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > "$APP/deploy/.env"
if [ ! -f "$APP/backend/.env" ]; then
  cat > "$APP/backend/.env" <<EOF
APP_NAME=PrepMitra AI
APP_ENV=production
CORS_ORIGINS=https://$DOMAIN,https://www.$DOMAIN
PUBLIC_BASE_URL=https://$DOMAIN
WEB_BASE_URL=https://$DOMAIN
JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')
ACCESS_TOKEN_MINUTES=15
REFRESH_TOKEN_DAYS=30
BOOTSTRAP_ADMIN_PHONE=
FIREBASE_PROJECT_ID=ai-preaparation
GOOGLE_CLIENT_ID=
AI_PROVIDER=mock
ANTHROPIC_API_KEY=
AI_MODEL_STRONG=claude-opus-5-5
AI_MODEL_FAST=claude-haiku-5-5
SPEECH_PROVIDER=mock
EMAIL_PROVIDER=console
PUSH_PROVIDER=console
FCM_CREDENTIALS_FILE=
PAYMENT_GATEWAY=mock
RATE_LIMITS_ENABLED=true
STORAGE_DIR=storage
FONTS_DIR=fonts
EOF
fi
# Existing config from the old domain: point it at the new one
sed -i "s#https://$OLD_DOMAIN#https://$DOMAIN#g" "$APP/backend/.env"
grep -q "www.$DOMAIN" "$APP/backend/.env" || sed -i "s#^CORS_ORIGINS=https://$DOMAIN$#&,https://www.$DOMAIN#" "$APP/backend/.env"
umask 022

# Old domain's nginx site goes away (its certificate is left for certbot to expire)
rm -f "/etc/nginx/sites-enabled/$OLD_DOMAIN" "/etc/nginx/sites-available/$OLD_DOMAIN"

# 3. Database, migrations + seed, API and worker
$COMPOSE up -d --build

# 4. Question bank (draft: stored but not served until approved)
$COMPOSE run --rm -v "$APP/docs/question-bank:/bank:ro" api python -m app.services.bank_import --bank /bank
# NEET (UG): the exam stays unpublished and questions stay draft until a teacher approves them
if [ -d "$APP/docs/neet-bank/batches" ]; then
  $COMPOSE run --rm -v "$APP/docs/neet-bank:/neet:ro" api python -m app.services.neet_import --bank /neet
fi

# 5. nginx site + HTTPS
cp "$APP/deploy/nginx-$DOMAIN.conf" "/etc/nginx/sites-available/$DOMAIN"
ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
nginx -t
systemctl reload nginx
certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --non-interactive --agree-tos --redirect --register-unsafely-without-email

rm -f /tmp/prepmitra.tgz /tmp/web.tgz
curl -fsS "https://$DOMAIN/v1/health" && echo && echo "PrepMitra is live at https://$DOMAIN"
