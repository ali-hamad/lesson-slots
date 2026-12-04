import { parseSlot, groupByDate } from './slots.js';

/**
 * A text setting is either a plain string or { en: '...', ar: '...' }.
 * Returns the viewer's language, else any language that has text, else ''.
 */
export function localized(value, lang) {
  if (value == null) return '';
  if (typeof value !== 'object') return String(value).trim();
  const own = value[lang];
  if (own && String(own).trim()) return String(own).trim();
  for (const v of Object.values(value)) if (v && String(v).trim()) return String(v).trim();
  return '';
}

/** True when a text setting has text in at least one language. */
export function hasText(value) {
  return localized(value, '') !== '';
}

/** All distinct texts, default language first (for the browser tab and link previews). */
export function allTexts(value, defaultLang) {
  if (value == null || typeof value !== 'object') return localized(value, defaultLang) ? [localized(value, defaultLang)] : [];
  const keys = [defaultLang, ...Object.keys(value).filter((k) => k !== defaultLang)];
  return [...new Set(keys.map((k) => String(value[k] ?? '').trim()).filter(Boolean))];
}

export function localeFor(lang) {
  return lang === 'ar' ? 'ar-u-nu-latn' : lang;
}

function slotDate(slot) {
  const p = parseSlot(slot);
  const [y, m, d] = p.date.split('-').map(Number);
  const [h, mi] = p.time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h, mi));
}

/** Wall-clock formatting: the Slot's own date/time, never shifted by the viewer's timezone. */
export function formatSlot(slot, lang) {
  return new Intl.DateTimeFormat(localeFor(lang), {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
  }).format(slotDate(slot));
}

export function formatDay(date, lang) {
  return new Intl.DateTimeFormat(localeFor(lang), {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
  }).format(slotDate(`${date}T00:00`));
}

export function formatTime(time, lang) {
  return new Intl.DateTimeFormat(localeFor(lang), {
    timeZone: 'UTC', hour: 'numeric', minute: '2-digit',
  }).format(slotDate(`2000-01-01T${time}`));
}

/**
 * One line per day. Regular runs of 4+ times collapse to "10:10 AM - 2:50 PM (every 10 min)".
 * `every(n)` supplies the localised "every n min" text. With `collapse: false` every time is listed on its own
 * (lesson offers: a run of start times must not read like one long lesson).
 */
export function formatSlotList(slots, lang, every = (n) => `every ${n} min`, { collapse = true } = {}) {
  return groupByDate(slots).map(({ date, times }) => {
    const mins = times.map((tm) => Number(tm.slice(0, 2)) * 60 + Number(tm.slice(3)));
    const parts = [];
    for (let i = 0; i < times.length;) {
      const step = mins[i + 1] - mins[i];
      let j = i + 1;
      while (step > 0 && j + 1 < times.length && mins[j + 1] - mins[j] === step) j++;
      if (collapse && step > 0 && j - i + 1 >= 4) {
        parts.push(`${formatTime(times[i], lang)} - ${formatTime(times[j], lang)} (${every(step)})`);
        i = j + 1;
      } else { parts.push(formatTime(times[i], lang)); i++; }
    }
    return `\u2022 ${formatDay(date, lang)}: ${parts.join(', ')}`;
  }).join('\n');
}

export function fillTemplate(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
