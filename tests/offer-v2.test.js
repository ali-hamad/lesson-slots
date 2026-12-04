import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeOffer, decodeOffer, cleanName } from '../src/offer.js';
import { formatSlotList } from '../src/messages.js';

const NOW = new Date('2030-01-06T06:00:00Z');
const SLOTS = ['2030-01-07T08:00', '2030-01-07T12:00', '2030-01-07T15:00', '2030-01-09T14:00', '2030-01-09T15:30'];
const dec = (s) => decodeOffer(s, NOW, 'UTC');

test('a lesson offer round-trips teacher, length, limit and slots', () => {
  const s = encodeOffer(SLOTS, { teacher: 'Ms. Sara', length: 60, maxPicks: 2 });
  assert.match(s, /^v2\./);
  assert.match(s, /^[A-Za-z0-9._~-]+$/); // URL-safe
  const d = dec(s);
  assert.deepEqual(d.slots, SLOTS);
  assert.equal(d.teacher, 'Ms. Sara');
  assert.equal(d.length, 60);
  assert.equal(d.maxPicks, 2);
});

test('Arabic names, dots, slashes and plus signs survive a trip through the URL hash', () => {
  for (const name of ['سارة محمد', 'Mr. O\'Neil / Math + Art', 'أ. ليلى', 'Zoë 😀']) {
    const s = encodeOffer(SLOTS, { teacher: name, length: 30, maxPicks: 3 });
    const viaUrl = new URLSearchParams('o=' + s).get('o'); // what the client page actually does
    assert.equal(dec(viaUrl).teacher, name, name);
  }
});

test('clinic offers are unchanged: v1, no lesson fields', () => {
  const s = encodeOffer(SLOTS);
  assert.match(s, /^v1\./);
  const d = dec(s);
  assert.equal(d.teacher, null);
  assert.equal(d.length, null);
  assert.equal(d.maxPicks, null);
  assert.deepEqual(d.slots, SLOTS);
});

test('expiry still works next to lesson fields', () => {
  const expiresAt = new Date('2030-01-06T12:00:00Z');
  const s = encodeOffer(SLOTS, { expiresAt, teacher: 'T', length: 60, maxPicks: 1 });
  assert.equal(dec(s).expiresAt.getTime(), expiresAt.getTime());
  assert.equal(decodeOffer(s, new Date('2030-01-06T12:00:00Z'), 'UTC').expired, true);
});

test('names are cleaned: control, zero-width and bidi-override characters are removed, length is capped', () => {
  assert.equal(cleanName('  Sa‮ra\u0007  ​x '), 'Sara x');
  assert.equal(cleanName('a⁦b⁩c'), 'abc');
  assert.equal(cleanName('A   B'), 'A B');
  assert.equal(cleanName('x'.repeat(100)).length, 40);
  assert.equal(cleanName(undefined), '');
  const d = dec(encodeOffer(SLOTS, { teacher: 'Evil‮gnp.exe', length: 60, maxPicks: 1 }));
  assert.ok(!/[‪-‮]/.test(d.teacher));
});

test('lesson details are validated and clamped when decoding', () => {
  const base = 'v2.20300107-480_720';
  assert.equal(dec(`${base}`).teacher, null);
  assert.equal(dec(`v2.l999.20300107-480`).length, 240); // clamped
  assert.equal(dec(`v2.l1.20300107-480`).length, 5);
  assert.equal(dec(`v2.m0.20300107-480`).maxPicks, 1);
  for (const bad of ['v2.nAAAA!.20300107-480', 'v2.l.20300107-480', 'v2.mx.20300107-480', 'v2.n.20300107-480', 'v2.m12.20300107-480']) {
    assert.equal(dec(bad), null, bad);
  }
  assert.equal(dec('v2.n' + 'A'.repeat(300) + '.20300107-480'), null);
});

test('lesson fields are only accepted in v2, and unknown versions are rejected', () => {
  assert.equal(dec('v1.l60.20300107-480'), null);
  assert.equal(dec('v1.m2.20300107-480'), null);
  assert.equal(dec('v3.20300107-480'), null);
  assert.equal(dec('v2.20300107-480').slots.length, 1); // v2 without lesson fields is fine
});

test('invalid base64 or invalid UTF-8 in the name makes the offer invalid', () => {
  assert.equal(dec('v2.n_w.20300107-480'), null); // 0xFF alone is not valid UTF-8
});

test('lesson messages can list every time on its own', () => {
  const run = ['08:00', '08:30', '09:00', '09:30', '10:00'].map((t) => `2030-01-07T${t}`);
  assert.match(formatSlotList(run, 'en'), /every 30 min/); // default: collapsed (clinic offers)
  const plain = formatSlotList(run, 'en', undefined, { collapse: false });
  assert.ok(!plain.includes('every'));
  assert.match(plain, /8:00 AM, 8:30 AM, 9:00 AM, 9:30 AM, 10:00 AM/);
});
