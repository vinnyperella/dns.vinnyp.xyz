# dns.vinnyp.xyz

**Encrypted, log-free DNS over HTTPS & TLS.**

Landing page source for <https://dns.vinnyp.xyz>.

<img src="assets/screenshot.png" alt="dns.vinnyp.xyz landing page" width="100%">

## Stack

Two files. No dependencies. No build step.

| File | What it is |
| --- | --- |
| `server.js` | The whole site — HTML, CSS, inline JS, ETag caching, security headers |
| `dns.config.js` | PM2 app definition: name, script, `PORT` / `HOST` |

## What this is — and what it isn't

This process serves **the landing page**: hero, live query form, setup
snippets, 404, favicon.

It does **not** resolve anything. `/dns-query` and DoT belong to the
resolver behind nginx — which is exactly what the page's own query form calls.
The resolver config lives elsewhere.

| Route | Response |
| --- | --- |
| `/`, `/index.html` | Landing page · ETag · `max-age=60` |
| `/healthz` | `{"status":"ok","uptime_s":N}` — feeds the uptime ticker |
| `/robots.txt` | `Disallow:` (nothing) |
| `/favicon.ico`, `/favicon.svg` | Inline SVG · cached one day |
| anything else | 404 in the same style |

## The resolver

```
   ┌──────────┐
   │  client  │
   └────┬─────┘
        │  DoH · RFC 8484   ·   DoT · RFC 7858   ·   HTTP/3
        ▼
   ╔══════════════════════════════════════════════╗
   ║  nginx                                       ║
   ║  TLS 1.3  ·  hybrid PQ key exchange  ·  ECH  ║
   ╚═══════════════════════╤══════════════════════╝
                           │
                           ▼
   ┌──────────────────────────────────────────────┐
   │  doh-server                                  │
   │  DNS wireformat ⇄ JSON  ·  /dns-query        │
   └───────────────────────┬──────────────────────┘
                           │
                           ▼
   ┌──────────────────────────────────────────────┐
   │  Pi-hole                                     │
   │  ads & trackers blocked before the lookup    │
   └───────────────────────┬──────────────────────┘
                           │
                           ▼
   ┌──────────────────────────────────────────────┐
   │  Unbound                                     │
   │  DNSSEC validation  ·  QNAME minimisation    │
   └───────────────────────┬──────────────────────┘
                           │
                           ▼
              root  →  TLD  →  authoritative
```

Every hop after nginx is loopback or local. TLS stops at the edge; nothing
between the boxes is encrypted, and nothing needs to be.

## Edge (nginx)

Certificates from Let's Encrypt. TLS 1.3 only, hybrid post-quantum key
exchange (`X25519MLKEM768` first), ECH enabled, HTTP/3 over QUIC alongside
HTTP/2.

Routing is two locations — `/dns-query` to the DoH backend, everything else to
the landing page:

```nginx
upstream dns-backend {
    server 127.0.0.1:8053;
    keepalive 30;
}

server {
    listen 443 ssl;
    http2 on;
    listen 443 quic reuseport;
    add_header Alt-Svc 'h3=":443"; ma=86400' always;

    location /dns-query {
        limit_req zone=doh_limit burst=50 nodelay;
        proxy_pass http://dns-backend/dns-query;
    }

    location / {
        proxy_pass http://127.0.0.1:5000;
    }
}
```

DoT is a separate `stream {}` block, 853 → 127.0.0.1:53, same certificate and
ECH key.

## Run

```sh
node server.js          # http://127.0.0.1:5000
```

Or under PM2, which is how it actually runs:

```sh
pm2 start dns.config.js
pm2 save
pm2 logs dns.vinnyp.xyz
```

`PORT` (default `5000`) and `HOST` (default `127.0.0.1`) come from the env
block in `dns.config.js`. Loopback-only on purpose: nginx terminates TLS and
proxies in, and owns HSTS and the certificate.

## Deploy notes

- **`pm2 save` matters.** `pm2 resurrect` after a reboot needs the process saved
  and `pm2 startup` run once, or the site is down after a restart with nothing
  to tell you why.
- **`cwd: __dirname`** means `pm2 start` finds `server.js` from any directory.
- **Access logging is off** at the nginx layer, per the privacy page. PM2 still
  keeps its own logs — that's boot stdout, not query data.

## Editing the page

One template literal in `server.js`.

- Security headers (CSP, `X-Frame-Options`, `Referrer-Policy`) live in `SECURE`.
- `etagOf()` and the `PAGE_ETAG` / `NF_ETAG` constants hash the HTML once at
  startup, so a page change busts the cache by itself.
- The query form, DNSSEC verdicts, setup tabs, terminal loop and the card
  shuffle easter egg are all in the `<script>` at the bottom, each block
  wrapped so one failure can't take out the rest.
