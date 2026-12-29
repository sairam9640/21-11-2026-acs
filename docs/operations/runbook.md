# AI ISP OS — Operations Runbook

**Document Version:** 1.0  
**Domain:** System Operations & Production Maintenance  
**Date:** 2026-08-23  

---

## 1. Standard Operational Procedures

### 1.1 Service Startup & Readiness Verification
1. Start database: `mongod --dbpath /data/db`
2. Start API Gateway: `npm start`
3. Verify readiness: `curl -f http://localhost:4000/health/ready`
4. Verify metrics: `curl http://localhost:4000/metrics`

### 1.2 Emergency Network Write Kill Switch
To disable all network mutations across all tenants immediately in case of vendor adapter instability:
1. Access environment configuration.
2. Set `ENABLE_ACS_WRITES=false`, `ENABLE_OLT_WRITES=false`.
3. Restart API workers. All pending write commands transition safely to `CANCELLED`.

---

## 2. Everyday Services

### 2.1 Companies and operators
The platform owner makes a company under **Companies**, adds a company admin, and moves operators into it. A company admin sees only the operators of that company; an operator sees only its own customers.

### 2.2 Bills, pay links and reminders
Set `APP_URL` to the public HTTPS address; pay links are built from it. Each operator enters GSTIN, UPI ID and support phone in **Settings**. Automatic bills, plan reminders and the evening summary stay off until the operator switches them on. WhatsApp must be linked for anything to be sent; an invoice that could not go out shows the reason in the invoice list.

### 2.3 PPPoE sign-in (RADIUS)
1. Set `RADIUS_PUBLIC_HOST`, and open UDP 1812 and 1813 for the MikroTik addresses only.
2. Add each MikroTik on **Network > RADIUS** and paste the commands shown there into its terminal.
3. Every customer needs a PPPoE name and password saved.
4. Test with one line first. Cutting lines with an ended plan is off until it is switched on and confirmed.

### 2.4 Alarms and signal history
An OLT that does not answer, a fibre cut and a power cut below one box raise an alarm, checked every minute. A reading of every online router is added each hour and kept for about six months; **Fibre map > Signal falling** lists lines that became at least 2 dB weaker. A line needs three older days before it can be judged.

### 2.5 Speed test server in your own network
The speed test on the website runs against Cloudflare's nearest server and needs no setup; `https://speed.cloudflare.com` must stay in `connect-src`. The download test that the router itself runs measures to the ACS server. The machine below is for your own tests inside the network, and is optional. Put a small machine with a fast line inside your network:
1. Copy the built backend there and run `SPEEDTEST_PORT=8080 npm run speedtest:server`. It needs no database and no secrets.
2. Put HTTPS in front of it, without buffering (copy the `/api/speedtest/` block of `deploy/nginx/acs.conf`).
3. On the ACS server set `SPEEDTEST_SERVERS=Hyderabad=https://speed.example.in`, add the same address to `connect-src` in the nginx `Content-Security-Policy`, and restart.

The website's speed test does not use this machine yet.

### Telugu wording

- Screens: `frontend/i18n/te.json` holds `"English text": "Telugu text"`. Add a line and build; a text that is not there stays English.
- Invoices: Telugu and Hindi names need the two Noto fonts that `backend/Dockerfile` installs. Without them the PDF shows the customer number in place of the name.
