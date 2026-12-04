import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { needsSetup, isTemplate } from '../src/common.js';
import { verifyPin } from '../src/pin.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const CLINIC = 'examples/clinic-template.config.json'; // the inherited clinic template (config.json is the lessons config here)

test('the clinic template config is the sample template, flagged and with a note to run setup', () => {
  const config = read(CLINIC);
  assert.equal(isTemplate(config), true); // pages show the "this is a template" banner
  assert.match(config._note, /template/i);
  assert.match(config._note, /setup/i);
  assert.equal(needsSetup(config), false); // it is a working demo, not an empty shell
  assert.equal(config.provider.name.en, 'Dr. Sample');
  assert.equal(config.publicPage, false);
  assert.notEqual(config.telemetry, false); // telemetry is documented as on by default
});

test('the sample template only uses obviously fictional contact details', () => {
  const { provider } = read(CLINIC);
  assert.equal(provider.whatsapp, '+1 555 010 0000'); // reserved fictional number
  assert.equal(provider.email, 'clinic@example.com');
});

test('a config produced by setup is not a template', () => {
  assert.equal(isTemplate({ provider: { name: 'Dr. Real' } }), false);
  assert.equal(isTemplate({ template: false }), false);
  assert.equal(isTemplate(undefined), false);
});

test('the example clinic config is a complete site with the default PIN and is not a template', async () => {
  const config = read('examples/clinic.config.json');
  assert.equal(needsSetup(config), false);
  assert.equal(isTemplate(config), false);
  assert.equal(await verifyPin('1234', config.provider.pin), true);
  assert.equal(typeof config.provider.name, 'object'); // bilingual
});

test('package.json matches the newest released version in the changelog, and cannot be published', () => {
  const pkg = read('package.json');
  assert.equal(pkg.private, true);
  const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  const newest = /^## \[(\d+\.\d+\.\d+)\]/m.exec(changelog)?.[1]; // first versioned heading ("Unreleased" is skipped)
  assert.equal(pkg.version, newest);
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
});
