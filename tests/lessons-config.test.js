import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isLessons, timeZoneOf, isTemplate } from '../src/common.js';
import { generateSlots, lessonsSchedule } from '../src/slots.js';

const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8'));

test('config.json is the lessons config: no contact details, no PIN, no template flag', () => {
  assert.equal(isLessons(config), true);
  assert.equal(isTemplate(config), false);
  assert.equal(config.provider, undefined);
  assert.ok(!JSON.stringify(config).includes('555'), 'no phone numbers anywhere');
  assert.ok(!JSON.stringify(config).includes('pin'), 'no PIN');
  assert.deepEqual(config.lessons.lengths, [30, 60]);
  assert.deepEqual(config.lessons.maxPicks, [1, 2, 3, 4, 5]);
  assert.equal(config.lessons.daysAhead, 8);
  assert.deepEqual(config.lessons.hours, ['08:00', '17:00']);
});

test('the generic week is every day, 8:00 to 17:00, at the chosen length', () => {
  const now = new Date('2030-01-06T00:00:00Z'); // a Sunday
  const schedule = (len) => ({ ...lessonsSchedule({ ...config.lessons, daysAhead: 7 }, len), minNoticeMinutes: 0 });
  const half = generateSlots(schedule(30), now, 'UTC');
  const hour = generateSlots(schedule(60), now, 'UTC');
  assert.equal(half.length, 7 * 18); // 8:00 ... 16:30
  assert.equal(hour.length, 7 * 9); // 8:00 ... 16:00
  assert.equal(half[0], '2030-01-06T08:00');
  assert.equal(half.at(-1), '2030-01-12T16:30');
  assert.equal(hour.at(-1), '2030-01-12T16:00');
  // Friday and Saturday are included: lessons run on the whole week
  assert.ok(hour.some((s) => s.startsWith('2030-01-11')) && hour.some((s) => s.startsWith('2030-01-12')));
});

test('time zone: auto means this device, bad values never crash', () => {
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert.equal(timeZoneOf({ mode: 'lessons', locale: { timeZone: 'auto' } }), device);
  assert.equal(timeZoneOf({ mode: 'lessons' }), device); // lessons without a value: device
  assert.equal(timeZoneOf({ locale: { timeZone: 'auto' } }), device);
  assert.equal(timeZoneOf({ locale: { timeZone: 'Asia/Riyadh' } }), 'Asia/Riyadh');
  assert.equal(timeZoneOf({}), 'UTC'); // clinic default is unchanged
  assert.equal(timeZoneOf({ locale: { timeZone: 'Mars/Olympus' } }), 'UTC');
  assert.equal(timeZoneOf(undefined), 'UTC');
});

test('lessonsSchedule has sane defaults', () => {
  const s = lessonsSchedule({}, 30);
  assert.equal(s.slotMinutes, 30);
  assert.equal(s.daysAhead, 8);
  assert.deepEqual(s.week.sun, [['08:00', '17:00']]);
});

test('a real PNG thumbnail is configured, because WhatsApp link previews ignore SVG', () => {
  const file = new URL('../' + config.brand.thumbnail, import.meta.url);
  assert.match(config.brand.thumbnail, /\.png$/);
  const bytes = readFileSync(file);
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'PNG signature');
  assert.ok(bytes.length > 5000, 'not an empty or broken image'); // a blank rendering is only a couple of KB
  assert.equal(bytes.readUInt32BE(16), 512); // width
  assert.equal(bytes.readUInt32BE(20), 512); // height
});

test('every weekday, Friday included, is always offered: whatever day and hour it is now', () => {
  const schedule = { ...lessonsSchedule(config.lessons, 60), minNoticeMinutes: 0 };
  for (let day = 0; day < 7; day++) {
    for (const hour of ['00:00', '12:00', '20:00']) {
      const now = new Date(`2030-01-${String(6 + day).padStart(2, '0')}T${hour}:00Z`); // 2030-01-06 is a Sunday
      const weekdays = new Set(generateSlots(schedule, now, 'UTC').map((s) => new Date(`${s.slice(0, 10)}T00:00:00Z`).getUTCDay()));
      assert.equal(weekdays.size, 7, `all 7 weekdays on day ${day} at ${hour}`);
      assert.ok(weekdays.has(5), `Friday is offered on day ${day} at ${hour}`);
    }
  }
});

test('the old 7-day window really did hide Friday late on a Friday (why the window is 8 days)', () => {
  const sevenDays = { ...lessonsSchedule({ ...config.lessons, daysAhead: 7 }, 60), minNoticeMinutes: 0 };
  const fridayEvening = new Date('2030-01-11T20:00:00Z'); // 2030-01-11 is a Friday
  const weekdays = new Set(generateSlots(sevenDays, fridayEvening, 'UTC').map((s) => new Date(`${s.slice(0, 10)}T00:00:00Z`).getUTCDay()));
  assert.equal(weekdays.has(5), false);
});

test('a teacher can allow a student to pick up to 5 times', async () => {
  const { encodeOffer, decodeOffer } = await import('../src/offer.js');
  const slots = ['2030-01-07T09:00', '2030-01-07T10:00', '2030-01-08T14:00', '2030-01-08T15:00', '2030-01-09T16:00', '2030-01-09T08:00'];
  const d = decodeOffer(encodeOffer(slots, { teacher: 'T', length: 60, maxPicks: 5 }), new Date('2030-01-06T06:00:00Z'), 'UTC');
  assert.equal(d.maxPicks, 5);
  assert.equal(d.slots.length, 6);
});
