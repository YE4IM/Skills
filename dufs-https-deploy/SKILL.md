---
name: "dufs-https-deploy"
description: "Deploy dufs (sigoden/dufs file server) on a fresh Linux VPS, exposed at a user domain over HTTPS with a Let's Encrypt certificate issued via DNS-01 (acme.sh + Cloudflare). Use when the user asks to deploy dufs, set up a self-hosted file/webdav server on a server, or bind an existing server to a domain with a DNS-issued SSL certificate. Covers permission-model decisions (anonymous read-only vs fully locked) and credential handling for Cloudflare DNS APIs. Not for non-Cloudflare DNS providers, reverse-proxy setups behind Nginx or Caddy, or hosts where port 443 is already occupied by another service."
---

# dufs HTTPS Deploy

Single-binary deployment: dufs serves HTTPS on :443 directly (no reverse proxy), with a Let's Encrypt cert obtained by DNS-01 so the flow works even when port 80 is unusable or the origin must never be exposed during issuance. acme.sh owns issuance and renewal; its `--reloadcmd` restarts the dufs systemd service after each renewal.

Assume inputs: server reachable as `root@<server-ip>` (password auth is fine for setup), target `<domain>` already has an A record pointing at the server, DNS hosted at Cloudflare. Ask the user once for Cloudflare credentials and the permission model (see Hard rules) — then run to completion without further questions.

## Hard rules

- **Identify the credential type before using it.** A 37-char all-hex string is a Cloudflare **Global API Key** (use `CF_Key` + `CF_Email`, sent as `X-Auth-Key`/`X-Auth-Email`). A ~40-char mixed string is an **API Token** (use `CF_Token`, sent as `Authorization: Bearer`). Never pass a Global Key as `CF_Token` — Cloudflare returns error 6003/6111 "Invalid format for Authorization header".
- **Never expose secrets in outputs.** Do not print, echo, or log Cloudflare credentials or SSH passwords in command output or final reports. Generate the admin password with `openssl rand -base64 15 | tr -d '/+='`, store its `openssl passwd -6` SHA-512 hash in `/etc/dufs/config.yaml` (`chmod 600`), and report the plaintext admin password to the user exactly once.
- **acme.sh persists credentials from failed runs.** Whatever env names it sees (`CF_Token`, `CF_Key`, ...) are written to `~/.acme.sh/account.conf` as `SAVED_CF_*` even when issuance fails. A stale `SAVED_CF_Token` or `SAVED_CF_Key`/`SAVED_CF_Email` silently shadows a later credential switch: requests go out with stale headers and `dns_cf` reports a misleading `invalid domain`. Before retrying with a different credential or type, run `[ -f ~/.acme.sh/account.conf ] && sed -i '/^SAVED_CF_/d' ~/.acme.sh/account.conf`.
- **Use `set -o pipefail` with `set -e`.** acme.sh output piped through `tail` otherwise masks the failing exit code and the script sails past a failed issuance.
- **dufs permissions = global ceiling × auth rules.** `--allow-all` (`-A`, or `allow-all: true` in config) raises the ceiling; `-a` / `auth` rules carve per-user rights. With any auth rule present, anonymous users are denied **everything** (401) unless an explicit anonymous rule `-a '@/'` (read-only, suffix-less; `  - '@/'` in YAML) grants access. `-a 'admin:pass@/:rw'` alone does **not** enable upload — the global ceiling is required too. Test semantics on a throwaway instance (below) instead of trusting docs; they have changed across versions.
- **Keep password hashes out of `ExecStart=`.** Store auth rules in `/etc/dufs/config.yaml` (`chmod 600`, outside `serve-path` `/var/lib/dufs`) and launch `dufs --config /etc/dufs/config.yaml`. Systemd expands `$...` in `ExecStart=` even inside single quotes (corrupting `$6$...` hashes unless every `$` is doubled to `$$`) and exposes CLI flags in `ps`. (Hashed passwords disable digest auth; basic auth still works.)
- **Minimal images lack `cron` and `jq`.** acme.sh's installer refuses to install without a crontab (renewals would silently break); install `cron` (`cronie` on non-Debian distros) and `jq` first.
- Verify from the user's machine through the real public path (`https://<domain>`) as the final proof — a server-local `curl -k https://127.0.0.1` checks the service but not DNS, firewall, routing, or the served chain.

## Workflow

1. **Recon (parallel):** `dig +short <domain> A` (must return the server IP) and `dig +short <domain-dns-zone> NS` (identify the DNS provider; Cloudflare nameservers look like `*.ns.cloudflare.com`). Check the server: OS (`/etc/os-release`), CPU architecture (`uname -m`), existing listeners on `:80`/`:443` (`ss -tlnp` — stop if `:443` is already occupied), and host firewall (`ufw status` / `nft` / `iptables` to ensure TCP 443 is allowed). If a stale host key is in `known_hosts` (fresh rebuild), remove it with `ssh-keygen -R <server-ip>` and re-add with `StrictHostKeyChecking=accept-new` — tell the user, don't hide it.
2. **Install dufs:** fetch the latest release tag from `api.github.com/repos/sigoden/dufs/releases/latest`, map `uname -m` (`x86_64` -> `x86_64-unknown-linux-musl`, `aarch64`/`arm64` -> `aarch64-unknown-linux-musl`), download `dufs-vX.Y.Z-<target>.tar.gz`, `install -m 755 dufs /usr/local/bin/dufs`, create `/var/lib/dufs` (data) and `install -d -m 700 /etc/dufs` (config and certs).
3. **Empirically confirm auth semantics** on the server with a throwaway instance: run `dufs <tmpdir> --bind 127.0.0.1 --port 9999 -a 'admin:test@/:rw'`, then curl `http://127.0.0.1:9999` for anonymous GET/PUT/DELETE and authenticated PUT. Record the matrix; kill the instance, delete `<tmpdir>`.
4. **Install prerequisites:** on Debian/Ubuntu run `apt-get update && apt-get install -y cron jq` (substitute the distro package manager and `cronie` on RHEL/Alpine/etc.), then `curl -fsSL https://get.acme.sh | sh` (pass `--server letsencrypt` at issue time; ZeroSSL requires email registration).
5. **Verify Cloudflare credentials directly** before invoking acme.sh — with the raw API, not through `dns_cf`:
   - Token: `curl -s -H "Authorization: Bearer $T" https://api.cloudflare.com/client/v4/zones?name=<zone> | jq -c '{success, errors}'`
   - Global key: same URL with `-H "X-Auth-Email: $E" -H "X-Auth-Key: $K"`.
   Success = `success:true` and the zone object present. Also sanity-check format server-side without echoing the value: length and `^[0-9a-f]+$` (Global Key) vs `^[A-Za-z0-9_-]+$` (Token).
6. **Issue (DNS-01):** `CF_Key=... CF_Email=... ~/.acme.sh/acme.sh --issue --dns dns_cf -d <domain> --server letsencrypt --keylength ec-256` (Token users: `CF_Token=...` instead). `dns_cf` adds/removes the `_acme-challenge.<domain>` TXT record itself.
7. **Write dufs config and systemd unit (before installing the cert):**
   Write `/etc/dufs/config.yaml` (`chmod 600`, outside `/var/lib/dufs` so it is never served):
   ```yaml
   serve-path: /var/lib/dufs
   port: 443
   tls-cert: /etc/dufs/<domain>.pem
   tls-key: /etc/dufs/<domain>.key
   allow-all: true
   auth:
     - 'admin:<sha512-hash>@/:rw'
   ```
   Append `  - '@/'` under `auth:` only if the user chose anonymous read-only downloads. Then write `/etc/systemd/system/dufs.service`:
   ```ini
   [Unit]
   Description=dufs file server (<domain>)
   After=network-online.target
   Wants=network-online.target

   [Service]
   ExecStart=/usr/local/bin/dufs --config /etc/dufs/config.yaml
   Restart=on-failure
   RestartSec=3

   [Install]
   WantedBy=multi-user.target
   ```
   Run `systemctl daemon-reload && systemctl enable dufs` (do not start yet — `--install-cert` writes the cert and starts it via `--reloadcmd`).
8. **Install cert and start dufs:** run `~/.acme.sh/acme.sh --install-cert -d <domain> --ecc --fullchain-file /etc/dufs/<domain>.pem --key-file /etc/dufs/<domain>.key --reloadcmd "systemctl restart dufs"` — `--ecc` is required (`--keylength ec-256`). Because `dufs.service` is already loaded, `--install-cert` installs the cert/key first and immediately runs `--reloadcmd`, starting `dufs` and registering the reload hook for future renewals (acme.sh's default daily cron checks the renewal / ARI window). Confirm `systemctl is-active --quiet dufs`.
9. **Verify server-side** (through `127.0.0.1`, `curl -sk`): anonymous GET, anonymous PUT, admin GET/PUT/DELETE. Expected for admin-only mode: 401 / 401 / 200 / 201 / 204. Expected for anonymous-read mode: 200 / 401 / 200 / 201 / 204. Clean up any PUT test file.
10. **Verify externally** from the user's machine: `curl -s -o /dev/null -w '%{http_code}' https://<domain>/`, same PUT check without creds (expect 401), and `openssl s_client -connect <domain>:443 -servername <domain>` piped to `openssl x509 -noout -subject -issuer -dates` (issuer Let's Encrypt, ~90-day validity). Report the matrix plus the admin password once.

## Troubleshooting

- `invalid domain` from `dns_cf` during `--issue`: credentials never reached Cloudflare. Almost never a real DNS problem — clear stale `SAVED_CF_*` entries in `~/.acme.sh/account.conf` first (see Hard rules), then replay the exact `zones?name=<zone>` request with the same headers `dns_cf` would send.
- Error 6003/6111 "Invalid request headers": Bearer header sent with a non-token credential (Global Key passed as `CF_Token`), or a truncated/mangled token.
- acme.sh installer exits with "It is recommended to install crontab first": install `cron` (or `cronie`), rerun.
- `Unit dufs.service not found` during `--install-cert`: `--reloadcmd` executes immediately after installing the cert; write `/etc/systemd/system/dufs.service` and run `systemctl daemon-reload` before `--install-cert`.
- `cat: .../fullchain.cer: No such file or directory` during `--install-cert`: issuance never completed; a 0-byte `.pem` may have been installed and the service will fail to start. Fix issuance, then reinstall the cert before restarting dufs.
- Admin Basic Auth returns 401 despite the right password: if a `$6$...` hash was placed directly in systemd `ExecStart=`, systemd expanded `$...` segments even inside single quotes. Move auth rules to `/etc/dufs/config.yaml` (or escape every `$` as `$$` in `ExecStart=`).
- dufs returns 403 on PUT despite `:rw` rule: global ceiling missing — set `allow-all: true` (or `--allow-all` / specific `--allow-upload` etc.).
- dufs returns 401 on anonymous GET despite expected read-only: anonymous rule `- '@/'` (`-a '@/'`) absent; any auth rule locks anonymous out by default.
- SSH password auth suddenly denied mid-session after working repeatedly: often transient sshd throttling from rapid successive connections — retry once before treating the password as changed.
