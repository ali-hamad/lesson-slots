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

test('the teacher\'s time zone travels in the offer, and an unknown zone is ignored, not fatal', () => {
  const s = encodeOffer(SLOTS, { teacher: 'T', length: 60, maxPicks: 2, timeZone: 'Asia/Hebron' });
  assert.match(s, /^[A-Za-z0-9._~-]+$/);
  assert.equal(dec(s).timeZone, 'Asia/Hebron');
  assert.equal(dec(encodeOffer(SLOTS, { teacher: 'T', length: 60, maxPicks: 2 })).timeZone, null);
  assert.equal(dec(encodeOffer(SLOTS)).timeZone, null); // v1 offers have none
  // not a zone Intl knows: the offer still works, just without a zone
  assert.equal(encodeOffer(SLOTS, { teacher: 'T', timeZone: 'Mars/Olympus' }).includes('.z'), false);
  const forged = 'v2.z' + Buffer.from('Mars/Olympus').toString('base64url') + '.20300107-480';
  assert.equal(dec(forged).timeZone, null);
  assert.equal(dec('v2.zAAAA!.20300107-480'), null); // malformed segment
  assert.equal(dec('v1.z' + Buffer.from('UTC').toString('base64url') + '.20300107-480'), null); // zones are v2 only
});

test('"is it still in the future?" is judged in the offer\'s own zone, not the viewer\'s', () => {
  const slot = ['2030-01-07T09:00'];
  const now = new Date('2030-01-07T00:30:00Z'); // 00:30 in UTC, but already 13:30 in Auckland
  const inUtc = decodeOffer(encodeOffer(slot, { teacher: 'T', timeZone: 'UTC' }), now, 'Pacific/Auckland');
  assert.equal(inUtc.expired, false); // the teacher's clock says 00:30: 09:00 is ahead
  assert.equal(inUtc.slots.length, 1);
  const inAuckland = decodeOffer(encodeOffer(slot, { teacher: 'T', timeZone: 'Pacific/Auckland' }), now, 'UTC');
  assert.equal(inAuckland.expired, true); // the teacher's clock says 13:30: 09:00 has passed
  const noZone = decodeOffer(encodeOffer(slot, { teacher: 'T' }), now, 'Pacific/Auckland'); // no zone: the viewer's, as before
  assert.equal(noZone.expired, true);
});

test('lesson title and description round trip, including Arabic and line breaks', async () => {
  const { cleanText } = await import('../src/offer.js');
  const now = new Date('2030-01-01T00:00:00Z');
  const slots = ['2030-01-02T10:00'];
  const link = encodeOffer(slots, { teacher: 'Sara', length: 60, maxPicks: 2, title: 'الرياضيات', description: 'أحضر دفترك\nand a pen' });
  const o = decodeOffer(link, now, 'UTC');
  assert.equal(o.title, 'الرياضيات');
  assert.equal(o.description, 'أحضر دفترك\nand a pen');
  assert.ok(link.startsWith('v2.'));
  // both are optional
  const bare = decodeOffer(encodeOffer(slots, { teacher: 'Sara' }), now, 'UTC');
  assert.equal(bare.title, null);
  assert.equal(bare.description, null);
  // cleaned and capped
  assert.equal(cleanText('  a‮  b​ ', 50), 'a b');
  assert.equal(cleanText('x'.repeat(80), 50).length, 50);
  assert.equal(cleanText('1\n\n\n2\n3\n4\n5\n6', 200, { multiline: true }), '1\n2\n3\n4');
  // v1 links do not accept them
  assert.equal(decodeOffer('v1.tQQ.20300102-600', now, 'UTC'), null);
});
