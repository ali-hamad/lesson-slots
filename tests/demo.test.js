import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { sampleSlots } from '../src/demo.js';
import { decodeOffer, encodeOffer } from '../src/offer.js';

const html = readFileSync(new URL('../demo.html', import.meta.url), 'utf8');
const block = (lang) => {
  const start = html.indexOf(`<div data-lang="${lang}"`);
  assert.ok(start >= 0, `${lang} section exists`);
  const end = lang === 'en' ? html.indexOf('<div data-lang="ar"') : html.indexOf('</div>\n<script');
  return html.slice(start, end);
};

test('the demo page has an English and an Arabic section with the same structure', () => {
  const [en, ar] = [block('en'), block('ar')];
  const count = (s, re) => (s.match(re) || []).length;
  for (const re of [/<section class="card">/g, /<ol class="steps">/g, /<li>/g, /<img /g, /data-sample-link/g, /href="provider\.html"/g]) {
    assert.equal(count(ar, re), count(en, re), String(re));
  }
  assert.match(html, /<div data-lang="ar" dir="rtl" lang="ar" hidden>/); // Arabic is right-to-left
  assert.match(ar, /واتساب/); // real Arabic text, not a copy of the English
  assert.ok(!/WhatsApp/.test(ar.replace(/<[^>]+>/g, '')), 'Arabic section does not use the English app name');
});

test('every image on the demo page exists, with the language prefix matching its section', () => {
  for (const lang of ['en', 'ar']) {
    const srcs = [...block(lang).matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(srcs.length, 4);
    for (const src of srcs) {
      assert.ok(src.startsWith(`assets/demo/${lang}-`), src);
      assert.ok(existsSync(new URL(`../${src}`, import.meta.url)), `${src} exists`);
    }
  }
});

test('every screenshot has alt text (the decorative header logo is meant to have none)', () => {
  const shots = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]).filter((tag) => !tag.includes('id="brandLogo"'));
  assert.equal(shots.length, 8);
  for (const tag of shots) assert.match(tag, /alt="[^"]+"/, tag);
});

test('the sample links are built from fresh dates so they never expire', () => {
  const now = new Date('2030-01-06T12:00:00Z');
  const slots = sampleSlots(now, 'UTC');
  assert.deepEqual(slots, ['2030-01-07T09:00', '2030-01-07T10:00', '2030-01-08T14:00', '2030-01-08T15:00']);
  const d = decodeOffer(encodeOffer(slots, { teacher: 'أ. سارة', length: 60, maxPicks: 2 }), now, 'UTC');
  assert.equal(d.expired, false);
  assert.equal(d.slots.length, 4);
  assert.equal(d.teacher, 'أ. سارة');
  // a day later the same code gives a later sample
  assert.equal(sampleSlots(new Date('2030-01-09T12:00:00Z'), 'UTC')[0], '2030-01-10T09:00');
});

test('the page is stamped like the others so a stale cached copy can heal', () => {
  assert.match(html, /<meta name="build" content="dev">/);
  assert.match(readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8'), /'demo\.html'/);
});
