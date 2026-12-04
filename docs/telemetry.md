# Anonymous usage counts (telemetry)

This explains what the app reports, why, and how the project maintainer reads it. It is for the **maintainer**, not for Providers: Providers get no statistics screen.

> **Status: OFF for now in lesson-slots.** `TELEMETRY_SITE` in `src/telemetry.js` is empty, so nothing is reported. When it is switched on it will report to this project's **own** GoatCounter site, `lesson-slots` (https://lesson-slots.goatcounter.com), separate from appointment-slots. Because this app is used with children, the guarantees matter most here: **only event names and the site address are sent. Never a name (the student's name is not sent), a phone number, a note, or the times chosen.** When on, clients see a notice at the bottom of the page, and a site can switch it off with `"telemetry": false` in `config.json`.

## Why
The project is a free template that people copy. GitHub counts forks, but not sites made with **Use this template**, and nothing tells the maintainer whether any of them are really used. These counts answer three questions:

1. How many sites exist, and how many are set up?
2. For each site, how often does the Provider use the app?
3. For each site, how many anonymous visitors open its links?

## What is sent
Only an **event name** and a **site id**, through [GoatCounter](https://www.goatcounter.com) (no cookies). The site id is the address of the site, for example `alice.github.io~clinic` (a GitHub Pages site) or `book.example.com`.

| Event | When |
|---|---|
| `visit` | a client page is loaded |
| `offer-opened` / `offer-expired` / `offer-invalid` | a client opens an offer link (valid, expired, or damaged) |
| `ask-whatsapp`, `ask-email`, `ask-confirmed` | a client asks for times: send tapped, "Yes, it was sent" tapped |
| `booking-whatsapp`, `booking-email`, `booking-confirmed` | a client sends a booking request: send tapped, "Yes, it was sent" tapped |
| `provider-opened` | the Provider unlocks the provider page |
| `offer-sent-whatsapp`, `offer-sent-email` | the Provider taps Send on an offer |
| `setup-started`, `setup-opened` | the setup page is opened (first time, or later) |
| `extra-times-added` | the Provider adds extra times to an offer (the times themselves are not sent) |
| `expiry-2h`, `expiry-6h`, `expiry-12h`, `expiry-24h`, `expiry-48h`, `expiry-72h`, `expiry-168h`, `expiry-custom` | the Provider picks how long the link is valid; only the option is sent, not the custom number |

## What is never sent
Names, phone numbers, email addresses, notes, the times a client chose, the Provider's contact details, the PIN, or anything typed into a form. "Confirmed" only means the client tapped "Yes, it was sent": the app cannot see inside WhatsApp or email.

Clients are counted as **anonymous visitors**, not as people. GoatCounter groups visits with a hash that changes daily, so the same person on different days looks like different visitors, and nobody can be identified or contacted from the counts. That is deliberate: a booking page for a clinic should not track named patients.

## Disclosure and opting out
- Clients see a short line at the bottom of the page, and the setup page shows a notice, whenever counting is active.
- Any site can switch it off with `"telemetry": false` at the top level of its `config.json`.
- It never runs on `localhost`, or while previewing in setup.
- Anyone who copies the code can also remove it. Depending on where a Provider works, they may want to mention it in their privacy notice.

## Setting it up (maintainer) and changing the destination
It reports only when `TELEMETRY_SITE` holds a valid GoatCounter site code. In lesson-slots it is empty (off for now); the planned value is `lesson-slots`, this project's own GoatCounter site. To read its numbers later, run the report with `GOATCOUNTER_SITE=lesson-slots` and a token created in that site's settings. If you copy the repo and want your own counts, put your own code there; to send nothing, set it to `''` or add `"telemetry": false` to your `config.json`.

1. Create a free account at goatcounter.com and a site; note its code (the part before `.goatcounter.com`).
2. Put that code in `TELEMETRY_SITE` in `src/telemetry.js` and deploy. Sites that copy the repo after this report to your site unless they opt out.
3. Create an API token in GoatCounter (**Settings → API**) with permission to read statistics.

## The three numbers per provider
The report groups usage per site (one site = one provider) into the three things the maintainer wants to know:

1. **The doctor uses the tool and sends offers:** `tool opens` (provider page unlocked) and `offers sent` (Send tapped on an offer). Two provider features are also counted: `extra times` (extra times added) and `expiry set` (a link expiry chosen; the report's `--json` output shows which option).
2. **Clients ask for a time:** `asks sent` (Send tapped) and `conf` ("Yes, it was sent" tapped).
3. **Clients pick a slot and send it:** `picks sent` and `conf`, the same way.

To see doctor names instead of site addresses, keep a **local** file such as `providers.private.json` (files named `*.private.json` are git-ignored): `{ "alice.github.io~clinic": "Dr. Alice" }`, and run the report with `--names providers.private.json`. The names never leave your machine and are never sent by the app.

## Reading the numbers
```bash
GOATCOUNTER_SITE=<your-code> GOATCOUNTER_TOKEN=<token> node scripts/adoption-report.mjs --days 30 [--names providers.private.json]
```

It prints GitHub's fork count and how many forks have Pages on, how many sites actually report usage (this includes template copies), and one row per provider with the three groups above. Add `--json` for machine-readable output. In GoatCounter itself, the same data appears as paths like `p/<site-id>/offer-opened`.

Notes on the numbers:
- Counts are GoatCounter's own counts. GoatCounter may count a repeat of the same event by the same visitor within one session only once, so a doctor who sends five offers in one sitting might show fewer than five. Check this once on real data before relying on the numbers as exact "times used": send two offers in a row from the provider page and see whether the count goes up by one or two.
- A site that never opens a page after the telemetry code was added will not appear.
- A copy made before telemetry was turned on never reports unless its owner pulls the update: template copies are independent of this repo.
