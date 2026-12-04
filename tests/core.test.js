import test from 'node:test';
import assert from 'node:assert/strict';
import { zonedNow, generateSlots, isFuture, groupByDate, expandRange } from '../src/slots.js';
import { encodeOffer, decodeOffer } from '../src/offer.js';
import { normalizePhone, isValidPhone, whatsappLink, mailtoLink } from '../src/links.js';
import { fillTemplate, formatSlot, formatSlotList, localized, hasText, allTexts } from '../src/messages.js';

const week = { mon: [['09:00', '12:00'], ['16:00', '18:00']], tue: [['09:00', '10:00']] };

test('zonedNow uses the Provider timezone, not the runner timezone', () => {
  const now = new Date('2026-11-27T23:30:00Z');
  assert.deepEqual(zonedNow(now, 'Pacific/Auckland'), { date: '2026-11-28', minutes: 12 * 60 + 30 });
  assert.deepEqual(zonedNow(now, 'America/Los_Angeles'), { date: '2026-11-27', minutes: 15 * 60 + 30 });
});

test('zonedNow across a DST spring-forward day', () => {
  assert.deepEqual(zonedNow(new Date('2026-03-08T06:59:00Z'), 'America/New_York'), { date: '2026-03-08', minutes: 119 });
  assert.deepEqual(zonedNow(new Date('2026-03-08T07:01:00Z'), 'America/New_York'), { date: '2026-03-08', minutes: 181 });
});

test('generateSlots honours ranges, breaks, slot length and days off', () => {
  // Monday 2026-11-30, 06:00 UTC
  const now = new Date('2026-11-30T06:00:00Z');
  const slots = generateSlots({ slotMinutes: 60, daysAhead: 2, minNoticeMinutes: 0, week }, now, 'UTC');
  assert.deepEqual(slots, [
    '2026-11-30T09:00', '2026-11-30T10:00', '2026-11-30T11:00', '2026-11-30T16:00', '2026-11-30T17:00',
    '2026-12-01T09:00',
  ]);
  const off = generateSlots({ slotMinutes: 60, daysAhead: 2, minNoticeMinutes: 0, week, daysOff: ['2026-11-30'] }, now, 'UTC');
  assert.deepEqual(off, ['2026-12-01T09:00']);
});

test('minimum notice and past slots are excluded', () => {
  const now = new Date('2026-11-30T10:30:00Z');
  const slots = generateSlots({ slotMinutes: 60, daysAhead: 1, minNoticeMinutes: 120, week }, now, 'UTC');
  assert.deepEqual(slots, ['2026-11-30T16:00', '2026-11-30T17:00']);
});

test('slots are computed in the Provider timezone', () => {
  // 2026-11-30 06:00 UTC is already 15:00 in Tokyo: morning slots are gone there.
  const now = new Date('2026-11-30T06:00:00Z');
  const slots = generateSlots({ slotMinutes: 60, daysAhead: 1, minNoticeMinutes: 0, week }, now, 'Asia/Tokyo');
  assert.deepEqual(slots, ['2026-11-30T16:00', '2026-11-30T17:00']);
});

test('offer round trip keeps exactly the chosen slots', () => {
  const now = new Date('2026-11-30T06:00:00Z');
  const chosen = ['2026-11-30T16:00', '2026-12-01T09:30', '2026-12-01T10:00'];
  const str = encodeOffer(chosen);
  assert.match(str, /^[A-Za-z0-9._-]+$/);
  const d = decodeOffer(str, now, 'UTC');
  assert.deepEqual(d.slots, chosen);
  assert.equal(d.expired, false);
  assert.equal(d.expiresAt, null);
});

test('offer drops past slots and expires once the last slot has passed', () => {
  const str = encodeOffer(['2026-11-30T09:00', '2026-11-30T16:00']);
  assert.deepEqual(decodeOffer(str, new Date('2026-11-30T10:00:00Z'), 'UTC').slots, ['2026-11-30T16:00']);
  const after = decodeOffer(str, new Date('2026-11-30T17:00:00Z'), 'UTC');
  assert.equal(after.expired, true);
  assert.deepEqual(after.slots, []);
});

test('explicit expiry wins when earlier than the last slot', () => {
  const expiresAt = new Date('2026-11-30T12:00:00Z');
  const str = encodeOffer(['2026-11-30T16:00', '2026-12-02T16:00'], { expiresAt });
  const before = decodeOffer(str, new Date('2026-11-30T11:59:00Z'), 'UTC');
  assert.equal(before.expired, false);
  assert.equal(before.expiresAt.getTime(), expiresAt.getTime());
  assert.equal(before.slots.length, 2);
  const after = decodeOffer(str, new Date('2026-11-30T12:00:00Z'), 'UTC');
  assert.equal(after.expired, true);
  assert.deepEqual(after.slots, []);
});

test('decodeOffer rejects garbage safely', () => {
  const now = new Date('2026-11-30T06:00:00Z');
  for (const bad of ['', 'x', 'v3.20261130-540', 'v1', 'v1.zzzz', 'v1.20261130-9999', 'v1.e!!.20261130-540', null, undefined, 'v1.' + 'a'.repeat(5000)]) {
    assert.equal(decodeOffer(bad, now, 'UTC'), null, String(bad).slice(0, 20));
  }
});

test('phone normalisation', () => {
  assert.equal(normalizePhone('+1 (555) 010-0000'), '15550100000');
  assert.equal(normalizePhone('0501234567', '966'), '966501234567');
  assert.equal(normalizePhone('00966501234567'), '966501234567');
  assert.equal(isValidPhone('123'), false);
  assert.equal(isValidPhone('+966 50 123 4567'), true);
});

test('whatsapp and mailto links are percent-encoded, spaces as %20', () => {
  const wa = whatsappLink('+1 555 010 0000', 'Hi there\nName: A&B');
  assert.equal(wa, 'https://wa.me/15550100000?text=Hi%20there%0AName%3A%20A%26B');
  assert.equal(whatsappLink('', 'x'), 'https://wa.me/?text=x');
  assert.equal(mailtoLink('a@b.co', 'Hi you', 'Line1\nLine2'), 'mailto:a@b.co?subject=Hi%20you&body=Line1%0ALine2');
});

test('templates and slot formatting', () => {
  assert.equal(fillTemplate('Hi {name}, {x}', { name: 'Sam' }), 'Hi Sam, {x}');
  assert.match(formatSlot('2026-11-28T16:00', 'en'), /Saturday/);
  assert.match(formatSlot('2026-11-28T16:00', 'en'), /4:00/);
  assert.match(formatSlot('2026-11-28T16:00', 'ar'), /4:00/);
});

test('isFuture and groupByDate', () => {
  assert.equal(isFuture('2026-11-30T09:00', new Date('2026-11-30T09:00:00Z'), 'UTC'), true);
  assert.equal(isFuture('2026-11-30T09:00', new Date('2026-11-30T09:01:00Z'), 'UTC'), false);
  assert.deepEqual(groupByDate(['2026-11-30T09:00', '2026-11-30T10:00', '2026-12-01T09:00']), [
    { date: '2026-11-30', times: ['09:00', '10:00'] },
    { date: '2026-12-01', times: ['09:00'] },
  ]);
});

test('ranges accept any start minute and their own slot length', () => {
  const now = new Date('2026-11-30T06:00:00Z'); // Monday
  const slots = generateSlots({
    slotMinutes: 30, daysAhead: 1, minNoticeMinutes: 0,
    week: { mon: [['10:10', '10:40', 10], ['11:15', '12:15', 20], ['15:00', '16:00']] },
  }, now, 'UTC');
  assert.deepEqual(slots, [
    '2026-11-30T10:10', '2026-11-30T10:20', '2026-11-30T10:30',
    '2026-11-30T11:15', '2026-11-30T11:35', '2026-11-30T11:55',
    '2026-11-30T15:00', '2026-11-30T15:30',
  ]);
});

test('expandRange fills a range, or adds a single time', () => {
  assert.deepEqual(expandRange('2026-12-01', '14:20', '15:00', 10), [
    '2026-12-01T14:20', '2026-12-01T14:30', '2026-12-01T14:40', '2026-12-01T14:50',
  ]);
  assert.deepEqual(expandRange('2026-12-01', '11:10', '', 10), ['2026-12-01T11:10']);
  assert.deepEqual(expandRange('2026-12-01', '', '15:00', 10), []);
  assert.deepEqual(expandRange('bad', '10:00', '11:00', 10), []);
  assert.deepEqual(expandRange('2026-12-01', '10:00', '09:00', 10), []);
  assert.equal(expandRange('2026-12-01', '00:00', '23:59', 1).length, 200); // capped
});

test('extra odd-minute slots survive an Offer round trip', () => {
  const chosen = ['2026-12-01T11:10', '2026-12-01T14:20', '2026-12-01T14:35'];
  const d = decodeOffer(encodeOffer(chosen), new Date('2026-11-30T06:00:00Z'), 'UTC');
  assert.deepEqual(d.slots, chosen);
});

test('regular runs compress in links and in the message text', () => {
  const run = expandRange('2026-12-01', '10:10', '15:00', 10); // 29 slots
  const str = encodeOffer([...run, '2026-12-01T16:05']);
  assert.ok(str.length < 40, str);
  assert.match(str, /610~890~10_965$/);
  const d = decodeOffer(str, new Date('2026-11-30T06:00:00Z'), 'UTC');
  assert.deepEqual(d.slots, [...run, '2026-12-01T16:05']);
  const text = formatSlotList([...run, '2026-12-01T16:05'], 'en');
  assert.match(text, /10:10 AM - 2:50 PM \(every 10 min\), 4:05 PM/);
  assert.equal(text.split('\n').length, 1);
  assert.equal(decodeOffer('v1.20261201-610~890~0', new Date('2026-11-30T06:00:00Z'), 'UTC'), null);
  assert.equal(decodeOffer('v1.20261201-890~610~10', new Date('2026-11-30T06:00:00Z'), 'UTC'), null);
});

test('names can be plain text or per-language, with fallback', () => {
  const name = { en: 'Dr. Layla', ar: 'د. ليلى' };
  assert.equal(localized(name, 'ar'), 'د. ليلى');
  assert.equal(localized(name, 'en'), 'Dr. Layla');
  assert.equal(localized({ en: 'Only English', ar: '' }, 'ar'), 'Only English'); // falls back
  assert.equal(localized({ ar: 'عربي فقط' }, 'en'), 'عربي فقط');
  assert.equal(localized('Plain', 'ar'), 'Plain');
  assert.equal(localized(undefined, 'en'), '');
  assert.equal(hasText({ en: '', ar: ' ' }), false);
  assert.equal(hasText({ en: '', ar: 'x' }), true);
  assert.equal(hasText('x'), true);
  assert.deepEqual(allTexts(name, 'ar'), ['د. ليلى', 'Dr. Layla']);
  assert.deepEqual(allTexts({ en: 'Same', ar: 'Same' }, 'en'), ['Same']);
  assert.deepEqual(allTexts('Plain', 'en'), ['Plain']);
  assert.deepEqual(allTexts('', 'en'), []);
});
