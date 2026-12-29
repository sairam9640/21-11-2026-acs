#!/bin/sh
# Makes the .env of a new server, with its own random keys. Run it once: sh deploy/setup-env.sh acs.example.net
set -eu
cd "$(dirname "$0")/.."
domain="${1:-}"
case "$domain" in
  ''|*[!A-Za-z0-9.-]*) echo "Usage: sh deploy/setup-env.sh <domain or IP address of this server>" >&2; exit 1 ;;
esac
if [ -e .env ]; then
  echo ".env is already here, nothing was changed. New keys would lock you out of the saved router passwords." >&2
  exit 1
fi
umask 077
random() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
while IFS= read -r line || [ -n "$line" ]; do
  line=$(printf '%s' "$line" | tr -d '\r')
  name=${line%%=*}
  case "$line" in
    '#'*|'') ;;
    # These come from the payment company, the mail company or the first sign-in page, so they stay empty.
    STRIPE_WEBHOOK_SECRET=*|RAZORPAY_WEBHOOK_SECRET=*|CASHFREE_WEBHOOK_SECRET=*|PHONEPE_SALT_KEY=*|PAYTM_MERCHANT_KEY=*|SUPERADMIN_EMAIL=*|SUPERADMIN_PASSWORD=*|SMTP_HOST=*|SMTP_USER=*|SMTP_FROM=*|EVOLUTION_PUBLIC_URL=*) line="$name=" ;;
    CORS_ORIGIN=*) line="$name=https://$domain" ;;
    # Routers store this one, and some take no more than 32 characters.
    CWMP_CONN_REQ_PASS=*) line="$name=$(random | cut -c1-32)" ;;
    *=generate_*) line="$name=$(random)" ;;
    *) line=$(printf '%s' "$line" | sed "s/acs\.your-isp\.net/$domain/g") ;;
  esac
  printf '%s\n' "$line"
done < .env.example > .env.new
mv .env.new .env
echo "Made .env with new keys. Keep a copy of it somewhere safe: backups cannot be read without it."
echo "Next: docker compose up -d --build, then open https://$domain/superadmin/login"
echo "The first sign-in asks for INITIAL_SETUP_TOKEN; read it with: grep INITIAL_SETUP_TOKEN .env"
