// Anonymous usage counts for the PROJECT MAINTAINER (not for Providers): how many sites run this app,
// how often each one is used, and how many anonymous visitors open its links. See docs/telemetry.md.
//
// It sends event NAMES only, grouped by a site id, through GoatCounter (no cookies). It never sends names,
// phone numbers, notes, chosen times or the Provider's contact details. It is off until the maintainer puts a
// GoatCounter site code in TELEMETRY_SITE below, and any site can switch it off with  "telemetry": false
// at the top level of its config.json.

/** The maintainer's GoatCounter site code (the part before .goatcounter.com). Empty = telemetry is off. */
// OFF for now. To switch on, set this to 'lesson-slots': this project's own GoatCounter site (lesson-slots.goatcounter.com),
// separate from appointment-slots.
export const TELEMETRY_SITE = '';
export const TELEMETRY_INFO_URL = 'https://github.com/ali-hamad/lesson-slots/blob/main/docs/telemetry.md';

const CODE_RE = /^[a-z0-9][a-z0-9-]{0,40}$/i;
let enabled = false;
const queue = [];

export const isValidCode = (code) => CODE_RE.test(String(code || '').trim());
export const telemetryActive = () => enabled;

/** A stable, anonymous id for one deployment, e.g. "alice.github.io~clinic" or "book.example.com". */
export function providerId(host, pathname = '') {
  let id = String(host || '').toLowerCase();
  if (id.endsWith('.github.io')) {
    const repo = String(pathname).split('/').filter(Boolean)[0];
    if (repo && !repo.includes('.')) id += `~${repo.toLowerCase()}`;
  }
  return id.replace(/[^a-z0-9.~-]/g, '-').slice(0, 80);
}

export const eventPath = (id, name) => `p/${id}/${name}`;

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost)$/;

/** Returns the GoatCounter address to report to, or '' when telemetry must stay off. */
export function telemetryBase(config, { site = TELEMETRY_SITE, host = '', search = '' } = {}) {
  if (!isValidCode(site)) return '';
  if (config && config.telemetry === false) return ''; // a site can opt out
  if (new URLSearchParams(search).get('preview')) return ''; // previewing in setup is not real usage
  if (LOCAL.test(host)) return '';
  return `https://${String(site).trim().toLowerCase()}.goatcounter.com`;
}

function flush() {
  const gc = window.goatcounter;
  if (!gc || typeof gc.count !== 'function') return;
  while (queue.length) gc.count(queue.shift());
}

export function initTelemetry(config, opts = {}) {
  const host = opts.host ?? location.hostname;
  const base = telemetryBase(config, { site: opts.site ?? TELEMETRY_SITE, host, search: opts.search ?? location.search });
  if (!base) return false;
  enabled = true;
  window.__telemetryId = providerId(host, opts.pathname ?? location.pathname);
  window.goatcounter = { no_onload: true, endpoint: `${base}/count` };
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = `${base}/count`;
  s.dataset.goatcounterSettings = JSON.stringify({ no_onload: true });
  s.onload = flush;
  document.head.appendChild(s);
  return true;
}

export function track(name) {
  if (!enabled) return;
  queue.push({ path: eventPath(window.__telemetryId, name), title: name, event: true });
  flush();
}

/** Shows the short disclosure line on a page (clients and the setup page). */
export function showTelemetryNote(el, text, learnMore) {
  if (!el || !enabled) return;
  el.textContent = '';
  el.append(`${text} `);
  const a = document.createElement('a');
  a.href = TELEMETRY_INFO_URL;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = learnMore;
  el.append(a);
  el.hidden = false;
}
