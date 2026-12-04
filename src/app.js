// Client page. Three ways in:
//   - an Offer link (#o=...): shows only the offered times (lessons mode: pick up to the teacher's limit)
//   - the home page: "Ask for an available time" (and, if the Provider allows it, "See open times")
//   - a first-run prompt when nothing is configured yet
// Either way the client ends with a prefilled WhatsApp / email message and a "did it send?" step.
import { ensureFresh, loadConfig, initShell, esc, msgTemplate, safeGet, safeSet, safeDel, copyText, needsSetup, loadBooked, isTemplate, showTemplateBanner, isLessons, timeZoneOf } from './common.js';
import { generateSlots, groupByDate } from './slots.js';
import { decodeOffer } from './offer.js';
import { lengthLabel, buildPickText, applyPick, resumablePicks, zoneStatus } from './lessons.js';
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
  if (lessons && !new URLSearchParams(location.hash.slice(1)).has('o')) {
    // Lessons mode without a link: students are told to open their teacher's link, teachers get their page.
    $('homeTitleEl').textContent = t('homeLessonsTitle');
    $('homeHelpEl').textContent = t('homeLessonsHelp');
    $('homeAsk').hidden = true; $('homeSee').hidden = true; $('homeSetup').hidden = true;
    $('homeProvider').textContent = t('homeTeacher');
    $('homeDemo').hidden = false; // "how it works" for teachers and families
    $('homeProvider').classList.add('primary');
    $('homeProvider').classList.remove('ghost');
    show('home');
    return;
  }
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
  // mode 'lesson' (lessons mode): a student choosing up to the teacher's limit.
  const state = { mode: 'book', slot: null, channel: null, attempted: false };

  const hasWa = lessons || Boolean(provider.whatsapp); // lessons: WhatsApp opens its chooser, no number
  const hasMail = !lessons && Boolean(provider.email);
  $('sendWa').hidden = !hasWa;
  $('sendMail').hidden = !hasMail;
  $('tzNote').textContent = t('tz', { tz });
  $('tzNote').hidden = lessons; // lessons use each device's own time zone

  function renderContact() {
    const row = $('contactRow');
    row.innerHTML = '';
    if (provider.whatsapp && !lessons) row.insertAdjacentHTML('beforeend', `<a class="btn wa" target="_blank" rel="noopener" href="${esc(whatsappLink(provider.whatsapp, ''))}">${esc(t('whatsapp'))}</a>`);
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
  if (hasLink && !offer) { track('offer-invalid'); return showMessage(t('invalidTitle'), t(lessons ? 'lessonsInvalidBody' : 'invalidBody')); } // never fall back to the full schedule
  if (offer?.expired) { track('offer-expired'); return showMessage(t('expiredTitle'), t(lessons ? 'lessonsExpiredBody' : 'expiredBody')); }
  if (offer) track('offer-opened');

  let slots = [];
  if (offer) {
    slots = offer.slots;
    if (offer.expiresAt) {
      const when = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : lang, {
        timeZone: offer.timeZone || tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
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

  if (offer && !slots.length) return lessons ? showMessage(t('expiredTitle'), t('lessonsExpiredBody')) : showMessage(t('contactUs'), t('noSlots'));

  // --- lessons: what the teacher allowed, and the student's picks
  const teacher = offer?.teacher || '';
  const lessonLen = offer?.length || null;
  const maxPicks = lessons ? Math.max(1, offer?.maxPicks || 1) : 1; // the teacher's number, exactly as in their message
  let picks = new Set();
  if (lessons) {
    $('pickTitleEl').textContent = teacher ? t('lessonOfferTitle', { teacher }) : t('lessonOfferTitleNoName');
    $('lessonPickInfo').textContent = lessonLen ? t('lessonPickInfo', { length: lengthLabel(lessonLen, t), n: maxPicks }) : t('lessonPickInfoNoLen', { n: maxPicks });
    $('lessonInfo').hidden = false;
    if (offer?.title || offer?.description) { // set with textContent: it is the teacher's own text
      $('lessonAboutTitle').hidden = !offer.title;
      $('lessonAboutTitle').firstChild.textContent = offer.title || '';
      $('lessonAboutText').textContent = offer.description || '';
      $('lessonAboutText').hidden = !offer.description;
      $('lessonAbout').hidden = false;
    }
    $('pickBar').hidden = false;
    $('nameLabel').textContent = t('studentName');
    $('disclaimerEl').textContent = t('lessonDisclaimer');
    if (offer?.timeZone) {
      // Times are the teacher's wall-clock times: say whose clock, and warn when this phone is on another one.
      $('tzNote').textContent = t('lessonTz', { tz: offer.timeZone });
      $('tzNote').hidden = false;
      if (zoneStatus(offer.timeZone, tz, now).differs) { $('tzWarn').textContent = t('lessonTzDiffers', { device: tz }); $('tzWarn').hidden = false; }
    }
  }

  // --- render the times (offer link, or the optional public list)
  $('days').innerHTML = groupByDate(slots).map(({ date, times }) =>
    `<div class="day">${esc(formatDay(date, lang))}</div><div class="times">` +
    times.map((tm) => `<button type="button" class="slot" data-slot="${date}T${tm}" aria-pressed="false">${esc(formatTime(tm, lang))}</button>`).join('') +
    '</div>').join('');
  $('days').addEventListener('click', (e) => {
    const b = e.target.closest('.slot');
    if (b) (lessons ? togglePick(b.dataset.slot) : selectSlot(b.dataset.slot));
  });

  // --- message building
  const val = () => ({ name: $('fName').value.trim(), phone: $('fPhone').value.trim(), note: $('fNote').value.trim() });

  function messageText() {
    const v = val();
    if (state.mode === 'lesson') {
      return buildPickText({ template: msgTemplate(config, lang, 'lessonPick'), noteLabel: msgTemplate(config, lang, 'noteLabel'), teacher, name: v.name, length: lessonLen, picks, note: v.note, lang, t });
    }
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
      wa: hasWa ? whatsappLink(lessons ? '' : provider.whatsapp, text) : '', // lessons: no number, WhatsApp opens its chooser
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
    safeSet(DRAFT_KEY, JSON.stringify({ mode: state.mode, slot: state.slot, picks: [...picks], ...val(), status: state.attempted ? 'attempted' : 'composed', channel: state.channel }));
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
  // --- lessons: choose up to the teacher's limit, then continue to the form
  function paintPicks() {
    document.querySelectorAll('.slot').forEach((b) => {
      const on = picks.has(b.dataset.slot);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $('pickCount').textContent = t('lessonSelectedCount', { k: picks.size, n: maxPicks });
    $('pickContinue').disabled = picks.size === 0;
  }
  function togglePick(slot) {
    $('pickMsg').textContent = '';
    const result = applyPick(picks, slot, maxPicks); // a limit of one replaces the old pick
    if (result.refused) { $('pickMsg').textContent = t('lessonLimitReached', { n: maxPicks }); return; }
    picks = result.picks;
    paintPicks();
  }
  function openLessonForm() {
    state.mode = 'lesson';
    state.slot = null;
    $('picksList').textContent = [...picks].sort().map((s) => formatSlot(s, lang)).join('\n');
    $('picksBox').hidden = false;
    $('selRow').hidden = true;
    $('askBack').hidden = true;
    $('phoneLabel').hidden = true;
    $('fPhone').hidden = true;
    $('sendMail').hidden = true;
    $('chatHint').hidden = false;
    $('shareBtn').hidden = !navigator.share;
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
  $('pickContinue').addEventListener('click', () => {
    if (!picks.size) { $('pickMsg').textContent = t('lessonNoPicks'); return; }
    openLessonForm();
  });
  $('picksChange').addEventListener('click', () => show('pick'));
  // Backup for the WhatsApp chooser: the phone's own share sheet (the student picks the chat there).
  $('shareBtn').addEventListener('click', async () => {
    if (!validate()) return;
    refreshLinks();
    state.channel = 'wa';
    state.attempted = true;
    track('booking-whatsapp');
    track(`picks-${picks.size}`);
    saveDraft();
    try { await navigator.share({ text: messageText() }); prepareCheck(); show('check'); } catch { /* cancelled */ }
  });

  // --- send: validate, save Draft before the app opens, then ask "did it send?"
  function validate() {
    const v = val();
    if (!v.name) { $('formError').textContent = t('errName'); $('fName').focus(); return false; }
    if (!lessons && !isValidPhone(v.phone, cc)) { $('formError').textContent = t('errPhone'); $('fPhone').focus(); return false; }
    $('formError').textContent = '';
    return true;
  }
  function onSend(channel) {
    return (e) => {
      if (!validate()) { e.preventDefault(); return; }
      // Use the normalised phone in the message so the Provider can tap-to-call or WhatsApp it.
      if (!lessons) $('fPhone').value = '+' + normalizePhone(val().phone, cc);
      refreshLinks();
      state.channel = channel;
      state.attempted = true;
      track(`${state.mode === 'ask' ? 'ask' : 'booking'}-${channel === 'wa' ? 'whatsapp' : 'email'}`);
      if (state.mode === 'lesson') track(`picks-${picks.size}`);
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
    $('doneBody').textContent = state.mode === 'lesson'
      ? t('lessonDoneBody', { teacher: teacher || t('yourTeacher') })
      : state.mode === 'ask'
        ? t('askDoneBody', { provider: providerName })
        : t('doneBody', { provider: providerName, slot: formatSlot(state.slot, lang) });
    show('done');
  });
  $('editBtn').addEventListener('click', () => { state.attempted = false; saveDraft(); show('form'); });
  $('copyBtn').addEventListener('click', async () => {
    const ok = await copyText(messageText());
    if (ok) { $('copyBtn').textContent = t('copied'); setTimeout(() => { $('copyBtn').textContent = t('copyMsg'); }, 1500); }
  });
  $('againBtn').addEventListener('click', () => {
    $('fNote').value = '';
    if (lessons) { picks.clear(); paintPicks(); }
    show(offer ? 'pick' : 'home');
  });

  if (!hasWa && !hasMail) {
    $('formError').textContent = t('errNoChannel');
    $('sendWa').hidden = $('sendMail').hidden = true;
  }

  // --- start screen
  const showSee = !offer && slots.length > 0; // optional public list
  $('homeSee').hidden = !showSee;
  $('pickBack').hidden = Boolean(offer); // an Offer link has no home to go back to

  if (lessons) paintPicks();

  // restore an unsent Draft
  try {
    const d = JSON.parse(safeGet(DRAFT_KEY) || 'null');
    const lessonPicks = lessons ? resumablePicks(d, slots, maxPicks) : null; // only times still offered, at most the limit
    const resumable = d && (lessons ? Boolean(lessonPicks) : ((d.mode === 'ask' && !offer) || (d.mode !== 'ask' && slots.includes(d.slot))));
    if (resumable) {
      $('fName').value = d.name || ''; $('fPhone').value = d.phone || ''; $('fNote').value = d.note || '';
      if (lessons) { lessonPicks.forEach((p) => picks.add(p)); paintPicks(); openLessonForm(); } else if (d.mode === 'ask') openAsk(); else selectSlot(d.slot);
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
