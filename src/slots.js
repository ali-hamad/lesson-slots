// Pure slot logic. A Slot is a wall-clock string in the Provider's timezone: "YYYY-MM-DDTHH:MM".
// Nothing here reads the system clock or the browser timezone: `now` and `timeZone` are arguments.

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function zonedNow(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, minutes: Number(g('hour')) * 60 + Number(g('minute')) };
}

export function dayNumber(date) {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function weekdayOf(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export function parseSlot(slot) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(slot);
  return m ? { date: m[1], time: m[2] } : null;
}

/** Minutes since a fixed wall-clock epoch, for comparing wall-clock instants in one timezone. */
function absMinutes(date, minutes) {
  return dayNumber(date) * 1440 + minutes;
}

export function isFuture(slot, now, timeZone, minNoticeMinutes = 0) {
  const p = parseSlot(slot);
  if (!p) return false;
  const z = zonedNow(now, timeZone);
  return absMinutes(p.date, toMinutes(p.time)) >= absMinutes(z.date, z.minutes) + minNoticeMinutes;
}

/**
 * schedule: { slotMinutes, daysAhead, minNoticeMinutes, daysOff: ['YYYY-MM-DD'],
 *             week: { mon: [['09:00','13:00'], ['16:00','20:00']], ... } }
 * Gaps between ranges are breaks. Returns Slot strings, sorted.
 */
export function generateSlots(schedule, now, timeZone) {
  const { slotMinutes = 30, daysAhead = 7, minNoticeMinutes = 120, week = {}, daysOff = [] } = schedule;
  const z = zonedNow(now, timeZone);
  const nowAbs = absMinutes(z.date, z.minutes);
  const out = [];
  for (let i = 0; i < daysAhead; i++) {
    const date = addDays(z.date, i);
    if (daysOff.includes(date)) continue;
    const ranges = week[DAY_KEYS[weekdayOf(date)]] || [];
    for (const range of ranges) {
      // A range is [start, end] or [start, end, slotMinutes]: any start minute and any length work.
      const [start, end] = range;
      const len = Math.max(1, Number(range[2]) || slotMinutes);
      const e = toMinutes(end);
      for (let t = toMinutes(start); t + len <= e; t += len) {
        if (absMinutes(date, t) >= nowAbs + minNoticeMinutes) out.push(`${date}T${fromMinutes(t)}`);
      }
    }
  }
  return out.sort();
}

/**
 * One-off times the Provider adds to a single Offer. With `to`, fills the range every `length` minutes
 * (e.g. 10:10 to 15:00 every 10 minutes); without `to`, a single time.
 */
export function expandRange(date, from, to, length, max = 200) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}$/.test(from || '')) return [];
  const f = toMinutes(from);
  if (f >= 1440) return [];
  if (!to) return [`${date}T${fromMinutes(f)}`];
  if (!/^\d{1,2}:\d{2}$/.test(to)) return [];
  const e = Math.min(toMinutes(to), 1440);
  const len = Math.max(1, Math.floor(Number(length)) || 0);
  const out = [];
  for (let t = f; t + len <= e && out.length < max; t += len) out.push(`${date}T${fromMinutes(t)}`);
  return out;
}

/**
 * The generic week used in lessons mode: every day (Friday included), the same hours (default 08:00 to 17:00), at the chosen
 * lesson length. Nothing about a teacher's availability is stored: the teacher just picks from this grid.
 */
export function lessonsSchedule(lessons = {}, length = 60) {
  const [start, end] = Array.isArray(lessons.hours) && lessons.hours.length === 2 ? lessons.hours : ['08:00', '17:00'];
  const week = {};
  for (const d of DAY_KEYS) week[d] = [[start, end]];
  // 8 days: a full Friday (or any weekday) is always inside the window, even late on that weekday.
  return { slotMinutes: length, daysAhead: lessons.daysAhead || 8, minNoticeMinutes: lessons.minNoticeMinutes ?? 0, daysOff: [], week };
}

/** Group Slots by date: [{ date, times: ['09:00', ...] }] */
export function groupByDate(slots) {
  const map = new Map();
  for (const s of slots) {
    const p = parseSlot(s);
    if (!p) continue;
    if (!map.has(p.date)) map.set(p.date, []);
    map.get(p.date).push(p.time);
  }
  return [...map].map(([date, times]) => ({ date, times }));
}
