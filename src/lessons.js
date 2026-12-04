// Lessons-mode logic that has no DOM, so it can be tested: the two WhatsApp messages, the pick rules,
// restoring a saved draft, and whether a student's phone is in the teacher's time zone.
import { fillTemplate, formatSlot, formatSlotList } from './messages.js';
import { zonedNow } from './slots.js';

/** "1 hour" for 60 minutes, otherwise "{n} minutes". `t` is the translation function. */
export function lengthLabel(minutes, t) {
  return minutes === 60 ? t('lenHour') : t('lenMinutes', { n: minutes });
}

/** The teacher's message: who is offering, the lesson length, the optional title and description, the pick limit, every time on its own line, the link. */
export function buildOfferText({ template, teacher, length, limit, slots, link, lang, t, title, description }) {
  // {about} is the optional title (bold in WhatsApp) and description, set apart by blank lines; without them it is one space.
  const block = [title && `*${title}*`, description].filter(Boolean).join('\n');
  return fillTemplate(template, {
    about: block ? `\n\n${block}\n\n` : ' ',
    teacher: teacher || t('yourTeacher'),
    length: lengthLabel(length, t),
    limit,
    slots: formatSlotList(slots, lang, undefined, { collapse: false }), // a run of start times must not read like one long lesson
    link,
  });
}

/** The student's message with their picks. A link without a lesson length (old links) simply leaves the length out. */
export function buildPickText({ template, noteLabel, teacher, name, length, picks, note, lang, t }) {
  const hello = teacher ? t('lessonHello', { teacher }) : t('lessonHelloNoName');
  const list = [...picks].sort().map((s) => `• ${formatSlot(s, lang)}`).join('\n');
  const text = fillTemplate(template, { hello, name, length: length ? lengthLabel(length, t) : '', slots: list }).replace(' ()', '');
  return note ? `${text}\n${noteLabel}: ${note}` : text;
}

/**
 * A tap on a time. Returns the new picks and whether the tap was refused (limit reached).
 * With a limit of 1 a new tap replaces the old pick instead of being refused.
 */
export function applyPick(picks, slot, maxPicks) {
  const next = new Set(picks);
  if (next.has(slot)) { next.delete(slot); return { picks: next, refused: false }; }
  if (next.size >= maxPicks) {
    if (maxPicks > 1) return { picks: next, refused: true };
    return { picks: new Set([slot]), refused: false };
  }
  next.add(slot);
  return { picks: next, refused: false };
}

/** The picks of a saved draft that can be restored: only times still offered, at most `maxPicks`; or null. */
export function resumablePicks(draft, offeredSlots, maxPicks) {
  if (!draft || draft.mode !== 'lesson' || !Array.isArray(draft.picks)) return null;
  const offered = new Set(offeredSlots);
  const kept = draft.picks.filter((p) => offered.has(p)).slice(0, maxPicks);
  return kept.length ? kept : null;
}

/**
 * Offers hold wall-clock times in the teacher's time zone. `differs` is true when the student's phone shows a
 * different wall-clock time right now (so two zone names with the same offset do not raise a false warning).
 */
export function zoneStatus(offerZone, deviceZone, now = new Date()) {
  if (!offerZone) return { known: false, differs: false };
  const [a, b] = [zonedNow(now, offerZone), zonedNow(now, deviceZone)];
  return { known: true, differs: a.date !== b.date || a.minutes !== b.minutes };
}
