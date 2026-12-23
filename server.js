// serverv6.js — landing page for dns.vinnyp.xyz (DoH + DoT server)
// Design: bold omarchy-style drifting color blobs, realistic dig terminal (loops).
// Full feature set: live status badge, reduced-motion-aware typing, security
//   headers incl. CSP, accessible tabs with copy buttons, sr-only labels,
//   aria-live results, mobile form layout, SVG favicon, OG/social tags,
//   live-ticking uptime, DNSSEC verdicts (incl. DS-interpreter for signing
//   status and authenticated-denial wording for empty answers), CD checkbox,
//   resolver spec card with animated gradient-glow border on hover, privacy
//   section, ETag caching, shareable URL state, and an unhinted shuffle
//   easter egg in the features grid (click a card).
// Zero dependencies. Run with: pm2 start dns.config.js

const http = require("http");
const crypto = require("crypto");

const PORT = parseInt(process.env.PORT || "5000", 10);
const HOST = process.env.HOST || "127.0.0.1"; // behind your reverse proxy
const STARTED_AT = Date.now();

// ---------- SVG favicon (dark-theme friendly, replaces favicon.ico) ----------
const FAVICON_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
  '<rect width="64" height="64" rx="14" fill="#05070f"/>',
  '<circle cx="32" cy="32" r="17" fill="none" stroke="#86efac" stroke-opacity=".3" stroke-width="2"/>',
  '<circle cx="32" cy="32" r="9" fill="#86efac"/>',
  '<circle cx="44" cy="20" r="4" fill="#7dd3fc"/>',
  '</svg>',
].join("");

// ---------- shared security headers (TLS/HSTS handled at nginx) ----------
const SECURE = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "deny",
  "content-security-policy": [
    "default-src 'none'",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
};

// ---------- shared styles ----------
const STYLE = `
  @property --glow-angle {
    syntax: '<angle>';
    initial-value: 0deg;
    inherits: false;
  }

  :root {
    --bg: #05070f;
    --glass: rgba(13, 17, 28, .55);
    --border: rgba(148, 163, 190, .16);
    --accent: #7dd3fc;
    --accent2: #86efac;
    --text: #eaf0fa;
    --muted: #93a1bd;
    --mono: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
    overflow-x: hidden;
    display: flex; flex-direction: column;
  }

  /* ---- omarchy-style drifting color blobs ---- */
  .blobs {
    position: fixed; inset: 0; z-index: -2; overflow: hidden;
    animation: hueshift 36s linear infinite;
  }
  .blob {
    position: absolute; border-radius: 50%;
    filter: blur(70px); opacity: .62;
    will-change: transform;
  }
  .b1 {
    width: 58vmax; height: 58vmax; top: -22vmax; left: -14vmax;
    background: #4338ca;
    animation: drift1 23s ease-in-out infinite alternate;
  }
  .b2 {
    width: 48vmax; height: 48vmax; bottom: -20vmax; right: -12vmax;
    background: #0e7490;
    animation: drift2 27s ease-in-out infinite alternate;
  }
  .b3 {
    width: 34vmax; height: 34vmax; top: 28%; left: 56%;
    background: #be185d;
    animation: drift3 19s ease-in-out infinite alternate;
  }
  .b4 {
    width: 28vmax; height: 28vmax; top: 6%; right: 16%;
    background: #15803d;
    animation: drift1 21s ease-in-out infinite alternate-reverse;
  }
  @keyframes drift1 {
    0%   { transform: translate(0, 0) scale(1); }
    50%  { transform: translate(14vmax, 9vmax) scale(1.2); }
    100% { transform: translate(-10vmax, 15vmax) scale(.85); }
  }
  @keyframes drift2 {
    0%   { transform: translate(0, 0) scale(1); }
    50%  { transform: translate(-14vmax, -8vmax) scale(1.18); }
    100% { transform: translate(9vmax, -14vmax) scale(.88); }
  }
  @keyframes drift3 {
    0%   { transform: translate(0, 0) scale(.9); }
    50%  { transform: translate(-16vmax, 12vmax) scale(1.25); }
    100% { transform: translate(11vmax, -9vmax) scale(1); }
  }
  @keyframes hueshift {
    0%   { filter: hue-rotate(0deg) saturate(1.15); }
    50%  { filter: hue-rotate(55deg) saturate(1.3); }
    100% { filter: hue-rotate(0deg) saturate(1.15); }
  }
  .grain {
    position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: .05;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'%3E%3C/svg%3E");
  }
  @media (prefers-reduced-motion: reduce) {
    .blobs, .blob, .caret-blink, .shimmer { animation: none !important; }
  }

  .wrap { max-width: 900px; margin: 0 auto; padding: 0 24px; width: 100%; }

  header { display: flex; align-items: center; justify-content: space-between; padding: 28px 0; }
  .logo {
    display: flex; align-items: center; gap: 10px;
    font-family: var(--mono); font-weight: 700; font-size: 1rem;
    color: var(--text); text-decoration: none;
  }
  .logo .dot {
    width: 11px; height: 11px; border-radius: 50%;
    background: var(--accent2);
    box-shadow: 0 0 14px var(--accent2);
    animation: caret-blink 2.2s infinite;
  }
  @keyframes caret-blink { 50% { opacity: .35; } }
  .status {
    font-family: var(--mono); font-size: .75rem; color: var(--accent2);
    border: 1px solid var(--border); background: var(--glass);
    padding: 6px 12px; border-radius: 999px; backdrop-filter: blur(8px);
  }
  .status.down { color: #fb7185; border-color: rgba(251, 113, 133, .45); }

  .sr-only {
    position: absolute; width: 1px; height: 1px;
    padding: 0; margin: -1px; overflow: hidden;
    clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }

  .hero { text-align: center; padding: 76px 0 36px; }
  h1 {
    font-family: var(--mono);
    font-size: clamp(1.9rem, 5.2vw, 3.2rem);
    line-height: 1.15; letter-spacing: -.03em; margin-bottom: 20px;
  }
  .grad {
    background: linear-gradient(90deg, var(--accent), var(--accent2), #f0abfc);
    background-size: 200% 100%;
    -webkit-background-clip: text; background-clip: text; color: transparent;
    animation: shimmer 6s linear infinite;
  }
  @keyframes shimmer { to { background-position: 200% 0; } }
  .hero p { color: var(--muted); font-size: 1.08rem; max-width: 560px; margin: 0 auto 26px; line-height: 1.65; }
  .protos { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
  .chip {
    font-family: var(--mono); font-size: .8rem;
    background: var(--glass); border: 1px solid var(--border);
    border-radius: 999px; padding: 7px 16px; backdrop-filter: blur(8px);
  }
  .chip b { color: var(--accent); font-weight: 700; }

  /* ---- terminal window ---- */
  .term {
    max-width: 760px; margin: 42px auto 0; text-align: left;
    background: rgba(3, 6, 12, .82);
    border: 1px solid var(--border); border-radius: 14px;
    box-shadow: 0 24px 80px -20px rgba(0,0,0,.8);
    backdrop-filter: blur(14px); overflow: hidden;
  }
  .term-bar {
    display: flex; align-items: center; gap: 8px;
    padding: 11px 16px; border-bottom: 1px solid var(--border);
    background: rgba(255,255,255,.03);
  }
  .term-bar i { width: 11px; height: 11px; border-radius: 50%; }
  .term-bar i:nth-child(1) { background: #ff5f57; }
  .term-bar i:nth-child(2) { background: #febc2e; }
  .term-bar i:nth-child(3) { background: #28c840; }
  .term-bar span { margin-left: 8px; font-family: var(--mono); font-size: .74rem; color: var(--muted); }
  .term-body {
    padding: 16px 18px; font-family: var(--mono); font-size: .78rem;
    line-height: 1.65; color: #cde3f8; min-height: 300px; overflow-x: auto;
  }
  .prompt { color: var(--accent2); }
  .t-header { color: var(--muted); }
  .t-flag { color: #f0abfc; }
  .t-qsec { color: var(--muted); }
  .t-name { color: var(--accent); }
  .t-val { color: var(--accent2); }
  .caret {
    display: inline-block; width: 8px; height: 14px;
    background: var(--accent2); vertical-align: -2px;
    animation: caret-blink 1s steps(1) infinite;
  }

  /* ---- sections ---- */
  .section-title {
    font-family: var(--mono); font-size: .8rem; letter-spacing: .18em;
    text-transform: uppercase; color: var(--muted);
    margin: 72px 0 20px; display: flex; align-items: center; gap: 12px;
  }
  .section-title::after { content: ""; flex: 1; height: 1px; background: var(--border); }

  .feat-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 12px;
  }
  .feat {
    display: flex; gap: 12px; align-items: flex-start;
    background: var(--glass); border: 1px solid var(--border);
    border-radius: 12px; padding: 16px 18px; backdrop-filter: blur(10px);
    transition: border-color .2s, transform .2s;
  }
  .feat:hover { border-color: var(--accent); transform: translateY(-2px); }
  /* during the shuffle animation the layout transform fights the hover lift,
     so hover movement is suspended while a shuffle runs */
  .feat.shuffling { transition: border-color .2s; pointer-events: none; }
  .feat .tick { color: var(--accent2); font-family: var(--mono); font-weight: 700; }
  .feat b { display: block; font-size: .92rem; margin-bottom: 4px; }
  .feat p { color: var(--muted); font-size: .82rem; line-height: 1.5; }
  .feat code {
    font-family: var(--mono); font-size: .76rem; color: var(--accent);
    background: rgba(125,211,252,.09); padding: 1px 5px; border-radius: 5px;
  }

  /* ---- resolver spec card (with hover glow ring) ---- */
  /* NOTE: .rcard intentionally has NO overflow:hidden. The glow ring is
     painted 1px OUTSIDE the card box (inset:-1px, radius 15px = card radius
     + 1px) so it blankets the card's own border with no corner slivers —
     and an outward ring is clipped by overflow:hidden. Removing it is safe:
     the rows are transparent, nothing was relying on it. */
  .rcard {
    position: relative;
    background: var(--glass); border: 1px solid var(--border);
    border-radius: 14px; backdrop-filter: blur(10px);
    transition: box-shadow .4s ease, border-color .35s ease;
  }
  .rcard .rrow {
    display: flex; align-items: baseline; justify-content: space-between;
    gap: 18px; padding: 12px 18px;
    border-bottom: 1px solid var(--border);
    font-family: var(--mono); font-size: .78rem;
    position: relative; z-index: 1;
  }
  .rcard .rrow:last-child { border-bottom: none; }
  .rcard .k { color: var(--muted); white-space: nowrap; }
  .rcard .v { color: var(--text); text-align: right; }
  .rcard .v code { color: var(--accent); }
  .rcard .v.good { color: var(--accent2); }

  /* ---- glow-ring tweak knobs -------------------------------------------
     Spin speed ......... animation: glow-spin 4s linear infinite  (.rcard:hover::before)
     Ring thickness ...... padding: 1.5px                         (.rcard::before)
     Ring colors/order ... conic-gradient(...) color list         (.rcard::before)
     Halo reach .......... 28px / 60px blur values                (.rcard:hover box-shadow)
     Halo brightness ..... .35 / .25 alphas                       (.rcard:hover box-shadow)
     Halo tint ........... the two rgba() colors (near=cyan, far=green)
     Fade-in speed ....... transition: opacity .35s ease          (.rcard::before)
     Corner coverage ..... inset: -1px / border-radius: 15px      — grows the ring
                           1px outward past the card's own border so no sliver of
                           the glass border peeks through at the corners. If jank
                           survives on high-DPI, bump to -2px / 16px.
     ---------------------------------------------------------------------- */
  .rcard::before {
    content: "";
    position: absolute; inset: -1px;
    border-radius: 15px;
    padding: 1.5px;
    background: conic-gradient(from var(--glow-angle),
      #7dd3fc, #86efac, #f0abfc, #38bdf8, #7dd3fc);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
            mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
            mask-composite: exclude;
    opacity: 0;
    transition: opacity .35s ease;
    pointer-events: none;
    z-index: 2;
  }
  .rcard:hover { border-color: transparent; }
  .rcard:hover::before {
    opacity: 1;
    animation: glow-spin 4s linear infinite;
  }
  @keyframes glow-spin { to { --glow-angle: 360deg; } }
  .rcard:hover {
    box-shadow:
      0 0 28px -6px rgba(125, 211, 252, .35),
      0 0 60px -12px rgba(134, 239, 172, .25);
  }
  @media (prefers-reduced-motion: reduce) {
    .rcard:hover::before { animation: none; } /* static gradient ring, no spin */
  }

  /* ---- query box ---- */
  .query-box {
    background: var(--glass); border: 1px solid var(--border);
    border-radius: 14px; padding: 24px; margin-top: 22px; backdrop-filter: blur(10px);
  }
  .query-box h2 { font-size: 1rem; font-family: var(--mono); margin-bottom: 14px; color: var(--text); }
  .row { display: flex; gap: 10px; }
  input, select {
    flex: 1; min-width: 0; background: rgba(3, 6, 12, .8); color: var(--text);
    border: 1px solid var(--border); border-radius: 10px;
    padding: 12px 14px; font-family: var(--mono); font-size: .9rem;
  }
  input:focus, select:focus, button:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
  button {
    background: linear-gradient(90deg, #38bdf8, #86efac);
    color: #04121c; border: none; border-radius: 10px; padding: 12px 22px;
    font-weight: 700; cursor: pointer; transition: transform .1s;
  }
  button:hover { transform: translateY(-1px); }
  button:disabled { opacity: .5; cursor: wait; }
  .result {
    margin-top: 14px; font-family: var(--mono); font-size: .82rem;
    color: var(--muted); white-space: pre-wrap; word-break: break-all;
    max-height: 220px; overflow-y: auto;
  }
  .ok { color: var(--accent2); } .err { color: #fb7185; }
  .warn { color: #f0abfc; }
  .muted { color: var(--muted); }
  .cd-row {
    display: flex; align-items: center; gap: 8px;
    margin-top: 12px; font-family: var(--mono); font-size: .74rem; color: var(--muted);
  }
  .cd-row input[type="checkbox"] {
    flex: none; width: 15px; height: 15px; min-width: 0;
    accent-color: var(--accent2); cursor: pointer;
    padding: 0; border-radius: 4px;
  }
  .cd-row label { cursor: pointer; user-select: none; }
  .cd-row code {
    color: var(--accent); font-size: .68rem;
    background: rgba(125,211,252,.09); padding: 1px 5px; border-radius: 5px;
  }
  .verify {
    margin-top: 14px; font-family: var(--mono); font-size: .72rem; color: var(--muted);
  }
  .verify a { color: var(--accent); text-decoration: none; }
  .verify a:hover { text-decoration: underline; }

  @media (max-width: 560px) {
    .row { flex-wrap: wrap; }
    .row input { flex-basis: 100%; }
    .row select { flex: 1; }
    .row button { flex: 0 0 auto; }
    .hero { padding: 48px 0 28px; }
    .rcard .rrow { flex-direction: column; gap: 2px; }
    .rcard .v { text-align: left; }
  }

  /* ---- setup ---- */
  .setup {
    margin-top: 22px; border: 1px solid var(--border);
    border-radius: 14px; overflow: hidden; background: rgba(3, 6, 12, .6);
  }
  .setup .tabbar { display: flex; flex-wrap: wrap; border-bottom: 1px solid var(--border); background: rgba(255,255,255,.03); }
  .setup .tab {
    background: none; border: none; border-bottom: 2px solid transparent;
    border-radius: 0; padding: 12px 16px;
    font-family: var(--mono); font-size: .78rem; font-weight: 400;
    color: var(--muted); cursor: pointer; transition: color .15s;
    transform: none;
  }
  .setup .tab:focus { outline: none; }
  .setup .tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .setup .tab:hover { color: var(--text); transform: none; }
  .setup .tab.active { color: var(--accent); border-bottom-color: var(--accent); }
  .panel { position: relative; }
  .copy-btn {
    position: absolute; top: 12px; right: 14px;
    background: rgba(13, 17, 28, .92); color: var(--muted);
    border: 1px solid var(--border); border-radius: 7px;
    padding: 5px 12px;
    font-family: var(--mono); font-size: .68rem; font-weight: 400;
    cursor: pointer; transform: none; transition: color .15s, border-color .15s;
  }
  .copy-btn:hover { color: var(--accent); border-color: var(--accent); transform: none; }
  .copy-btn.copied { color: var(--accent2); border-color: var(--accent2); }
  pre {
    margin: 0; padding: 20px 22px; overflow-x: auto;
    font-family: var(--mono); font-size: .8rem; line-height: 1.7;
    color: #cde3f8;
  }

  /* ---- privacy note ---- */
  .note {
    background: var(--glass); border: 1px solid var(--border);
    border-radius: 14px; padding: 20px 22px; backdrop-filter: blur(10px);
    font-size: .9rem; line-height: 1.7; color: var(--muted);
  }
  .note b { color: var(--text); }
  .note p + p { margin-top: 10px; }
  .note a { color: var(--accent); text-decoration: none; }
  .note a:hover { text-decoration: underline; }

  footer { color: var(--muted); font-size: .8rem; text-align: center; padding: 56px 0 32px; margin-top: auto; font-family: var(--mono); }
  footer code { color: var(--text); }
`;

// ---------- live status probe script (shared by landing + 404 pages) ----------
const STATUS_SCRIPT = `
  // Honest status badge: probe our own DoH endpoint once on load.
  // DoT shares fate with DoH here (both proxied by the same nginx backend),
  // so a DoH answer is treated as "everything is up".
  (async () => {
    const el = document.getElementById('status-badge');
    if (!el) return;
    try {
      const r = await fetch('/dns-query?name=dns.vinnyp.xyz&type=A',
                            { headers: { accept: 'application/dns-json' } });
      const j = await r.json();
      if (j.Status !== 0 || !Array.isArray(j.Answer) || j.Answer.length === 0) {
        throw new Error('unexpected DNS answer');
      }
    } catch {
      el.textContent = '● resolver unreachable';
      el.classList.add('down');
    }
  })();
`;

// ---------- landing page ----------
const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>dns.vinnyp.xyz — Private DNS over HTTPS &amp; TLS</title>
<meta name="description" content="Encrypted, log-free DNS resolver speaking DNS-over-HTTPS (RFC 8484) and DNS-over-TLS (RFC 7858), with post-quantum crypto, ECH and HTTP/3.">
<meta name="theme-color" content="#05070f">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%2305070f'/%3E%3Ccircle cx='32' cy='32' r='17' fill='none' stroke='%2386efac' stroke-opacity='.3' stroke-width='2'/%3E%3Ccircle cx='32' cy='32' r='9' fill='%2386efac'/%3E%3Ccircle cx='44' cy='20' r='4' fill='%237dd3fc'/%3E%3C/svg%3E" type="image/svg+xml">
<!-- Open Graph / social preview cards (used by messaging apps, Discord, Slack,
     search engines... not just Twitter) -->
<meta property="og:type" content="website">
<meta property="og:title" content="dns.vinnyp.xyz — Private DNS over HTTPS &amp; TLS">
<meta property="og:description" content="Encrypted, log-free DNS resolver speaking DNS-over-HTTPS (RFC 8484) and DNS-over-TLS (RFC 7858), with post-quantum crypto, ECH and HTTP/3.">
<meta property="og:url" content="https://dns.vinnyp.xyz/">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="dns.vinnyp.xyz — Private DNS over HTTPS &amp; TLS">
<meta name="twitter:description" content="Encrypted, log-free DNS resolver speaking DNS-over-HTTPS (RFC 8484) and DNS-over-TLS (RFC 7858), with post-quantum crypto, ECH and HTTP/3.">
<style>${STYLE}</style>
</head>
<body>
<div class="blobs"><div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div><div class="blob b4"></div></div>
<div class="grain"></div>
<div class="wrap">

  <header>
    <div class="logo"><div class="dot"></div> dns.vinnyp.xyz</div>
    <div class="status" id="status-badge">● DoH + DoT online</div>
  </header>

  <section class="hero">
    <h1>Encrypted DNS.<br><span class="grad">No logs. No tracking.</span></h1>
    <p>An encrypted recursive resolver with no logs and no tracking,
       hardened for the post-quantum era. Served over both TLS transports:</p>
    <div class="protos">
      <div class="chip"><b>DoH</b> · DNS-over-HTTPS · RFC 8484 · <span style="color:var(--accent)">/dns-query</span></div>
      <div class="chip"><b>DoT</b> · DNS-over-TLS · RFC 7858 · <span style="color:var(--accent)">port 853</span></div>
    </div>

    <div class="term">
      <div class="term-bar"><i></i><i></i><i></i><span>~/dns — ssh</span></div>
      <div class="term-body">
        <div><span class="prompt">$</span> <span id="typed"></span><span class="caret"></span></div>
        <div id="termout" hidden>
<div class="t-header">; &lt;&lt;&gt;&gt; DiG 9.20 &lt;&lt;&gt;&gt; dns.vinnyp.xyz example.com A +https
;; global options: +cmd
;; Got answer:
;; -&gt;&gt;HEADER&lt;&lt;- opcode: QUERY, status: <span class="t-val">NOERROR</span>, id: 23157
;; flags: <span class="t-flag">qr rd ra ad</span>; QUERY: 1, ANSWER: 1, AUTHORITY: 0, ADDITIONAL: 1

<span class="t-qsec">;; QUESTION SECTION:</span>
;<span class="t-name">example.com.</span>				IN	A

<span class="t-qsec">;; ANSWER SECTION:</span>
<span class="t-name">example.com.</span>		3600	IN	A	<span class="t-val">93.184.215.14</span>

<span class="t-qsec">;; Query time:</span> 14 msec
<span class="t-qsec">;; SERVER:</span> dns.vinnyp.xyz (https://dns.vinnyp.xyz/dns-query)
<span class="t-qsec">;; WHEN:</span> <span id="term-when"></span>
<span class="t-qsec">;; MSG SIZE  rcvd:</span> 64</div>
      </div>
    </div>
  </section>

  <div class="section-title">// security &amp; stack</div>
  <div class="feat-grid" id="featgrid">
    <div class="feat"><span class="tick">✓</span><div><b>DNS-over-HTTPS</b><p>Standard DoH endpoint at <code>/dns-query</code> — wireformat and JSON, works in any browser or OS.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>DNS-over-TLS</b><p>Classic TLS resolver on <code>port 853</code> for Android Private DNS, stubby and unbound upstreams.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>TLS 1.3</b><p>Modern-only handshakes — no legacy ciphers, forward secrecy built in.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>Post-quantum crypto</b><p>Hybrid key exchange: <code>X25519MLKEM768</code> and <code>SecP256r1MLKEM768</code>.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>Encrypted Client Hello</b><p>ECH conceals the SNI, so observers can't see which host you connect to.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>QUIC / HTTP-3</b><p>Faster handshakes and no head-of-line blocking on lossy networks.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>Unbound + DNSSEC</b><p>Recursive resolution with signature validation — forged answers rejected.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>QNAME minimisation</b><p>Each nameserver sees only its slice of the query, never the full name.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>No logging</b><p>Queries are never logged, stored or shared. Nothing to leak or sell.</p></div></div>
    <div class="feat"><span class="tick">✓</span><div><b>Pi-hole integration</b><p>Ads and trackers blocked at the resolver, before any connection is made.</p></div></div>
  </div>

  <div class="section-title">// the resolver</div>
  <div class="rcard">
    <div class="rrow"><span class="k">transports</span><span class="v">DoH (RFC 8484) · <code>/dns-query</code> &nbsp;·&nbsp; DoT (RFC 7858) · <code>:853</code></span></div>
    <div class="rrow"><span class="k">dnssec validation</span><span class="v good">enabled — bogus chains rejected</span></div>
    <div class="rrow"><span class="k">qname minimisation</span><span class="v good">enabled</span></div>
    <div class="rrow"><span class="k">filtering</span><span class="v">ads &amp; trackers blocked (pi-hole)</span></div>
    <div class="rrow"><span class="k">tls</span><span class="v">1.3-only · hybrid post-quantum · ECH · HTTP/3</span></div>
    <div class="rrow"><span class="k">query logging</span><span class="v good">none — nothing stored or shared</span></div>
    <div class="rrow"><span class="k">json api</span><span class="v">GET /dns-query · <code>?name=&amp;type=&amp;cd</code></span></div>
  </div>

  <div class="section-title">// try it live</div>
  <div class="query-box">
    <h2>$ resolve something</h2>
    <form class="row" id="qform" action="#" method="get">
      <label class="sr-only" for="name">Domain to resolve</label>
      <input id="name" placeholder="example.com" value="example.com" spellcheck="false" autocomplete="off">
      <label class="sr-only" for="type">Record type</label>
      <select id="type">
        <option>A</option><option>AAAA</option><option>CNAME</option>
        <option>MX</option><option>TXT</option><option>HTTPS</option>
        <option>DS</option><option>DNSKEY</option>
      </select>
      <button id="go" type="submit">Resolve</button>
    </form>
    <div class="cd-row">
      <input type="checkbox" id="cdflag">
      <label for="cdflag">bypass validation <code>(+cd)</code> — accept bogus DNSSEC</label>
    </div>
    <div class="result" id="result" aria-live="polite">Type a domain to send a live query through this resolver.</div>
    <p class="verify">want independent proof? run your own checks:
      <a href="https://dnscheck.tools/" target="_blank" rel="noopener noreferrer">dnscheck.tools</a> ·
      <a href="https://dnsleaktest.com/" target="_blank" rel="noopener noreferrer">dnsleaktest.com</a></p>
  </div>

  <div class="section-title">// setup</div>
  <div class="setup">
    <div class="tabbar" role="tablist" aria-label="Setup instructions">
      <button class="tab active" type="button" role="tab" aria-selected="true" data-t="0">browser / os · doh</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-t="1">android · dot</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-t="2">dot clients</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-t="3">dnscrypt-proxy</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-t="4">curl</button>
    </div>
    <div class="panel" role="tabpanel" id="p0">
      <button class="copy-btn" type="button" aria-label="Copy snippet">copy</button>
      <pre id="c0">Use automatic: https://dns.vinnyp.xyz/dns-query
Firefox: Settings → Privacy → DNS over HTTPS → Custom → paste the URL above.
iOS / macOS: Settings → DNS → add https://dns.vinnyp.xyz/dns-query
Windows: Settings → Network → Adapter → DNS → Encrypted (DoH) → enter dns.vinnyp.xyz</pre>
    </div>
    <div class="panel" role="tabpanel" id="p1" hidden>
      <button class="copy-btn" type="button" aria-label="Copy snippet">copy</button>
      <pre id="c1">In Settings → Network → Private DNS, choose
"Private DNS provider hostname" and enter:

  dns.vinnyp.xyz

(Android Private DNS uses DNS-over-TLS on port 853.)</pre>
    </div>
    <div class="panel" role="tabpanel" id="p2" hidden>
      <button class="copy-btn" type="button" aria-label="Copy snippet">copy</button>
      <pre id="c2"># kdig (test a DoT query)
kdig -d +tls dns.vinnyp.xyz example.com A

# stubby.yml
- address: dns.vinnyp.xyz:853
  tls_auth_name: "dns.vinnyp.xyz"

# unbound.conf (forward over DoT)
forward-zone:
  name: "."
  forward-tls-upstream: yes
  forward-addr: dns.vinnyp.xyz@853#dns.vinnyp.xyz</pre>
    </div>
    <div class="panel" role="tabpanel" id="p3" hidden>
      <button class="copy-btn" type="button" aria-label="Copy snippet">copy</button>
      <pre id="c3">[doh]
server_names = ['vinnyp']

server = 'https://dns.vinnyp.xyz/dns-query'</pre>
    </div>
    <div class="panel" role="tabpanel" id="p4" hidden>
      <button class="copy-btn" type="button" aria-label="Copy snippet">copy</button>
      <pre id="c4">curl -sH 'accept: application/dns-json' \\
  'https://dns.vinnyp.xyz/dns-query?name=example.com&type=A'</pre>
    </div>
  </div>

  <div class="section-title">// privacy</div>
  <div class="note">
    <p><b>No logs, period.</b> Queries sent through this resolver are not logged,
       stored or shared. Nothing about which domains you look up, when, or from
       which address is written to disk by the resolver, and there is no
       analytics, profiling or resale of anything — there is simply nothing to sell.</p>
    <p>This page sets no cookies, loads no third-party resources, and sends no
       telemetry. nginx access logging is disabled for this site.</p>
    <p>Questions, reports, or abuse complaints:
       <a href="mailto:dns-contact.tfkzf@simplelogin.com">dns-contact.tfkzf@simplelogin.com</a></p>
  </div>

  <footer>operated by <code>vinnyp</code> · DoH RFC 8484 · DoT RFC 7858<br>
    uptime <span id="uptime">—</span></footer>
</div>

<script>
(function () {
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };

  var $ = function (id) { return document.getElementById(id); };

  // Every feature block below is wrapped so one failure cannot kill the rest.

  // ---- URL state: keep name/type/cd in the hash so queries are shareable ----
  // Written only when the resolve button is clicked (no per-keystroke churn),
  // but read on load and on back/forward navigation. All parameters are
  // ALWAYS encoded — even the defaults — so a shared URL reproduces the exact
  // query no matter what the visitor had selected before.
  try {
    var nameEl = $('name'), typeEl = $('type'), cdEl = $('cdflag');

    var writeHash = function () {
      var p = new URLSearchParams();
      var n = nameEl.value.trim();
      if (n) p.set('name', n);
      p.set('type', typeEl.value);
      if (cdEl.checked) p.set('cd', '1');
      var s = p.toString();
      history.replaceState(null, '', s ? '#' + s : location.pathname);
    };

    var readHash = function () {
      if (location.hash.length < 2) return;
      var p = new URLSearchParams(location.hash.slice(1));
      var n = p.get('name'), t = p.get('type'), cd = p.get('cd');
      if (n) nameEl.value = n;
      if (t) {
        var tu = t.toUpperCase();
        for (var i = 0; i < typeEl.options.length; i++) {
          if (typeEl.options[i].value === tu) { typeEl.value = tu; break; }
        }
      }
      cdEl.checked = (cd === '1' || cd === 'true');
    };

    readHash();
    window.addEventListener('hashchange', readHash);
  } catch (e) { console.error('url state:', e); }

  // ---- submit handler FIRST: must exist even if everything else fails ----
  try {
    $('qform').addEventListener('submit', function (e) {
      e.preventDefault(); // never allow a native page reload
      var name = $('name').value.trim().replace(/\\.+$/, '');
      var type = $('type').value;
      var cd = $('cdflag').checked;
      var btn = $('go');
      var outEl = $('result');

      try { writeHash(); } catch (e2) {}

      if (!name) return;
      btn.disabled = true;
      outEl.textContent = 'Querying ' + name + ' …';

      var url = '/dns-query?name=' + encodeURIComponent(name) + '&type=' + type;
      if (cd) url += '&cd=true';

      fetch(url, { headers: { accept: 'application/dns-json' } })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j.Status === 2) {
            throw new Error(cd
              ? 'SERVFAIL even with CD — resolver could not produce any answer'
              : 'SERVFAIL — resolver refused this answer (often deliberately broken DNSSEC). Try the +cd checkbox.');
          }
          if (j.Status !== 0) {
            throw new Error('DNS status ' + j.Status + (j.Comment ? ' (' + j.Comment + ')' : ''));
          }
          var answers = (j.Answer || []).map(function (a) { return a.data; });
          var empty = answers.length === 0;

          // ---- DNSSEC interpretation -------------------------------------
          // The AD (Authenticated Data) flag is set by the validating resolver
          // when THE RESPONSE was verified against the chain of trust — and
          // that includes negative responses: a signed zone publishes NSEC/
          // NSEC3 records that cryptographically prove the NON-EXISTENCE of a
          // record type. So "no answers + AD:true" is an authenticated denial
          // of existence, not a phantom validation of invisible records.
          //
          // IMPORTANT: AD === false does NOT prove a domain is unsigned. It
          // means "this response is not flagged validated" — the domain may be
          // unsigned, or the flag was dropped between resolver and browser
          // (cache hops don't always preserve it). The definitive test for a
          // domain's signing status is a DS lookup: the DS record sits in the
          // parent zone, so its (validated) presence or absence tells the truth.
          var secLine = '';
          if (type === 'DS') {
            // DS interpreter: the authoritative signing-status check.
            if (j.AD === true && !empty) {
              secLine = '\\n  <span class="ok">✓ DNSSEC: DS present and validated — domain is signed</span>';
            } else if (j.AD === true && empty) {
              secLine = '\\n  <span class="ok">✓ DNSSEC: validated — cryptographically proven UNSIGNED</span>' +
                        '\\n  <span class="muted">(the parent zone proves no DS record exists)</span>';
            } else {
              secLine = '\\n  <span class="warn">• DNSSEC: signing status unconfirmed —</span>' +
                        '\\n  <span class="warn">  answer not flagged validated (unsigned response path)</span>';
            }
          } else if (cd) {
            secLine = j.AD === true
              ? '\\n  <span class="ok">✓ DNSSEC: chain of trust validated</span>'
              : '\\n  <span class="warn">• DNSSEC: validation disabled (cd) — unverified answer</span>';
          } else if (j.AD === true) {
            secLine = empty
              ? '\\n  <span class="ok">✓ DNSSEC: authenticated denial — validated proof</span>' +
                '\\n  <span class="ok">  that no ' + esc(type) + ' records exist</span>'
              : '\\n  <span class="ok">✓ DNSSEC: chain of trust validated</span>';
          } else if (j.AD === false) {
            secLine = empty
              ? '\\n  <span class="warn">• DNSSEC: no records found, response not flagged</span>' +
                '\\n  <span class="warn">  validated (unsigned path, or flag dropped in transit)</span>'
              : '\\n  <span class="warn">• DNSSEC: not flagged validated — unsigned domain,</span>' +
                '\\n  <span class="warn">  or flag dropped in transit. A DS lookup tells you which.</span>';
          }
          // j.AD undefined: backend didn't relay the flag — show nothing.

          var out = '<span class="ok">✓</span> ' + esc(name) + ' →\\n';
          if (!empty) {
            out += answers.map(function (a) { return '  <span class="ok">' + esc(a) + '</span>'; }).join('\\n');
          } else {
            out += '  <span class="muted">(no ' + esc(type) + ' records)</span>';
          }
          out += secLine;
          outEl.innerHTML = out;
        })
        .catch(function (err) {
          outEl.innerHTML = '<span class="err">✗ Query failed:</span> ' + esc(err.message) +
            '\\nIf this is unexpected, check that your DoH backend serves JSON responses at /dns-query.';
        })
        .finally(function () { btn.disabled = false; });
    });
  } catch (e) { console.error('submit handler:', e); }

  // ---- clipboard helper + copy buttons on setup snippets ----
  try {
    var copyText = function (text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text);
      }
      return new Promise(function (resolve, reject) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy') ? resolve() : reject(new Error('copy failed'));
        } catch (err) {
          reject(err);
        } finally {
          ta.remove();
        }
      });
    };

    document.querySelectorAll('.setup .copy-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pre = btn.parentElement.querySelector('pre');
        if (!pre) return;
        copyText(pre.textContent).then(function () {
          btn.textContent = 'copied ✓';
          btn.classList.add('copied');
          setTimeout(function () {
            btn.textContent = 'copy';
            btn.classList.remove('copied');
          }, 1400);
        }).catch(function () {
          btn.textContent = 'select & ctrl-c';
          setTimeout(function () { btn.textContent = 'copy'; }, 2400);
        });
      });
    });
  } catch (e) { console.error('copy buttons:', e); }

  // ---- features-grid easter egg: click a card, all cards shuffle ----
  // An unhinted toy. Uses the FLIP technique (First-Last-Invert-Play):
  // measure old positions, reorder the DOM, measure new positions, then
  // animate each card from its old spot. Cards are not focusable and get no
  // aria roles, so keyboard/screen-reader users are completely unaffected.
  try {
    var grid = $('featgrid');
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var shuffling = false;

    var shuffle = function (arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      }
      return arr;
    };

    // stable keys ONCE, up front — before any position is ever measured
    Array.prototype.forEach.call(grid.children, function (c, i) {
      c.dataset.key = 'k' + i;
    });

    grid.addEventListener('click', function () {
      if (shuffling) return;
      shuffling = true;
      try {
        var cards = Array.prototype.slice.call(grid.children);
        var first = {};
        cards.forEach(function (c) { first[c.dataset.key] = c.getBoundingClientRect(); });

        // reorder the DOM
        shuffle(cards).forEach(function (c) { grid.appendChild(c); });

        // animate from old positions to new ones
        cards.forEach(function (c) {
          c.classList.add('shuffling');
          var f = first[c.dataset.key];
          if (!f) { c.classList.remove('shuffling'); return; }
          var l = c.getBoundingClientRect();
          var dx = f.left - l.left, dy = f.top - l.top;
          if ((dx === 0 && dy === 0) || reducedMotion || !c.animate) {
            c.classList.remove('shuffling');
            return;
          }
          c.animate([
            { transform: 'translate(' + dx + 'px,' + dy + 'px)' },
            { transform: 'translate(0,0)' }
          ], {
            duration: 380,
            easing: 'cubic-bezier(.2,.8,.25,1)'
          }).onfinish = function () { c.classList.remove('shuffling'); };
        });
      } catch (err) {
        console.error('shuffle run:', err);
        Array.prototype.forEach.call(grid.children, function (c) {
          c.classList.remove('shuffling');
        });
      } finally {
        // re-arm no matter what — even if something above throws
        setTimeout(function () { shuffling = false; }, 450);
      }
    });
  } catch (e) { console.error('shuffle setup:', e); }

  // ---- terminal typing animation (static for reduced motion) ----
  try {
    var OUTPUT_PAUSE_MS = 8000;

    var showTermOutput = function () {
      $('termout').hidden = false;
      var w = $('term-when');
      if (w) w.textContent = new Date().toUTCString().replace('GMT', 'UTC');
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('typed').textContent = "dig dns.vinnyp.xyz example.com A +https";
      showTermOutput();
    } else {
      (async function runTerm() {
        var cmd = "dig dns.vinnyp.xyz example.com A +https";
        var typed = $('typed');
        var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
        while (true) {
          typed.textContent = '';
          $('termout').hidden = true;
          await sleep(450);
          for (var i = 0; i < cmd.length; i++) {
            typed.textContent += cmd[i];
            await sleep(28 + Math.random() * 42);
          }
          await sleep(320);
          showTermOutput();
          await sleep(OUTPUT_PAUSE_MS);
        }
      })();
    }
  } catch (e) { console.error('terminal:', e); }

  // ---- setup tabs (keyboard + screen-reader friendly) ----
  try {
    var tabs = Array.prototype.slice.call(document.querySelectorAll('.setup .tab'));
    var panels = Array.prototype.slice.call(document.querySelectorAll('.setup .panel'));
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        tabs.forEach(function (x) {
          x.classList.toggle('active', x === t);
          x.setAttribute('aria-selected', x === t ? 'true' : 'false');
        });
        panels.forEach(function (p, i) { p.hidden = i !== Number(t.dataset.t); });
      });
    });
  } catch (e) { console.error('tabs:', e); }

  // ---- uptime (live-ticking: refreshed every 30s) ----
  try {
    var refreshUptime = function () {
      fetch('/healthz').then(function (r) { return r.json(); }).then(function (h) {
        var s = Math.floor(h.uptime_s % 60), m = Math.floor(h.uptime_s / 60) % 60,
            d = Math.floor(h.uptime_s / 86400), hr = Math.floor(h.uptime_s / 3600) % 24;
        $('uptime').textContent =
          (d ? d + 'd ' : '') + hr + 'h ' + m + 'm ' + s + 's';
      }).catch(function () {});
    };
    refreshUptime();
    setInterval(refreshUptime, 30000);
  } catch (e) { console.error('uptime:', e); }

  ${STATUS_SCRIPT}
})();
</script>
</body>
</html>`;

// ---------- 404 page ----------
const NOT_FOUND = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>404 — record not found · dns.vinnyp.xyz</title>
<meta name="theme-color" content="#05070f">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%2305070f'/%3E%3Ccircle cx='32' cy='32' r='17' fill='none' stroke='%2386efac' stroke-opacity='.3' stroke-width='2'/%3E%3Ccircle cx='32' cy='32' r='9' fill='%2386efac'/%3E%3Ccircle cx='44' cy='20' r='4' fill='%237dd3fc'/%3E%3C/svg%3E" type="image/svg+xml">
<style>${STYLE}
  .nf-hero {
    flex: 1; display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    text-align: center; padding: 60px 0 20px;
  }
  .nf-code {
    font-family: var(--mono); font-size: clamp(4.5rem, 17vw, 8.5rem);
    font-weight: 700; line-height: 1; letter-spacing: -.04em;
    background: linear-gradient(90deg, #38bdf8, #86efac, #f0abfc);
    background-size: 200% 100%;
    -webkit-background-clip: text; background-clip: text; color: transparent;
    animation: shimmer 6s linear infinite;
    margin-bottom: 26px;
  }
  .nf-msg { color: var(--muted); font-size: 1.05rem; margin-bottom: 22px; }
  .nf-dig {
    font-family: var(--mono); font-size: .84rem; color: var(--muted);
    background: var(--glass); border: 1px solid var(--border); border-radius: 12px;
    padding: 16px 20px; margin-bottom: 34px; text-align: left;
    white-space: pre; line-height: 1.7; backdrop-filter: blur(10px);
  }
  .nf-dig .nx { color: #fb7185; font-weight: 700; }
  .nf-dig .acc { color: var(--accent); }
  .nf-back {
    display: inline-block; color: #04121c; text-decoration: none; font-weight: 700;
    background: linear-gradient(90deg, #38bdf8, #86efac);
    border-radius: 10px; padding: 12px 24px; transition: transform .1s;
  }
  .nf-back:hover { transform: translateY(-1px); }
</style>
</head>
<body>
<div class="blobs"><div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div><div class="blob b4"></div></div>
<div class="grain"></div>
<div class="wrap">

  <header>
    <a class="logo" href="/"><div class="dot"></div> dns.vinnyp.xyz</a>
    <div class="status" id="status-badge">● DoH + DoT online</div>
  </header>

  <section class="nf-hero">
    <div class="nf-code">404</div>
    <p class="nf-msg">The page you asked for doesn't exist — neither does its DNS record.</p>
    <div class="nf-dig">$ dig the-page-you-wanted.vinnyp.xyz

;; ->>HEADER&lt;&lt;- opcode: QUERY, status: <span class="nx">NXDOMAIN</span>, id: 51221
;; ANSWER SECTION: <span class="acc">(empty)</span></div>
    <a class="nf-back" href="/">← back to the resolver</a>
  </section>

  <footer>operated by <code>vinnyp</code> · DoH RFC 8484 · DoT RFC 7858</footer>
</div>
<script>${STATUS_SCRIPT}</script>
</body>
</html>`;

// ---------- ETags: pages are compile-time constants, so hash once at startup ----------
function etagOf(body) {
  return '"' + crypto.createHash("sha256").update(body).digest("hex").slice(0, 16) + '"';
}
const PAGE_ETAG = etagOf(PAGE);
const NF_ETAG = etagOf(NOT_FOUND);

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURE, ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  if (path === "/" || path === "/index.html") {
    if (req.headers["if-none-match"] === PAGE_ETAG) {
      return send(res, 304, "", { etag: PAGE_ETAG });
    }
    return send(res, 200, PAGE, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=60",
      etag: PAGE_ETAG,
    });
  }

  if (path === "/healthz") {
    return send(res, 200, JSON.stringify({
      status: "ok",
      uptime_s: Math.floor((Date.now() - STARTED_AT) / 1000),
    }), { "content-type": "application/json" });
  }

  if (path === "/robots.txt") {
    return send(res, 200, "User-agent: *\nDisallow:\n", { "content-type": "text/plain" });
  }

  if (path === "/favicon.ico" || path === "/favicon.svg") {
    return send(res, 200, FAVICON_SVG, {
      "content-type": "image/svg+xml",
      "cache-control": "public, max-age=86400",
    });
  }

  return send(res, 404, NOT_FOUND, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "public, max-age=60",
    etag: NF_ETAG,
  });
});

server.listen(PORT, HOST, () => {
  console.log(`landing page listening on http://${HOST}:${PORT} (inline SVG favicon)`);
});

process.on("SIGINT", () => server.close(() => process.exit(0)));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
