// Setup form: edits a copy of config.json in the browser and lets the Provider save it to the repo.
import { ensureFresh, loadConfig, initShell, LOCALES, copyText, needsSetup, safeSet, backend, adminFetch, requirePin, isTemplate, isLessons } from './common.js';
import { DAY_KEYS, generateSlots } from './slots.js';
import { initTelemetry, track, showTelemetryNote } from './telemetry.js';
import { hashPin, verifyPin, hasPin, isValidPin, DEFAULT_PIN } from './pin.js';

const $ = (id) => document.getElementById(id);

function githubEditUrl() {
  // https://<owner>.github.io/<repo>/setup.html -> https://github.com/<owner>/<repo>/edit/main/config.json
  const m = /^([^.]+)\.github\.io$/.exec(location.hostname);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return m && repo && repo !== 'setup.html' ? `https://github.com/${m[1]}/${repo}/edit/main/config.json` : 'https://github.com/';
}

/** Shrinks an uploaded image to a small PNG data URL so the config stays light and self-contained. */
function resizeImage(file, max = 320) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not an image')); };
    img.src = url;
  });
}

async function main() {
  if (!(await ensureFresh())) return;
  const config = await loadConfig();
  const { t } = initShell(config);
  if (isLessons(config)) { location.replace('./'); return; } // lessons mode has nothing to set up
  const template = isTemplate(config); // sample data: start from blank personal fields
  const fresh = needsSetup(config) || template;
  await requirePin(config, t); // Setup always asks for the PIN, even the default 1234 and even on a new copy
  initTelemetry(config);
  showTelemetryNote($('telemetryNote'), t('telemetrySetupNote'), t('learnMore'));
  track(fresh ? 'setup-started' : 'setup-opened');
  $('welcome').hidden = !fresh;

  // time zones
  let zones = [];
  try { zones = Intl.supportedValuesOf('timeZone'); } catch { /* older browsers */ }
  $('tzlist').innerHTML = zones.map((z) => `<option value="${z}">`).join('');
  $('lLang').innerHTML = Object.entries(LOCALES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');

  // schedule rows: open, from, to, break from, break to, slot length
  const week = config.schedule?.week || {};
  $('sched').innerHTML = DAY_KEYS.map((k) => `
    <div class="d" data-day="${k}">
      <label class="dayhead"><input type="checkbox" class="on"> ${t('day_' + k)}</label>
      <label class="f">${t('from')}<input type="time" class="a"></label>
      <label class="f">${t('to')}<input type="time" class="b"></label>
      <label class="f">${t('breakFrom')}<input type="time" class="c"></label>
      <label class="f">${t('breakTo')}<input type="time" class="e"></label>
      <label class="f">${t('lenShort')}<input type="number" class="f" min="1" max="240" inputmode="numeric"></label>
    </div>`).join('');
  $('sched').addEventListener('change', (e) => {
    const row = e.target.closest('.d');
    if (row) row.classList.toggle('off', !row.querySelector('.on').checked);
  });

  // fill from config
  let logoData = config.brand?.logo?.startsWith('data:') ? config.brand.logo : '';
  // A text setting may be a plain string or { en, ar }; a plain string goes to whichever language it is written in.
  const split = (v) => {
    if (v && typeof v === 'object') return { en: v.en || '', ar: v.ar || '' };
    const text = String(v || '');
    return /[\u0600-\u06FF]/.test(text) ? { en: '', ar: text } : { en: text, ar: '' };
  };
  const fillPair = (id, v) => { const p = split(v); $(id + 'En').value = p.en; $(id + 'Ar').value = p.ar; };
  const readPair = (id) => {
    const en = $(id + 'En').value.trim();
    const ar = $(id + 'Ar').value.trim();
    return en && ar ? { en, ar } : en || ar; // keep config.json simple when only one language is used
  };
  fillPair('pName', template ? '' : config.provider?.name);

  // --- PIN: there is always one. The default is 1234 until the Provider types their own.
  const existingPin = hasPin(config.provider?.pin) ? config.provider.pin : null;
  let newPin = null;
  let pinWork = Promise.resolve();
  let usingDefault = false;
  let defaultRec = null;
  pinWork = (async () => {
    if (existingPin) usingDefault = await verifyPin(DEFAULT_PIN, existingPin);
    else { defaultRec = await hashPin(DEFAULT_PIN); usingDefault = true; }
    paintPinMsg(); update();
  })();
  function paintPinMsg() {
    const typed = $('pPin').value;
    $('pinMsg').textContent = typed ? (isValidPin(typed) ? t('pinNew') : t('pinInvalid'))
      : usingDefault ? t('pinDefaultNow', { pin: DEFAULT_PIN }) : t('pinSet');
  }
  $('pPin').addEventListener('input', () => {
    const typed = $('pPin').value;
    newPin = null;
    if (isValidPin(typed)) pinWork = hashPin(typed).then((rec) => { if ($('pPin').value === typed) { newPin = rec; update(); } });
    paintPinMsg(); update();
  });
  paintPinMsg();
  $('pWa').value = template ? '' : config.provider?.whatsapp || '';
  $('pEmail').value = template ? '' : config.provider?.email || '';
  fillPair('bTitle', template || (fresh && config.brand?.title === 'Book an appointment') ? '' : config.brand?.title);
  fillPair('bTagline', template ? '' : config.brand?.tagline);
  $('bAccent').value = config.brand?.accent || '#0f766e';
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  $('lTz').value = fresh && (!config.locale?.timeZone || config.locale.timeZone === 'UTC') ? browserTz : config.locale?.timeZone || browserTz;
  $('lCc').value = config.locale?.defaultCountryCode || '';
  $('lLang').value = config.locale?.defaultLanguage || 'en';
  $('sSlot').value = config.schedule?.slotMinutes || 30;
  $('sDays').value = config.schedule?.daysAhead || 7;
  $('sNotice').value = config.schedule?.minNoticeMinutes ?? 120;
  $('sOff').value = (config.schedule?.daysOff || []).join(', ');
  $('sPublic').checked = config.publicPage === true;
  document.querySelectorAll('#sched .d').forEach((row) => {
    const ranges = week[row.dataset.day] || [];
    row.querySelector('.on').checked = ranges.length > 0;
    row.classList.toggle('off', ranges.length === 0);
    if (ranges[0]) { row.querySelector('.a').value = ranges[0][0]; row.querySelector('.b').value = ranges[ranges.length - 1][1]; }
    if (ranges.length > 1) { row.querySelector('.c').value = ranges[0][1]; row.querySelector('.e').value = ranges[1][0]; }
    if (ranges[0]?.[2]) row.querySelector('.f').value = ranges[0][2];
  });

  function paintLogo() {
    $('logoPreview').hidden = !logoData;
    $('logoRemove').hidden = !logoData;
    if (logoData) $('logoPreview').src = logoData;
  }
  paintLogo();
  $('bLogoFile').addEventListener('change', async () => {
    const f = $('bLogoFile').files[0];
    if (!f) return;
    try { logoData = await resizeImage(f); } catch { logoData = ''; }
    paintLogo(); update();
  });
  $('logoRemove').addEventListener('click', () => { logoData = ''; $('bLogoFile').value = ''; paintLogo(); update(); });

  function build() {
    const globalLen = Number($('sSlot').value) || 30;
    const wk = {};
    document.querySelectorAll('#sched .d').forEach((row) => {
      const q = (c) => row.querySelector('.' + c).value;
      if (!row.querySelector('.on').checked || !q('a') || !q('b')) { wk[row.dataset.day] = []; return; }
      const len = Number(q('f'));
      const withLen = (a, b) => (len && len !== globalLen ? [a, b, len] : [a, b]);
      wk[row.dataset.day] = q('c') && q('e') ? [withLen(q('a'), q('c')), withLen(q('e'), q('b'))] : [withLen(q('a'), q('b'))];
    });
    return {
      provider: {
        name: readPair('pName'), whatsapp: $('pWa').value.trim(), email: $('pEmail').value.trim(),
        ...((newPin || existingPin || defaultRec) ? { pin: newPin || existingPin || defaultRec } : {}),
      },
      brand: {
        title: readPair('bTitle') || 'Book an appointment', tagline: readPair('bTagline'),
        description: config.brand?.description || '', logo: logoData || (config.brand?.logo && !config.brand.logo.startsWith('data:') ? config.brand.logo : ''),
        accent: $('bAccent').value,
      },
      locale: {
        defaultLanguage: $('lLang').value, languages: config.locale?.languages || ['en', 'ar'],
        timeZone: $('lTz').value.trim() || 'UTC', defaultCountryCode: $('lCc').value.replace(/\D/g, ''),
      },
      schedule: {
        slotMinutes: globalLen, daysAhead: Number($('sDays').value) || 7,
        minNoticeMinutes: Number($('sNotice').value) || 0,
        daysOff: $('sOff').value.split(/[\s,;]+/).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)), week: wk,
      },
      publicPage: $('sPublic').checked,
      messages: config.messages || {},
    };
  }

  function update() {
    const cfg = build();
    $('out').value = JSON.stringify(cfg, null, 2) + '\n';
    try {
      const n = generateSlots(cfg.schedule, new Date(), cfg.locale.timeZone).length;
      $('preview').textContent = t('previewSlots', { n, d: cfg.schedule.daysAhead });
    } catch { $('preview').textContent = ''; }
  }
  $('form').addEventListener('input', update);
  $('form').addEventListener('change', update);

  $('previewBtn').addEventListener('click', async () => {
    await pinWork;
    safeSet('previewConfig', JSON.stringify(build()));
    window.open('index.html?preview=1', '_blank');
  });
  $('dl').addEventListener('click', async () => {
    await pinWork; update();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([$('out').value], { type: 'application/json' }));
    a.download = 'config.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('cp').addEventListener('click', async () => {
    await pinWork; update();
    if (await copyText($('out').value)) { $('cp').textContent = t('copied'); setTimeout(() => { $('cp').textContent = t('copyConfig'); }, 1500); }
  });
  $('gh').href = githubEditUrl();
  if (backend.available) {
    // Admin mode: save straight to the site, no GitHub needed.
    $('saveSite').hidden = false;
    $('dl').classList.remove('primary');
    $('saveSite').addEventListener('click', async () => {
      $('saveMsg').className = 'error'; $('saveMsg').textContent = '';
      await pinWork;
      const r = await adminFetch('api/config', { method: 'PUT', body: build() }, t);
      if (r.ok) { $('saveMsg').className = 'ok'; $('saveMsg').textContent = t('savedOk'); }
      else if (r.error !== 'cancelled') $('saveMsg').textContent = t('saveFail', { err: r.error || r.status });
    });
  }
  update();
}

main().catch((err) => {
  console.error(err);
  const el = $('fatal');
  el.textContent = 'Could not load this page: ' + err.message;
  el.hidden = false;
});
