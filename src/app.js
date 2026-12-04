// Client page. Three ways in:
//   - an Offer link (#o=...): shows only the offered times
//   - the home page: "Ask for an available time" (and, if the Provider allows it, "See open times")
//   - a first-run prompt when nothing is configured yet
// Either way the client ends with a prefilled WhatsApp / email message and a "did it send?" step.
import { ensureFresh, loadConfig, initShell, esc, msgTemplate, safeGet, safeSet, safeDel, copyText, needsSetup, loadBooked, isTemplate, showTemplateBanner, isLessons, timeZoneOf } from './common.js';
import { generateSlots, groupByDate } from './slots.js';
import { decodeOffer } from './offer.js';
import { formatSlot, formatDay, formatTime, fillTemplate } from './messages.js';
import { initTelemetry, track, showTelemetryNote } from './telemetry.js';
import { normalizePhone, isValidPhone, whatsappLink, mailtoLink } from './links.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['home', 'pick', 'empty', 'form', 'check', 'done'];
const show = (name) => VIEWS.forEach((v) => { $('view-' + v).hidden = v !== name; });
const DRAFT_KEY = 'draft:booking';

async function main() {
  if (!(await ensureFresh())) return;
  const config = await loadConfig();
  const { lang, t, providerName } = initShell(config);
  initTelemetry(config);
  showTelemetryNote($('telemetryNote'), t('telemetryNote'), t('learnMore'));
  track('visit');
  const lessons = isLessons(config);
  if (!lessons && needsSetup(config)) {
    // Fresh copy: the home page still shows every option, with a notice and Setup highlighted.
    $('homeNotice').textContent = `${t('setupNeededTitle')}. ${t('setupNeededBody')}`;
    $('homeNotice').hidden = false;
    $('homeAsk').disabled = true;
    $('homeSetup').hidden = false; // a fresh copy has no other way in
    $('homeSetup').classList.add('primary');
    $('homeSetup').classList.remove('ghost');
    $('homeSetup').textContent = t('startSetup');
    show('home');
    return;
  }
  $('homeSetup').hidden = true; // once configured, Setup is reached only from the provider page (PIN-protected)
  if (!lessons && isTemplate(config)) {
    // The shipped sample data: say so on every page and offer the way in, until Setup has been run.
    showTemplateBanner(config, t);
    $('homeSetup').hidden = false;
    $('homeSetup').classList.add('primary');
    $('homeSetup').classList.remove('ghost');
    $('homeSetup').textContent = t('startSetup');
  }
  const tz = timeZoneOf(config);
  const cc = config.locale?.defaultCountryCode || '';
  const provider = config.provider || {};
  const now = new Date();
  // mode 'book': the client chose a time. mode 'ask': the client is asking the Provider for times.
  const state = { mode: 'book', slot: null, channel: null, attempted: false };

  const hasWa = Boolean(provider.whatsapp);
  const hasMail = Boolean(provider.email);
  $('sendWa').hidden = !hasWa;
  $('sendMail').hidden = !hasMail;
  $('tzNote').textContent = t('tz', { tz });

  function renderContact() {
    const row = $('contactRow');
    row.innerHTML = '';
    if (hasWa) row.insertAdjacentHTML('beforeend', `<a class="btn wa" target="_blank" rel="noopener" href="${esc(whatsappLink(provider.whatsapp, ''))}">${esc(t('whatsapp'))}</a>`);
    if (hasMail) row.insertAdjacentHTML('beforeend', `<a class="btn" href="${esc(mailtoLink(provider.email, '', ''))}">${esc(t('email'))}</a>`);
  }
  function showMessage(title, body) {
    $('emptyTitle').textContent = title;
    $('emptyBody').textContent = body;
    renderContact();
    show('empty');
  }

  // --- how did the visitor arrive?
  const hash = new URLSearchParams(location.hash.slice(1));
  const hasLink = hash.has('o');
  const offer = hasLink ? decodeOffer(hash.get('o'), now, tz) : null;
  if (hasLink && !offer) { track('offer-invalid'); return showMessage(t('invalidTitle'), t('invalidBody')); } // never fall back to the full schedule
  if (offer?.expired) { track('offer-expired'); return showMessage(t('expiredTitle'), t('expiredBody')); }
  if (offer) track('offer-opened');

  let slots = [];
  if (offer) {
    slots = offer.slots;
    if (offer.expiresAt) {
      const when = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : lang, {
        timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
      }).format(offer.expiresAt);
      $('expiryNote').textContent = t('expiresAt', { when });
      $('expiryNote').hidden = false;
    }
  } else if (config.publicPage === true) {
    slots = generateSlots(config.schedule || {}, now, tz);
  }
  // Admin mode: times the Provider marked as booked are no longer offered.
  const bookedSet = new Set(await loadBooked());
  if (bookedSet.size) slots = slots.filter((s) => !bookedSet.has(s));

  if (offer && !slots.length) return showMessage(t('contactUs'), t('noSlots'));

  // --- render the times (offer link, or the optional public list)
  $('days').innerHTML = groupByDate(slots).map(({ date, times }) =>
    `<div class="day">${esc(formatDay(date, lang))}</div><div class="times">` +
    times.map((tm) => `<button type="button" class="slot" data-slot="${date}T${tm}" aria-pressed="false">${esc(formatTime(tm, lang))}</button>`).join('') +
    '</div>').join('');
  $('days').addEventListener('click', (e) => {
    const b = e.target.closest('.slot');
    if (b) selectSlot(b.dataset.slot);
  });

  // --- message building
  const val = () => ({ name: $('fName').value.trim(), phone: $('fPhone').value.trim(), note: $('fNote').value.trim() });

  function messageText() {
    const v = val();
    const asking = state.mode === 'ask';
    const tpl = msgTemplate(config, lang, asking ? 'ask' : 'booking');
    let text = fillTemplate(tpl, {
      provider: providerName, slot: state.slot ? formatSlot(state.slot, lang) : '', name: v.name, phone: v.phone, note: v.note,
    });
    if (v.note && !tpl.includes('{note}')) text += `\n${msgTemplate(config, lang, 'noteLabel')}: ${v.note}`;
    return text;
  }
  function subject() {
    const asking = state.mode === 'ask';
    return fillTemplate(msgTemplate(config, lang, asking ? 'askSubject' : 'bookingSubject'), {
      slot: state.slot ? formatSlot(state.slot, lang) : '', provider: providerName,
    });
  }
  function hrefs() {
    const text = messageText();
    return {
      wa: hasWa ? whatsappLink(provider.whatsapp, text) : '',
      mail: hasMail ? mailtoLink(provider.email, subject(), text) : '',
    };
  }
  function refreshLinks() {
    const h = hrefs();
    if (hasWa) $('sendWa').href = h.wa;
    if (hasMail) $('sendMail').href = h.mail;
  }

  // Draft also records whether a send was attempted, so a reload (phones often reload on return
  // from WhatsApp) lands on "Did it send?" instead of silently on the form.
  function saveDraft() {
    safeSet(DRAFT_KEY, JSON.stringify({ mode: state.mode, slot: state.slot, ...val(), status: state.attempted ? 'attempted' : 'composed', channel: state.channel }));
  }

  // --- navigation
  function goHome() { show('home'); }

  function selectSlot(slot) {
    state.mode = 'book';
    state.slot = slot;
    document.querySelectorAll('.slot').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.slot === slot)));
    $('selSlot').textContent = formatSlot(slot, lang);
    $('selRow').hidden = false;
    $('askBack').hidden = true;
    $('noteLabel').textContent = t('note');
    $('formError').textContent = '';
    refreshLinks();
    show('form');
  }
  function openAsk() {
    state.mode = 'ask';
    state.slot = null;
    $('selRow').hidden = true;
    $('askBack').hidden = false;
    $('noteLabel').textContent = t('askNote');
    $('formError').textContent = '';
    refreshLinks();
    show('form');
  }

  ['fName', 'fPhone', 'fNote'].forEach((id) => $(id).addEventListener('input', () => { refreshLinks(); saveDraft(); }));
  $('changeBtn').addEventListener('click', () => show('pick'));
  $('askBack').addEventListener('click', goHome);
  $('pickBack').addEventListener('click', goHome);
  $('homeAsk').addEventListener('click', openAsk);
  $('homeSee').addEventListener('click', () => show('pick'));

  // --- send: validate, save Draft before the app opens, then ask "did it send?"
  function validate() {
    const v = val();
    if (!v.name) { $('formError').textContent = t('errName'); $('fName').focus(); return false; }
    if (!isValidPhone(v.phone, cc)) { $('formError').textContent = t('errPhone'); $('fPhone').focus(); return false; }
    $('formError').textContent = '';
    return true;
  }
  function onSend(channel) {
    return (e) => {
      if (!validate()) { e.preventDefault(); return; }
      // Use the normalised phone in the message so the Provider can tap-to-call or WhatsApp it.
      const v = val();
      $('fPhone').value = '+' + normalizePhone(v.phone, cc);
      refreshLinks();
      state.channel = channel;
      state.attempted = true;
      track(`${state.mode === 'ask' ? 'ask' : 'booking'}-${channel === 'wa' ? 'whatsapp' : 'email'}`);
      saveDraft();
      setTimeout(() => { prepareCheck(); show('check'); }, 400);
    };
  }
  $('sendWa').addEventListener('click', onSend('wa'));
  $('sendMail').addEventListener('click', onSend('mail'));

  function prepareCheck() {
    const other = state.channel === 'wa' ? 'mail' : 'wa';
    const available = other === 'wa' ? hasWa : hasMail;
    const b = $('otherBtn');
    b.hidden = !available;
    if (available) {
      b.textContent = t('otherChannel', { channel: t(other === 'wa' ? 'whatsapp' : 'email') });
      b.href = hrefs()[other];
      b.onclick = () => { state.channel = other; setTimeout(prepareCheck, 0); };
    }
  }

  $('yesBtn').addEventListener('click', () => {
    track(state.mode === 'ask' ? 'ask-confirmed' : 'booking-confirmed');
    safeDel(DRAFT_KEY);
    state.attempted = false;
    $('doneBody').textContent = state.mode === 'ask'
      ? t('askDoneBody', { provider: providerName })
      : t('doneBody', { provider: providerName, slot: formatSlot(state.slot, lang) });
    show('done');
  });
  $('editBtn').addEventListener('click', () => { state.attempted = false; saveDraft(); show('form'); });
  $('copyBtn').addEventListener('click', async () => {
    const ok = await copyText(messageText());
    if (ok) { $('copyBtn').textContent = t('copied'); setTimeout(() => { $('copyBtn').textContent = t('copyMsg'); }, 1500); }
  });
  $('againBtn').addEventListener('click', () => { $('fNote').value = ''; show(offer ? 'pick' : 'home'); });

  if (!hasWa && !hasMail) {
    $('formError').textContent = t('errNoChannel');
    $('sendWa').hidden = $('sendMail').hidden = true;
  }

  // --- start screen
  const showSee = !offer && slots.length > 0; // optional public list
  $('homeSee').hidden = !showSee;
  $('pickBack').hidden = Boolean(offer); // an Offer link has no home to go back to

  // restore an unsent Draft
  try {
    const d = JSON.parse(safeGet(DRAFT_KEY) || 'null');
    const resumable = d && ((d.mode === 'ask' && !offer) || (d.mode !== 'ask' && slots.includes(d.slot)));
    if (resumable) {
      $('fName').value = d.name || ''; $('fPhone').value = d.phone || ''; $('fNote').value = d.note || '';
      if (d.mode === 'ask') openAsk(); else selectSlot(d.slot);
      if (d.status === 'attempted' && (d.channel === 'wa' || d.channel === 'mail')) {
        state.attempted = true; state.channel = d.channel;
        prepareCheck(); show('check');
      } else {
        $('draftBanner').hidden = false;
      }
      return;
    }
  } catch { /* ignore a corrupt draft */ }
  show(offer ? 'pick' : 'home');
}

main().catch((err) => {
  console.error(err);
  const el = $('fatal');
  el.textContent = 'Could not load this page: ' + err.message;
  el.hidden = false;
});
