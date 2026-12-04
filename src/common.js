// Browser-side shared helpers: config, language, branding, storage, small DOM utilities.
import { en } from './locales/en.js';
import { ar } from './locales/ar.js';
import { fillTemplate, localized, hasText } from './messages.js';
import { BUILD_ID } from './build-id.js';
import { hasPin, verifyPin } from './pin.js';

export const LOCALES = { en, ar };

export function safeGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
export function safeSet(key, value) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } }export function safeDel(key) { try { localStorage.removeItem(key); } catch { /* storage unavailable */ } }

/**
 * GitHub Pages lets browsers cache a page for 10 minutes, so right after an update a visitor can get
 * an old HTML file with new scripts (or the reverse). Every build stamps the HTML and the scripts with
 * the same id; if they differ, refresh the cached files once and reload. Returns false when reloading.
 */
export async function ensureFresh() {
  const pageBuild = document.querySelector('meta[name="build"]')?.content;
  if (!pageBuild || pageBuild === BUILD_ID) return true;
  const stamp = `${pageBuild}/${BUILD_ID}`;
  try { if (sessionStorage.getItem('healed') === stamp) return true; sessionStorage.setItem('healed', stamp); } catch { return true; }
  const urls = new Set([location.pathname, 'config.json']);
  performance.getEntriesByType('resource').forEach((e) => { if (/\.(js|css)(\?|$)/.test(e.name)) urls.add(e.name); });
  await Promise.all([...urls].map((u) => fetch(u, { cache: 'reload' }).catch(() => {})));
  location.reload();
  return false;
}

/**
 * Soft PIN lock for the provider pages (see src/pin.js). Resolves once the PIN is right, or at once
 * when no PIN is set or this device unlocked recently. The unlock is remembered for a week and is
 * tied to the current PIN, so changing the PIN locks every device again.
 */
export async function requirePin(config, t) {
  const rec = config.provider?.pin;
  if (!hasPin(rec)) return;
  const fp = rec.hash.slice(0, 16);
  try {
    const ok = JSON.parse(safeGet('pinOk') || 'null');
    if (ok && ok.h === fp && ok.until > Date.now()) return;
  } catch { /* ask for the PIN */ }

  document.body.classList.add('locked');
  const card = document.createElement('section');
  card.id = 'lockCard';
  card.className = 'card';
  card.innerHTML = `<h2>${esc(t('pinTitle'))}</h2><p class="muted">${esc(t('pinHelp'))}</p>
    <form id="pinForm" autocomplete="off">
      <input id="pinInput" type="password" inputmode="numeric" autocomplete="off" maxlength="8" dir="ltr" aria-label="${esc(t('pinTitle'))}">
      <p id="pinError" class="error" role="alert"></p>
      <div class="row"><button type="submit" class="btn primary">${esc(t('pinUnlock'))}</button><a class="btn ghost" href="./">${esc(t('openPublic'))}</a></div>
    </form>`;
  document.querySelector('.wrap').appendChild(card);
  const input = card.querySelector('#pinInput');
  const err = card.querySelector('#pinError');
  input.focus();

  await new Promise((resolve) => {
    card.querySelector('#pinForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      let fails = { n: 0, until: 0 };
      try { fails = JSON.parse(safeGet('pinFails') || '') || fails; } catch { /* none yet */ }
      const wait = Math.ceil((fails.until - Date.now()) / 1000);
      if (wait > 0) { err.textContent = t('pinWait', { s: wait }); return; }
      if (await verifyPin(input.value.trim(), rec)) {
        safeDel('pinFails');
        safeSet('pinOk', JSON.stringify({ h: fp, until: Date.now() + 7 * 86400000 }));
        card.remove();
        document.body.classList.remove('locked');
        resolve();
        return;
      }
      fails.n += 1;
      if (fails.n >= 5) fails.until = Date.now() + 30000 * (fails.n - 4); // slow down guessing
      safeSet('pinFails', JSON.stringify(fails));
      err.textContent = t('pinWrong');
      input.value = '';
      input.focus();
    });
  });
}

/** Lessons mode (teachers and students): no provider contact, no PIN, no setup, a generic week. */
export const isLessons = (config) => config?.mode === 'lessons';

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/**
 * The time zone every Slot is read in. 'auto' (or no value in lessons mode) means this device's own time
 * zone; anything Intl cannot use falls back to UTC instead of crashing the page.
 */
export function timeZoneOf(config) {
  const tz = config?.locale?.timeZone;
  const wanted = tz && tz !== 'auto' ? tz : (tz === 'auto' || isLessons(config) ? deviceTimeZone() : 'UTC');
  try { new Intl.DateTimeFormat('en', { timeZone: wanted }); return wanted; } catch { return 'UTC'; }
}

/** True while the site still runs the shipped sample data. Setup's output never carries this flag. */
export const isTemplate = (config) => config?.template === true;

/** One notice banner (#templateBanner) with a link to Setup. */
export function showNotice(text, linkText) {
  const el = document.getElementById('templateBanner');
  if (!el) return;
  el.textContent = '';
  el.append(`${text} `);
  const a = document.createElement('a');
  a.href = 'setup.html';
  a.textContent = linkText;
  el.append(a);
  el.hidden = false;
}

/** The "this is a template, set it up" banner (client pages). */
export function showTemplateBanner(config, t) {
  if (isTemplate(config)) showNotice(t('templateBanner'), t('startSetup'));
}

/** The page counts as set up once the Provider has a name and at least one way to be contacted. */
export function needsSetup(config) {
  const p = config.provider || {};
  return !(hasText(p.name) && (String(p.whatsapp || '').trim() || String(p.email || '').trim()));
}

/** Set when a Cloudflare backend (functions/api) answers; stays false on plain GitHub Pages. */
export const backend = { available: false };

export async function loadConfig() {
  // ?preview=1 shows the config currently being edited on the setup page (stored by it in this browser).
  if (new URLSearchParams(location.search).get('preview')) {
    try {
      const draft = JSON.parse(safeGet('previewConfig') || 'null');
      if (draft) return draft;
    } catch { /* fall back to the saved config */ }
  }
  // Admin mode: a saved config lives in the backend. On static hosting this call just 404s.
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
      const j = await r.json();
      if (j.backend) { backend.available = true; if (j.config) return j.config; }
    }
  } catch { /* no backend */ }
  const res = await fetch('config.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`config.json: HTTP ${res.status}`);
  return res.json();
}

/** Slots the Provider marked as booked (admin mode only). Never throws. */
export async function loadBooked() {
  if (!backend.available) return [];
  try {
    const r = await fetch('api/booked', { cache: 'no-store' });
    const j = await r.json();
    return Array.isArray(j.booked) ? j.booked : [];
  } catch { return []; }
}

/** Calls an admin API route with the saved password, asking for it (once) when missing or wrong. */
export async function adminFetch(path, { method = 'POST', body } = {}, t) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let pw = safeGet('adminPw');
    if (!pw || attempt > 0) {
      pw = window.prompt(t('adminPrompt'));
      if (!pw) return { ok: false, status: 0, error: 'cancelled' };
    }
    const r = await fetch(path, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${pw}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 401) { safeDel('adminPw'); continue; }
    if (r.ok) safeSet('adminPw', pw);
    let data = {};
    try { data = await r.json(); } catch { /* ignore */ }
    return { ok: r.ok, status: r.status, data, error: data.error };
  }
  return { ok: false, status: 401, error: 'Wrong password' };
}

export function pickLang(config) {
  const available = (config.locale?.languages || ['en']).filter((l) => LOCALES[l]);
  const q = new URLSearchParams(location.search).get('lang');
  for (const c of [q, safeGet('lang'), config.locale?.defaultLanguage, 'en']) {
    if (c && available.includes(c)) return c;
  }
  return available[0] || 'en';
}

export function makeT(lang) {
  return (key, vars = {}) => fillTemplate(LOCALES[lang].ui[key] ?? LOCALES.en.ui[key] ?? key, vars);
}

/** Message templates: per-language override in config.messages, else the locale default. */
export function msgTemplate(config, lang, key) {
  return config.messages?.[lang]?.[key] ?? LOCALES[lang].messages[key];
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function applyI18n(root, t) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
}

/** Sets lang/dir, branding, accent colour, language switcher. Returns { lang, t }. */
export function initShell(config) {
  const lang = pickLang(config);
  const t = makeT(lang);
  const html = document.documentElement;
  html.lang = lang;
  html.dir = LOCALES[lang].dir;
  const brand = config.brand || {};
  if (brand.accent) document.documentElement.style.setProperty('--accent', brand.accent);
  const title = localized(brand.title, lang) || t('defaultTitle');
  document.title = title;
  const $ = (id) => document.getElementById(id);
  if ($('brandTitle')) $('brandTitle').textContent = title;
  if ($('brandTagline')) $('brandTagline').textContent = localized(brand.tagline, lang);
  if ($('brandLogo')) {
    if (brand.logo) { $('brandLogo').src = brand.logo; $('brandLogo').hidden = false; } else { $('brandLogo').hidden = true; }
  }
  const available = (config.locale?.languages || ['en']).filter((l) => LOCALES[l]);
  const other = available.find((l) => l !== lang);
  const btn = $('langBtn');
  if (btn) {
    if (other) {
      btn.hidden = false;
      btn.textContent = LOCALES[other].name; // the language it switches TO, in its own script
      btn.addEventListener('click', () => { safeSet('lang', other); location.reload(); });
    } else btn.hidden = true;
  }
  applyI18n(document, t);
  return { lang, t, providerName: localized(config.provider?.name, lang) };
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}
