import test from 'node:test';
import assert from 'node:assert/strict';
import { providerId, eventPath, telemetryBase, isValidCode } from '../src/telemetry.js';
import { parsePath, summarize, forkSiteId, matchForks } from '../scripts/adoption-report.mjs';

test('a site id is stable and anonymous', () => {
  assert.equal(providerId('alice.github.io', '/clinic/index.html'), 'alice.github.io~clinic');
  assert.equal(providerId('Alice.GitHub.io', '/Clinic/'), 'alice.github.io~clinic');
  assert.equal(providerId('book.example.com', '/anything/here'), 'book.example.com');
  assert.equal(providerId('alice.github.io', '/'), 'alice.github.io'); // user page, no repo segment
  assert.equal(providerId('a b.com', ''), 'a-b.com');
  assert.equal(eventPath('alice.github.io~clinic', 'visit'), 'p/alice.github.io~clinic/visit');
});

test('telemetry is off unless a site code is set, and respects every opt-out', () => {
  const on = { site: 'maintainer', host: 'alice.github.io', search: '' };
  assert.equal(telemetryBase({}, on), 'https://maintainer.goatcounter.com');
  assert.equal(telemetryBase({}, { ...on, site: '' }), ''); // shipped default: off
  assert.equal(telemetryBase({ telemetry: false }, on), ''); // a site can opt out
  assert.equal(telemetryBase({}, { ...on, search: '?preview=1' }), ''); // setup preview
  for (const host of ['localhost', '127.0.0.1', '[::1]', 'dev.localhost']) assert.equal(telemetryBase({}, { ...on, host }), '', host);
  assert.equal(telemetryBase({}, { ...on, site: 'evil.com/x' }), '');
  assert.equal(isValidCode('my-site'), true);
});

test('event paths parse back into site and event', () => {
  assert.deepEqual(parsePath('p/alice.github.io~clinic/offer-opened'), { id: 'alice.github.io~clinic', event: 'offer-opened' });
  assert.deepEqual(parsePath('/p/x/visit'), { id: 'x', event: 'visit' });
  for (const bad of ['/', '/provider.html', 'p/x', 'p//visit', undefined, 'q/x/visit']) assert.equal(parsePath(bad), null, String(bad));
});

test('summarize groups events per site', () => {
  const hits = [
    { path: 'p/alice.github.io~clinic/visit', count: 40 },
    { path: 'p/alice.github.io~clinic/offer-opened', count: 25 },
    { path: 'p/alice.github.io~clinic/booking-confirmed', count: 9 },
    { path: 'p/alice.github.io~clinic/ask-confirmed', count: 3 },
    { path: 'p/alice.github.io~clinic/provider-opened', count: 12 },
    { path: 'p/alice.github.io~clinic/offer-sent-whatsapp', count: 20 },
    { path: 'p/alice.github.io~clinic/offer-sent-email', count: 2 },
    { path: 'p/bob.github.io~tutor/visit', count: 5 },
    { path: '/some/other/page', count: 99 },
  ];
  const rows = summarize(hits);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    id: 'alice.github.io~clinic', visitors: 40, linksOpened: 25, requestsConfirmed: 12,
    providerSessions: 12, offersSent: 22, asksSent: 0, asksConfirmed: 3, picksSent: 0, picksConfirmed: 9,
    extraTimesAdded: 0, expirySet: 0, setUp: true, events: rows[0].events,
  });
  assert.equal(rows[1].id, 'bob.github.io~tutor');
  assert.equal(rows[1].setUp, false); // visited but the provider never opened setup or the provider page
  assert.deepEqual(summarize([]), []);
  assert.deepEqual(summarize(undefined), []);
});

test('forks are matched to the sites that report usage', () => {
  assert.equal(forkSiteId('Alice/Clinic'), 'alice.github.io~clinic');
  const rows = summarize([{ path: 'p/alice.github.io~clinic/visit', count: 1 }]);
  const forks = matchForks([{ full_name: 'alice/clinic' }, { full_name: 'carol/clinic' }], rows);
  assert.deepEqual(forks.map((f) => f.reporting), [true, false]);
});

test('asks and slot picks are reported separately, taps and confirmations apart', () => {
  const [r] = summarize([
    { path: 'p/a.github.io~c/ask-whatsapp', count: 4 },
    { path: 'p/a.github.io~c/ask-email', count: 1 },
    { path: 'p/a.github.io~c/ask-confirmed', count: 3 },
    { path: 'p/a.github.io~c/booking-whatsapp', count: 7 },
    { path: 'p/a.github.io~c/booking-email', count: 2 },
    { path: 'p/a.github.io~c/booking-confirmed', count: 6 },
    { path: 'p/a.github.io~c/provider-opened', count: 5 },
    { path: 'p/a.github.io~c/offer-sent-whatsapp', count: 8 },
  ]);
  assert.equal(r.asksSent, 5);
  assert.equal(r.asksConfirmed, 3);
  assert.equal(r.picksSent, 9);
  assert.equal(r.picksConfirmed, 6);
  assert.equal(r.providerSessions, 5);
  assert.equal(r.offersSent, 8);
});

test('extra times and expiry choices are counted per provider', () => {
  const [r] = summarize([
    { path: 'p/a.github.io~c/extra-times-added', count: 4 },
    { path: 'p/a.github.io~c/expiry-24h', count: 3 },
    { path: 'p/a.github.io~c/expiry-custom', count: 1 },
    { path: 'p/a.github.io~c/expiry-2h', count: 2 },
    { path: 'p/a.github.io~c/offer-sent-email', count: 1 },
  ]);
  assert.equal(r.extraTimesAdded, 4);
  assert.equal(r.expirySet, 6);
  assert.equal(r.events['expiry-24h'], 3);
  assert.equal(parsePath('p/a.github.io~c/expiry-168h').event, 'expiry-168h');
});

test('this project reports to its own GoatCounter site, not the clinic app\'s', async () => {
  const { TELEMETRY_SITE, TELEMETRY_INFO_URL } = await import('../src/telemetry.js');
  assert.equal(TELEMETRY_SITE, 'lesson-slots');
  assert.notEqual(TELEMETRY_SITE, 'appointment-slots');
  assert.match(TELEMETRY_INFO_URL, /ali-hamad\/lesson-slots\//);
});
