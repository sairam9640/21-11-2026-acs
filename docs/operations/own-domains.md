# Own web address for an operator or a company

The operator, the company or the super admin enters the address, logo and colour on the website. The page shows the
DNS record to enter where the domain was bought, and says whether it works. Nothing is done on the server for each domain.

The server itself needs this once:

1. Nothing else may use ports 80 and 443. If nginx runs on the server, stop it first (`systemctl disable --now nginx`);
   `deploy/Caddyfile` does the same work, for the platform's own address too.
2. In `.env`:

        COMPOSE_FILE=docker-compose.yml:docker-compose.https.yml
        FRONTEND_PORT=127.0.0.1:8081
        PUBLIC_IP=the address of this server on the internet

3. `docker compose up -d`

Until this is done, another web server in front (such as nginx) must get a certificate for each domain by hand.
A certificate is only requested for addresses that are registered in the platform.
