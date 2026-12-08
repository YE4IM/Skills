---
name: dufs-deploy
description: >-
  Deploy a private-only (password-protected read and write) dufs (sigoden/dufs)
  file server on a fresh Ubuntu VPS with Docker Compose and native HTTPS via
  Let's Encrypt DNS-01 certificates (acme.sh + Cloudflare API). Covers SSH
  bootstrap, Docker install, cert issuance and auto-renewal cron, mandatory
  private access control, known pitfalls (default port, permission gating, @
  and $ in passwords), and the end-to-end verification matrix. Not for
  reverse-proxy deployments behind Nginx or Caddy, non-Cloudflare DNS providers,
  or public/anonymous file sharing.
---

# Deploy dufs with Docker + DNS-01 HTTPS (Private Read & Write)

## When to use

Deploying https://github.com/sigoden/dufs as a **fully private** personal file server (password-protected web access, download, upload, delete, and WebDAV) on an Ubuntu VPS, with a domain whose DNS is hosted on Cloudflare and TLS terminated by dufs itself (no reverse proxy). Anonymous access must remain disabled.

## Prerequisites

- Root SSH access to the VPS (password known)
- Cloudflare: zone hosted there, A record pointing to the VPS IP
- Cloudflare credential for DNS-01: either `CF_Email` + `CF_Key` (Global API Key) or scoped `CF_Token` with `Zone:Read` + `Zone:DNS:Edit` (or `Zone:DNS:Edit` plus `CF_Zone_ID`)
- dufs natively supports `--tls-cert`/`--tls-key`, so one container serves HTTPS directly

## 1. Bootstrap SSH (password → key)

Generate a local ed25519 key if missing, install the pubkey via an `expect` script (password auth), then use only `ssh -o BatchMode=yes` afterwards.

If `Host key verification failed` or auth suddenly fails: **the server was probably rebuilt/reimaged**. Run `ssh-keygen -R <ip>`, re-check `uptime`, and expect all prior state to be gone (fresh OS, no docker, empty disk). Re-bootstrap from scratch; old data is unrecoverable unless backed up.

## 2. Install Docker Engine + Compose plugin

From Docker's official apt repo (if the Ubuntu codename isn't published yet, remove the broken `docker.list` before falling back to Ubuntu archive `docker.io` + `docker-compose-v2` so future `apt-get update` runs stay clean):

```bash
apt-get update -qq
apt-get install -y -qq ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
CODENAME=$(. /etc/os-release && echo "$VERSION_CODENAME")
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $CODENAME stable" > /etc/apt/sources.list.d/docker.list
apt-get update -qq || true
apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin \
  || { rm -f /etc/apt/sources.list.d/docker.list && apt-get update -qq && apt-get install -y -qq docker.io docker-compose-v2; }
systemctl enable --now docker
```

## 3. Layout and cert issuance (DNS-01)

```text
/opt/dufs/
├── docker-compose.yml   # chmod 600 (contains auth creds)
├── .env                 # CF creds, chmod 600
├── data/                # served files
├── certs/               # acme.sh state (mounted as /acme.sh)
│   └── live/{fullchain,key}.pem   # stable paths dufs reads
└── renew.sh
```

Issue (one-shot containers; acme.sh persists state in the mounted volume so renewals need no env):

```bash
mkdir -p /opt/dufs/data /opt/dufs/certs/live
# .env: CF_Email=... / CF_Key=...   (or CF_Token=... [and CF_Zone_ID=...])
chmod 600 /opt/dufs/.env
docker run --rm -v /opt/dufs/certs:/acme.sh --env-file /opt/dufs/.env neilpang/acme.sh \
  --issue --dns dns_cf -d oss.example.com --server letsencrypt
docker run --rm -v /opt/dufs/certs:/acme.sh neilpang/acme.sh \
  --install-cert -d oss.example.com \
  --fullchain-file /acme.sh/live/fullchain.pem --key-file /acme.sh/live/key.pem
```

Note: `--install-cert` registers the install paths in acme.sh state, so future `--cron` renewals re-copy to `live/` automatically.

## 4. docker-compose.yml (Mandatory Private Read & Write)

```yaml
services:
  dufs:
    image: sigoden/dufs:latest
    container_name: dufs
    restart: unless-stopped
    ports:
      - "443:443"
    volumes:
      - ./data:/data
      - ./certs/live:/certs:ro
    command: >
      /data -p 443 -a admin:PASSWORD@/:rw
      --allow-upload --allow-delete --allow-search --allow-archive --allow-hash
      --tls-cert /certs/fullchain.pem --tls-key /certs/key.pem
```

Mandatory access control & file security:

- **Private read & write only**: Always keep `-a admin:PASSWORD@/:rw` as the sole auth rule so every visit, listing, download, upload, delete, and WebDAV request requires password authentication. **Never add `-a @/`** (anonymous access).
- **Escape `$` in Compose**: Docker Compose interpolates `$VAR` inside `docker-compose.yml`. Escape every literal `$` in `PASSWORD` (including `$6$...` from `openssl passwd -6`) as `$$`.
- **Restrict permissions**: Run `chmod 600 /opt/dufs/docker-compose.yml` because the file contains credentials.
- Change credentials by editing `docker-compose.yml` → `docker compose up -d` (recreates container).

## 5. Renewal cron

`/opt/dufs/renew.sh` (`chmod +x`) — restart only when the cert actually changed:

```bash
#!/bin/bash
set -e
f=/opt/dufs/certs/live/fullchain.pem
t1=$(stat -c %Y "$f" 2>/dev/null || echo 0)
docker run --rm -v /opt/dufs/certs:/acme.sh neilpang/acme.sh --cron >/dev/null
t2=$(stat -c %Y "$f")
if [ "$t1" != "$t2" ]; then docker restart dufs; echo "$(date -Is) cert renewed, dufs restarted"; else echo "$(date -Is) no renewal needed"; fi
```

`/etc/cron.d/dufs-cert-renew` (must be owned by `root:root`, `chmod 644`, and end with a trailing newline or `cron` silently ignores it):

```text
17 3 * * 1 root /opt/dufs/renew.sh >> /var/log/dufs-cert-renew.log 2>&1
```

## 6. Verify end-to-end (run from an EXTERNAL machine)

| Test | Command | Expect |
|---|---|---|
| TLS + anonymous listing blocked | `curl -s -o /dev/null -w '%{http_code} %{ssl_verify_result}' https://host/` | `401 0` |
| Authenticated listing | `curl -s -o /dev/null -w '%{http_code} %{ssl_verify_result}' -u admin:PW https://host/` | `200 0` |
| Cert issuer/dates | `openssl s_client -connect host:443 -servername host </dev/null 2>/dev/null \| openssl x509 -noout -issuer -dates` | Let's Encrypt |
| Health | `curl -s -o /dev/null -w '%{http_code}' https://host/__dufs__/health` | `200` (always unauthed, by design) |
| Anonymous upload blocked | `curl -s -o /dev/null -w '%{http_code}' -T file https://host/f.txt` | `401` |
| Authed write | `curl -s -o /dev/null -w '%{http_code}' -u admin:PW -T file https://host/f.txt` | `201` |
| Anonymous read blocked | `curl -s -o /dev/null -w '%{http_code}' https://host/f.txt` | `401` |
| Authed read | `curl -s -u admin:PW https://host/f.txt` | `200` + content |
| WebDAV | `curl -s -o /dev/null -w '%{http_code}' -u admin:PW -X PROPFIND https://host/` | `207` |
| Authed delete | `curl -s -o /dev/null -w '%{http_code}' -u admin:PW -X DELETE https://host/f.txt` | `204`, then authed GET returns `404` |

## Pitfalls (all hit in practice)

1. **dufs listens on port 5000 by default.** If compose maps `443:443` but the command lacks `-p 443`, the container serves nothing on 443 — external curl gets connection refused/000 while `docker ps` looks fine. Check `docker logs dufs` for "Listening on" lines.
2. **Auth permissions are gated by global permissions.** Without `--allow-upload`/`--allow-delete`, even an `:rw` account gets **403** (401 = no/wrong credentials, 403 = authed but globally disabled).
3. **`@` inside a password breaks `grep -oP 'admin:\K[^@]+'`** (truncates at the inner `@`, yielding a password that silently fails auth). Extract greedily instead: `sed -n 's/.* -a admin:\(.*\)@\/:rw.*/\1/p'`.
4. **Quoted heredoc delimiters when writing secrets remotely** (`<<'EOF'`); unquoted delimiters expand `$`/backticks in the content.
5. **Port 443 already in use**: check `ss -tlnp | grep 443` before assigning blame to the new container — a prior systemd/native dufs or other service may hold it. Cut over cleanly: migrate data, `systemctl disable --now <old>`, then start compose.
6. **Server reinstalls wipe everything** (data, certs, docker). Uptime ~minutes + host-key mismatch is the signature. Re-provision; restore data only from backups.
7. **`$` in passwords / SHA-512 hashes inside `docker-compose.yml`**: dufs accepts SHA-512 hashed passwords (`openssl passwd -6`, note digest auth then stops working), but Docker Compose expands `$...` segments unless every `$` is escaped as `$$`.
