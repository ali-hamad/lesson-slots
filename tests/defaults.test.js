import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateSlots, DAY_KEYS } from '../src/slots.js';
import { verifyPin, hasPin, DEFAULT_PIN } from '../src/pin.js';

const config = JSON.parse(readFileSync(new URL('../examples/clinic-template.config.json', import.meta.url), 'utf8'));

test('default week is Saturday to Thursday, 9:00 to 17:30 in half-hour slots', () => {
  const week = config.schedule.week;
  for (const d of ['sat', 'sun', 'mon', 'tue', 'wed', 'thu']) assert.deepEqual(week[d], [['09:00', '18:00']], d);
  assert.deepEqual(week.fri, []);
  assert.equal(config.schedule.slotMinutes, 30);
  // A full default Saturday: 18 half-hour slots, 9:00 ... 17:30.
  const slots = generateSlots({ ...config.schedule, daysAhead: 1, minNoticeMinutes: 0 }, new Date('2026-11-28T00:00:00Z'), 'UTC'); // a Saturday
  assert.equal(slots.length, 18);
  assert.equal(slots[0], '2026-11-28T09:00');
  assert.equal(slots.at(-1), '2026-11-28T17:30');
  assert.ok(DAY_KEYS.includes('sat'));
});

test('Friday has no slots by default', () => {
  const slots = generateSlots({ ...config.schedule, daysAhead: 1, minNoticeMinutes: 0 }, new Date('2026-11-27T00:00:00Z'), 'UTC'); // a Friday
  assert.deepEqual(slots, []);
});

test('the shipped config has the default PIN 1234 (and not a plain-text PIN)', async () => {
  assert.equal(DEFAULT_PIN, '1234');
  assert.equal(hasPin(config.provider.pin), true);
  assert.equal(await verifyPin('1234', config.provider.pin), true);
  assert.equal(await verifyPin('1235', config.provider.pin), false);
  assert.ok(!JSON.stringify(config).includes('"1234"'));
});
