import test from 'node:test';
import assert from 'node:assert/strict';
import { en } from '../src/locales/en.js';
import { ar } from '../src/locales/ar.js';

const vars = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

for (const part of ['ui', 'messages']) {
  test(`English and Arabic have the same ${part} keys`, () => {
    const a = Object.keys(en[part]).sort();
    const b = Object.keys(ar[part]).sort();
    assert.deepEqual(a.filter((k) => !b.includes(k)), [], 'missing in Arabic');
    assert.deepEqual(b.filter((k) => !a.includes(k)), [], 'missing in English');
  });

  test(`every ${part} string uses the same {placeholders} in both languages`, () => {
    for (const key of Object.keys(en[part])) {
      assert.deepEqual(vars(ar[part][key]), vars(en[part][key]), `${part}.${key}`);
    }
  });
}
