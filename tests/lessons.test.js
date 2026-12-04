import test from 'node:test';
import assert from 'node:assert/strict';
import { makeT, msgTemplate } from '../src/common.js';
import { lengthLabel, buildOfferText, buildPickText, applyPick, resumablePicks, zoneStatus } from '../src/lessons.js';

const en = makeT('en');
const ar = makeT('ar');
const tpl = (lang, key) => msgTemplate({}, lang, key);
const SLOTS = ['2030-01-07T08:00', '2030-01-07T08:30', '2030-01-07T09:00', '2030-01-07T09:30', '2030-01-07T10:00'];

test('lesson length reads as "1 hour" or "{n} minutes", in both languages', () => {
  assert.equal(lengthLabel(60, en), '1 hour');
  assert.equal(lengthLabel(30, en), '30 minutes');
  assert.equal(lengthLabel(45, en), '45 minutes');
  assert.equal(lengthLabel(60, ar), 'ساعة واحدة');
  assert.equal(lengthLabel(30, ar), '30 دقيقة');
});

test('the teacher message names the teacher, length, limit, every time on its own line, and the link', () => {
  const text = buildOfferText({ template: tpl('en', 'offerLessons'), teacher: 'Ms. Sara', length: 30, limit: 3, slots: SLOTS, link: 'https://x.test/#o=abc', lang: 'en', t: en });
  assert.match(text, /^Hello! Ms\. Sara has these lesson times \(30 minutes\)\. Please pick up to 3:/);
  assert.match(text, /8:00 AM, 8:30 AM, 9:00 AM, 9:30 AM, 10:00 AM/); // five in a row, NOT collapsed into "every 30 min"
  assert.ok(!text.includes('every'));
  assert.ok(text.endsWith('https://x.test/#o=abc'));
});

test('the teacher message falls back to "your teacher" when no name is given, and works in Arabic', () => {
  const noName = buildOfferText({ template: tpl('en', 'offerLessons'), teacher: '', length: 60, limit: 2, slots: SLOTS.slice(0, 2), link: 'L', lang: 'en', t: en });
  assert.match(noName, /Hello! your teacher has these lesson times \(1 hour\)/);
  const arabic = buildOfferText({ template: tpl('ar', 'offerLessons'), teacher: 'أ. ليلى', length: 60, limit: 5, slots: SLOTS.slice(0, 2), link: 'L', lang: 'ar', t: ar });
  assert.match(arabic, /^مرحباً! لدى أ\. ليلى هذه المواعيد للدروس \(ساعة واحدة\)\. يرجى اختيار حتى 5:/);
  assert.ok(!/\{\w+\}/.test(arabic), 'no unfilled placeholder');
});

test('the student message lists the picks in order, names the teacher and the student', () => {
  const text = buildPickText({ template: tpl('en', 'lessonPick'), noteLabel: 'Note', teacher: 'Ms. Sara', name: 'Yousef', length: 60, picks: new Set(['2030-01-08T14:00', '2030-01-07T09:00']), note: '', lang: 'en', t: en });
  const lines = text.split('\n');
  assert.equal(lines[0], 'Hello Ms. Sara! This is Yousef. I would like these lesson times (1 hour):');
  assert.match(lines[1], /^• .*Monday.*9:00 AM$/); // sorted: the earlier day first
  assert.match(lines[2], /^• .*Tuesday.*2:00 PM$/);
  assert.equal(lines.length, 3);
});

test('a note is added on its own line, and a link without a lesson length leaves no empty "()"', () => {
  const withNote = buildPickText({ template: tpl('en', 'lessonPick'), noteLabel: 'Note', teacher: '', name: 'Sam', length: null, picks: ['2030-01-07T09:00'], note: 'after school', lang: 'en', t: en });
  assert.ok(withNote.startsWith('Hello! This is Sam. I would like these lesson times:'), withNote);
  assert.ok(!withNote.includes('()'));
  assert.ok(withNote.endsWith('\nNote: after school'));
  const arabic = buildPickText({ template: tpl('ar', 'lessonPick'), noteLabel: 'ملاحظة', teacher: 'أ. سارة', name: 'يوسف', length: null, picks: ['2030-01-07T09:00'], note: '', lang: 'ar', t: ar });
  assert.ok(!arabic.includes('()'));
});

test('picking: add, remove, refuse at the limit, and a limit of 1 replaces the pick', () => {
  let r = applyPick(new Set(), 'a', 2);
  assert.deepEqual([...r.picks], ['a']);
  r = applyPick(r.picks, 'b', 2);
  assert.deepEqual([...r.picks], ['a', 'b']);
  r = applyPick(r.picks, 'c', 2); // over the limit
  assert.equal(r.refused, true);
  assert.deepEqual([...r.picks], ['a', 'b']);
  r = applyPick(r.picks, 'a', 2); // tapping a picked time removes it, even at the limit
  assert.deepEqual([...r.picks], ['b']);
  assert.equal(r.refused, false);
  r = applyPick(new Set(['x']), 'y', 1); // limit 1: replace
  assert.deepEqual([...r.picks], ['y']);
  assert.equal(r.refused, false);
  r = applyPick(new Set(['x']), 'x', 1);
  assert.deepEqual([...r.picks], []);
});

test('the limit is the teacher\'s number even when fewer times were offered (what the message said)', () => {
  let picks = new Set();
  for (const s of ['a', 'b']) picks = applyPick(picks, s, 5).picks; // 2 offered, limit 5
  assert.equal(picks.size, 2);
  assert.equal(applyPick(picks, 'c', 5).refused, false);
});

test('a saved draft restores only times still offered, at most the limit, and never drops everything silently', () => {
  const draft = { mode: 'lesson', picks: ['a', 'b', 'c'] };
  assert.deepEqual(resumablePicks(draft, ['a', 'b', 'c', 'd'], 5), ['a', 'b', 'c']);
  assert.deepEqual(resumablePicks(draft, ['a', 'b', 'c'], 2), ['a', 'b']); // limit lowered: keep what fits
  assert.deepEqual(resumablePicks(draft, ['b', 'z'], 3), ['b']); // 'a' and 'c' are no longer offered
  assert.equal(resumablePicks(draft, ['x', 'y'], 3), null);
  assert.equal(resumablePicks({ mode: 'ask', picks: ['a'] }, ['a'], 3), null);
  assert.equal(resumablePicks({ mode: 'lesson' }, ['a'], 3), null);
  assert.equal(resumablePicks(null, ['a'], 3), null);
});

test('zone check: same wall-clock time is fine (even with a different zone name), a different one is flagged', () => {
  const now = new Date('2030-01-07T12:00:00Z');
  assert.deepEqual(zoneStatus(null, 'UTC', now), { known: false, differs: false }); // an old link has no zone
  assert.deepEqual(zoneStatus('UTC', 'UTC', now), { known: true, differs: false });
  assert.equal(zoneStatus('Asia/Hebron', 'Asia/Jerusalem', now).differs, false); // alias: same clock
  assert.equal(zoneStatus('Asia/Hebron', 'Europe/London', now).differs, true); // 2 hours apart in winter
  assert.equal(zoneStatus('Pacific/Auckland', 'UTC', now).differs, true); // even the date differs
});

test('buildOfferText: optional title and description sit between the greeting and the pick request', () => {
  const base = { template: tpl('en', 'offerLessons'), teacher: 'Sara', length: 60, limit: 2, slots: SLOTS.slice(0, 2), link: 'L', lang: 'en', t: en };
  const plain = buildOfferText(base);
  assert.match(plain, /\(1 hour\)\. Please pick up to 2:/); // unchanged when empty
  const full = buildOfferText({ ...base, title: 'Math', description: 'Bring a notebook' });
  assert.match(full, /\(1 hour\)\.\n\n\*Math\*\nBring a notebook\n\nPlease pick up to 2:/);
  assert.match(buildOfferText({ ...base, description: 'Only text' }), /\.\n\nOnly text\n\nPlease/);
  const ar = buildOfferText({ ...base, lang: 'ar', template: tpl('ar', 'offerLessons'), t: makeT('ar'), title: 'الرياضيات' });
  assert.match(ar, /\*الرياضيات\*/);
});
