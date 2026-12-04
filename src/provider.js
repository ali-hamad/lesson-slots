// Provider tool: pick slots, add extra times, set link expiry, send the Offer by WhatsApp / email / share sheet.
import { ensureFresh, loadConfig, initShell, esc, msgTemplate, safeGet, safeSet, safeDel, copyText, needsSetup, backend, loadBooked, adminFetch, requirePin, isTemplate, showNotice, isLessons, timeZoneOf } from './common.js';
import { hasPin, verifyPin, DEFAULT_PIN } from './pin.js';
import { initTelemetry, track } from './telemetry.js';
import { generateSlots, groupByDate, expandRange, isFuture, zonedNow, addDays } from './slots.js';
import { encodeOffer } from './offer.js';
import { formatDay, formatTime, formatSlotList, fillTemplate } from './messages.js';
import { whatsappLink, mailtoLink, looksLikeEmail, isValidPhone, normalizePhone } from './links.js';

const $ = (id) => document.getElementById(id);
const SEL_KEY = 'prov:selected'; // kept for this visit only (sessionStorage)
const DEFAULT_PICK = 2; // how many of today's times start ticked
const EXTRA_KEY = 'prov:extra';
const ATTEMPT_KEY = 'prov:attempt';

async function main() {
  if (!(await ensureFresh())) return;
  const config = await loadConfig();
  const lessons = isLessons(config);
  if (!lessons && needsSetup(config)) { location.replace('setup.html'); return; }
  const { lang, t, providerName } = initShell(config);
  if (!lessons) {
    await requirePin(config, t);
    // One notice, whatever applies: sample data and/or the default PIN, until Setup has changed them.
    const usingDefaultPin = hasPin(config.provider?.pin) && await verifyPin(DEFAULT_PIN, config.provider.pin);
    if (isTemplate(config) && usingDefaultPin) showNotice(t('templatePinBanner'), t('openSetup'));
    else if (isTemplate(config)) showNotice(t('templateBanner'), t('startSetup'));
    else if (usingDefaultPin) showNotice(t('pinDefaultNudge'), t('openSetup'));
  }
  initTelemetry(config);
  track('provider-opened');
  const tz = timeZoneOf(config);
  const cc = config.locale?.defaultCountryCode || '';
  const now = new Date();
  $('tzNote').textContent = t('tz', { tz });
  $('main').hidden = false;

  const base = generateSlots(config.schedule || {}, now, tz);
  let extras = [];
  try { extras = JSON.parse(safeGet(EXTRA_KEY) || '[]').filter((s) => isFuture(s, now, tz)); } catch { /* ignore */ }
  // Admin mode only: times the Provider marked as booked. Shown struck through, never offered.
  const booked = new Set((await loadBooked()).filter((s) => isFuture(s, now, tz)));
  let bookMode = false;
  const merged = () => [...new Set([...base, ...extras, ...booked])].sort();
  let all = merged();

  // Start small: only the next two open times of the first available day are ticked, and the Provider
  // adds what is needed. A reload in the same visit (e.g. coming back from WhatsApp) keeps the selection.
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SEL_KEY) || 'null'); } catch { /* ignore */ }
  const defaultPick = () => {
    const open = all.filter((s) => !booked.has(s));
    const day = open[0]?.slice(0, 10);
    return open.filter((s) => s.startsWith(day)).slice(0, DEFAULT_PICK);
  };
  const selected = new Set(Array.isArray(saved) ? all.filter((s) => saved.includes(s) && !booked.has(s)) : defaultPick());
  let lastLink = '';
  let dirty = false; // true once the Provider hand-edits the message
  let channel = null;

  const pageBase = new URL('./', location.href).href;

  function expiryDate() {
    const v = $('expiry').value;
    let hours = 0;
    if (v === 'custom') {
      const n = Math.max(1, Number($('customN').value) || 0);
      hours = $('customUnit').value === 'd' ? n * 24 : n;
    } else if (v) hours = parseInt(v, 10);
    return hours ? new Date(Date.now() + hours * 3600000) : null;
  }

  const currentSlots = () => all.filter((s) => selected.has(s) && !booked.has(s));
  function buildLink() {
    const expiresAt = expiryDate();
    return pageBase + '#o=' + encodeOffer(currentSlots(), expiresAt ? { expiresAt } : {});
  }
  const buildText = (link) => fillTemplate(msgTemplate(config, lang, 'offer'), {
    provider: providerName, slots: formatSlotList(currentSlots(), lang, (n) => t('everyMin', { n })), link,
  });

  function recipient() {
    const r = $('recipient').value.trim();
    if (looksLikeEmail(r)) return { email: r, phone: '' };
    if (r && isValidPhone(r, cc)) return { email: '', phone: normalizePhone(r, cc) };
    return { email: '', phone: '' };
  }
  function hrefs(text) {
    const r = recipient();
    const subj = fillTemplate(msgTemplate(config, lang, 'offerSubject'), { provider: providerName });
    return { wa: whatsappLink(r.phone, text), mail: mailtoLink(r.email, subj, text) };
  }

  /** Rebuilds the link and message. If the text was hand-edited, only the link inside it is replaced. */
  function refresh() {
    const link = buildLink();
    if (!dirty || !$('msg').value) {
      $('msg').value = buildText(link);
      dirty = false;
    } else if (lastLink && $('msg').value.includes(lastLink)) {
      $('msg').value = $('msg').value.replace(lastLink, link);
    }
    lastLink = link;
    const h = hrefs($('msg').value);
    $('sendWa').href = h.wa;
    $('sendMail').href = h.mail;
    $('count').textContent = t('selectedCount', { n: currentSlots().length });
    const exp = expiryDate();
    $('expiryInfo').textContent = exp
      ? t('expiresAt', { when: new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : lang, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(exp) })
      : '';
    try { sessionStorage.setItem(SEL_KEY, JSON.stringify([...selected])); } catch { /* ignore */ }
    safeSet(EXTRA_KEY, JSON.stringify(extras));
  }

  // --- slot grid
  function renderGrid() {
    if (!all.length) { $('days').innerHTML = `<p class="muted">${esc(t('noSlots'))}</p>`; return; }
    $('days').innerHTML = groupByDate(all).map(({ date, times }) =>
      `<div class="day">${esc(formatDay(date, lang))}</div><div class="times">` +
      times.map((tm) => {
        const s = `${date}T${tm}`;
        const isBooked = booked.has(s);
        const on = selected.has(s) && !isBooked;
        return `<button type="button" class="slot${on ? ' on' : ''}${extras.includes(s) ? ' extra' : ''}${isBooked ? ' booked' : ''}" data-slot="${s}" aria-pressed="${on}">${esc(formatTime(tm, lang))}</button>`;
      }).join('') + '</div>').join('');
  }
  function paint() {
    document.querySelectorAll('.slot').forEach((b) => {
      const on = selected.has(b.dataset.slot) && !booked.has(b.dataset.slot);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
  $('days').addEventListener('click', async (e) => {
    const b = e.target.closest('.slot');
    if (!b) return;
    const s = b.dataset.slot;
    if (bookMode) {
      const makeBooked = !booked.has(s);
      const r = await adminFetch('api/booked', { body: { slot: s, booked: makeBooked } }, t);
      if (!r.ok) { if (r.error !== 'cancelled') $('error').textContent = t('saveFail', { err: r.error || r.status }); return; }
      $('error').textContent = '';
      if (makeBooked) { booked.add(s); selected.delete(s); } else { booked.delete(s); selected.add(s); }
      renderGrid(); refresh();
      return;
    }
    if (booked.has(s)) return;
    if (selected.has(s)) selected.delete(s); else selected.add(s);
    paint(); refresh();
  });
  $('allBtn').addEventListener('click', () => { all.forEach((s) => { if (!booked.has(s)) selected.add(s); }); paint(); refresh(); });
  if (backend.available) {
    $('bookBtn').hidden = false;
    $('bookBtn').addEventListener('click', () => {
      bookMode = !bookMode;
      $('bookBtn').textContent = t(bookMode ? 'doneBooking' : 'markBooked');
      $('bookBtn').classList.toggle('primary', bookMode);
      $('bookHint').hidden = !bookMode;
      document.querySelectorAll('.slot.booked').forEach((b) => b.classList.toggle('pick', bookMode));
      $('days').classList.toggle('booking', bookMode);
    });
  }
  $('noneBtn').addEventListener('click', () => { selected.clear(); paint(); refresh(); });

  // --- extra times: any day, any start minute, any length
  const z = zonedNow(now, tz);
  $('xDate').innerHTML = Array.from({ length: 14 }, (_, i) => addDays(z.date, i))
    .map((d) => `<option value="${d}">${esc(formatDay(d, lang))}</option>`).join('');
  $('xLen').value = config.schedule?.slotMinutes || 30;
  $('xAdd').addEventListener('click', () => {
    const from = $('xFrom').value;
    const to = $('xTo').value;
    $('xError').textContent = '';
    if (!from) { $('xError').textContent = t('xErrFrom'); return; }
    if (to && to <= from) { $('xError').textContent = t('xErrRange'); return; }
    const added = expandRange($('xDate').value, from, to, $('xLen').value).filter((s) => isFuture(s, new Date(), tz));
    if (!added.length) { $('xError').textContent = t('xErrRange'); return; }
    extras = [...new Set([...extras, ...added])];
    all = merged();
    added.forEach((s) => { if (!booked.has(s)) selected.add(s); });
    renderGrid(); refresh();
    $('xError').textContent = t('xAdded', { n: added.length });
    track('extra-times-added');
  });
  $('xClear').addEventListener('click', () => {
    extras.forEach((s) => { if (!base.includes(s)) selected.delete(s); });
    extras = [];
    all = merged();
    renderGrid(); refresh();
    $('xError').textContent = '';
  });

  $('recipient').addEventListener('input', refresh);
  $('expiry').addEventListener('change', () => {
    $('customWrap').hidden = $('expiry').value !== 'custom';
    if ($('expiry').value) track(`expiry-${$('expiry').value}`); // which option, e.g. expiry-24h or expiry-custom
    refresh();
  });
  $('customN').addEventListener('input', refresh);
  $('customUnit').addEventListener('change', refresh);
  $('msg').addEventListener('input', () => { dirty = true; const h = hrefs($('msg').value); $('sendWa').href = h.wa; $('sendMail').href = h.mail; });

  // --- sending
  function guard(e) {
    if (!currentSlots().length) { e.preventDefault(); $('error').textContent = t('noneSelected'); return false; }
    $('error').textContent = '';
    refresh(); // fresh expiry timestamp at the moment of sending
    return true;
  }
  function afterSend(ch) {
    channel = ch;
    safeSet(ATTEMPT_KEY, ch); // survives a reload when the phone switches apps
    track(`offer-sent-${ch === 'wa' ? 'whatsapp' : 'email'}`);
    setTimeout(() => { prepareCheck(); $('check').hidden = false; $('check').scrollIntoView({ behavior: 'smooth' }); }, 400);
  }
  $('sendWa').addEventListener('click', (e) => { if (guard(e)) afterSend('wa'); });
  $('sendMail').addEventListener('click', (e) => { if (guard(e)) afterSend('mail'); });

  function prepareCheck() {
    const other = channel === 'wa' ? 'mail' : 'wa';
    const b = $('otherBtn');
    b.textContent = t('otherChannel', { channel: t(other === 'wa' ? 'whatsapp' : 'email') });
    b.href = hrefs($('msg').value)[other];
    b.onclick = () => { channel = other; setTimeout(prepareCheck, 0); };
  }

  $('yesBtn').addEventListener('click', () => { safeDel(ATTEMPT_KEY); $('sentNote').hidden = false; $('anotherBtn').hidden = false; });
  $('editBtn').addEventListener('click', () => { safeDel(ATTEMPT_KEY); $('check').hidden = true; $('msg').focus(); });
  $('anotherBtn').addEventListener('click', () => {
    safeDel(ATTEMPT_KEY);
    $('recipient').value = ''; $('sentNote').hidden = true; $('anotherBtn').hidden = true; $('check').hidden = true;
    refresh(); window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const flash = (btn, label) => async () => {
    const ok = await copyText(label());
    if (ok) { const old = btn.textContent; btn.textContent = t('copied'); setTimeout(() => { btn.textContent = old; }, 1500); }
  };
  $('copyLinkBtn').addEventListener('click', (e) => { refresh(); flash($('copyLinkBtn'), () => lastLink)(e); });
  $('copyMsgBtn').addEventListener('click', flash($('copyMsgBtn'), () => $('msg').value));

  if (navigator.share) {
    $('shareBtn').hidden = false;
    $('shareBtn').addEventListener('click', async () => {
      if (!currentSlots().length) { $('error').textContent = t('noneSelected'); return; }
      refresh();
      try { await navigator.share({ text: $('msg').value }); channel = 'wa'; prepareCheck(); $('check').hidden = false; } catch { /* cancelled */ }
    });
  }

  renderGrid();
  refresh();
  const pending = safeGet(ATTEMPT_KEY);
  if (pending === 'wa' || pending === 'mail') { channel = pending; prepareCheck(); $('check').hidden = false; }
}

main().catch((err) => {
  console.error(err);
  const el = $('fatal');
  el.textContent = 'Could not load this page: ' + err.message;
  el.hidden = false;
});
