// The "how it works" page for teachers: shows the section for the current language and builds a sample
// student link from fresh dates, so the example never expires.
import { ensureFresh, loadConfig, initShell, timeZoneOf } from './common.js';
import { generateSlots, lessonsSchedule, addDays, zonedNow } from './slots.js';
import { encodeOffer } from './offer.js';

/** Four sample lesson times: two tomorrow (9:00, 10:00) and two the day after (14:00, 15:00). */
export function sampleSlots(now, tz) {
  const z = zonedNow(now, tz);
  const [d1, d2] = [addDays(z.date, 1), addDays(z.date, 2)];
  return [`${d1}T09:00`, `${d1}T10:00`, `${d2}T14:00`, `${d2}T15:00`];
}

async function main() {
  if (!(await ensureFresh())) return;
  const config = await loadConfig();
  const { lang } = initShell(config);
  document.querySelectorAll('[data-lang]').forEach((el) => { el.hidden = el.dataset.lang !== lang; });

  const tz = timeZoneOf(config);
  const wanted = sampleSlots(new Date(), tz);
  // Only use sample times that fall inside the configured hours, so the example matches the real grid.
  const grid = new Set(generateSlots({ ...lessonsSchedule(config.lessons || {}, 60), minNoticeMinutes: 0, daysAhead: 4 }, new Date(), tz));
  const slots = wanted.filter((s) => grid.has(s));
  const usable = slots.length >= 2 ? slots : [...grid].slice(0, 4);
  const teacher = lang === 'ar' ? 'أ. سارة' : 'Ms. Sara';
  const [title, description] = lang === 'ar' ? ['الرياضيات: الفصل ٣', 'يرجى إحضار دفترك.'] : ['Math, chapter 3', 'Please bring your notebook.'];
  const href = `./#o=${encodeOffer(usable, { teacher, length: 60, maxPicks: 2, title, description })}`;
  document.querySelectorAll('[data-sample-link]').forEach((a) => { a.href = href; });
}

if (typeof document !== 'undefined') {
  main().catch((err) => {
    console.error(err);
    const el = document.getElementById('fatal');
    if (el) { el.textContent = 'Could not load this page: ' + err.message; el.hidden = false; }
  });
}
