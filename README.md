# lesson-slots

> **Work in progress.** A slot picker for teachers and children: a teacher picks a few times from a generic week (30 minutes or 1 hour, 8 AM to 5 PM), sends them on WhatsApp, and the student picks up to the number the teacher allowed and sends the choice back to the teacher or the group. No stored availability, no phone numbers, no accounts. The design and the build plan are in [docs/PLAN.md](docs/PLAN.md).
>
> This project started from [appointment-slots](https://github.com/ali-hamad/appointment-slots) v1.0.1. Everything below still describes that app until the lessons mode lands.

A free, forkable booking page for anyone who sells their time: clinics, tutors, barbers, consultants.

You send a client your open time slots as **one link** over WhatsApp or email. They pick a slot, enter their name and phone, and send the booking request back to you on WhatsApp or email. No server, no accounts, no cost: it runs on GitHub Pages.

> **Two things to know before you use this template**
> 1. **It is a template with sample data** ("Dr. Sample / Sample Clinic", a fictional phone number). Every page shows a *"this is a template"* banner with a **Start setup** link until you set it up. Fill in your own details there and save the generated `config.json` (step-by-step: [docs/user-guide.md](docs/user-guide.md)). **Setup and the provider page ask for a PIN. The default PIN is `1234`** (so type 1, 2, 3, 4 the first time) and you change it in Setup.
> 2. **Anonymous usage counts are on by default.** The app reports event names only (never names, phone numbers or chosen times) to the project maintainer, so we can see whether and how it is used. A notice is shown on the pages, and you can switch it off with `"telemetry": false` in `config.json`. See [docs/telemetry.md](docs/telemetry.md).

- **Offer links** carry exactly the slots you chose. They expire after the last slot passes, or earlier if you set a time limit (2 hours to 7 days, or custom).
- **Any time, any length.** Working hours can start at any minute (10:10, 11:15) with any slot length (10, 15, 20 minutes), per day. When sending, add extra one-off times or fill a range, e.g. "10:10 to 15:00 every 10 minutes".
- **Provider PIN.** The provider page and Setup are locked with a PIN, always, including the first time. The default is **1234** (type 1, 2, 3, 4); change it in Setup (4–8 digits). It is a simple lock, not strong security; see [docs/deploy.md](docs/deploy.md) for real protection. Setup is only reachable from the provider page.
- **Default week.** Saturday to Thursday, 9:00 AM to 5:30 PM in half-hour slots (Friday off). Change days, hours and slot length in Setup.
- **Anonymous usage counts**, on by default and shown on the pages; any site can opt out. See [docs/telemetry.md](docs/telemetry.md).
- **Mobile first.** Clients and the Provider mostly use phones; every page is designed for a phone screen first.
- **Clients see only what you offer.** A link shows exactly the times you ticked; a damaged link shows "not valid", never your full schedule. The home page does not list your times: it offers **Ask for an available time** (the client sends you a message and you reply with a link) and a **Provider** button for you. Listing all open times on the home page is an option you can switch on in setup.
- **Request, not auto-booking.** A booking is a request until you reply to confirm it. With the optional Cloudflare admin mode you can mark times as booked so they disappear from every link. See [ADR 0001](docs/adr/0001-static-site-request-only-booking.md).
- **Did it send?** After tapping WhatsApp or email, the client sees "Did your message go through?" with *Edit & resend*, *Try the other channel* and *Copy message*. Unsent details are kept in the browser.
- **English and Arabic** (right-to-left) built in, including your name, title and tagline in both languages: each visitor sees them in their own language. Add a language by copying `src/locales/en.js`.
- Custom **logo, title, tagline, colour and link-preview thumbnail**.

## How it looks

Screenshots are from a phone, using the sample clinic in [examples/clinic.config.json](examples/clinic.config.json).

**1. The Provider offers times.** Open `provider.html` (it asks for the PIN). The next two times are ticked to start; tap the ones you want to offer, choose how long the link stays valid, and send it by WhatsApp or email. The client sees only the times you left ticked.

<table>
  <tr>
    <td align="center"><img src="docs/images/1-provider-pick-times.jpg" width="240" alt="Provider: pick the times to offer"><br><sub>Pick the times to offer</sub></td>
    <td align="center"><img src="docs/images/2-provider-send.jpg" width="240" alt="Provider: set expiry and send by WhatsApp or email"><br><sub>Set the expiry and send</sub></td>
  </tr>
</table>

**2. The client asks, or chooses from the times offered.** The home page lets a visitor ask for a time (and gives you a button to the provider tool). A link you send shows only the offered times. The client picks one, enters a name and phone, and sends the request on WhatsApp or email. Then the app asks whether it went through, with *Edit & resend* if it did not.

<table>
  <tr>
    <td align="center"><img src="docs/images/0-home.jpg" width="200" alt="Home page: ask for an available time, or provider"><br><sub>Home page</sub></td>
    <td align="center"><img src="docs/images/3-client-choose-time.jpg" width="200" alt="Client: only the offered times"><br><sub>Only offered times</sub></td>
    <td align="center"><img src="docs/images/4-client-details.jpg" width="200" alt="Client: name, phone and send buttons"><br><sub>Name, phone, send</sub></td>
    <td align="center"><img src="docs/images/5-client-did-it-send.jpg" width="200" alt="Client: did your message go through?"><br><sub>Did it send?</sub></td>
  </tr>
</table>

## Quick start

Step-by-step instructions for the person running the page (no coding needed) are in [docs/user-guide.md](docs/user-guide.md). Other ways to deploy, including a Cloudflare option where the Provider edits settings and marks booked times right in the web page, are in [docs/deploy.md](docs/deploy.md).

1. Click **Use this template** to copy this repo to your GitHub account.
2. In your copy: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Open your new site. It shows the sample clinic with a *"this is a template"* banner and a **Start setup** button. Setup asks for the PIN: the default is **1234**. Fill in your name, contact, logo (choose an image, no files to upload), colour, hours and time zone, tap **Preview my page** to see it, then save the generated `config.json` into the repo (a button opens it for editing on GitHub). Wait a minute for the site to redeploy. Later, open the provider page (PIN `1234` until you change it) and tap **Setup** to change things.

A filled-in example is in [examples/clinic.config.json](examples/clinic.config.json).

Then:

- Bookmark `https://<you>.github.io/<repo>/provider.html`. The next two times are ticked to start: tap the times you want to offer, choose how long the link stays valid, and tap **WhatsApp**, **Email** or **Share**.
- Put `https://<you>.github.io/<repo>/` on your profile or business card. Visitors can ask you for a time; you reply with a link.

The logo you choose on the setup page is resized in your browser and stored inside `config.json`; the build turns it into a real image file for the browser tab icon and the WhatsApp link preview. (If you point `brand.logo` at an SVG file instead, WhatsApp ignores it for previews; use a PNG or JPG.)

## How slots work

`config.json` holds a weekly template (working hours, with a gap between two ranges acting as a break; a range may carry its own slot length, e.g. `["09:10", "13:00", 10]`), the default slot length, days ahead, and minimum notice. All times are in the Provider's time zone. The app does not know which slots are already taken: you choose the times when you send an Offer, and confirm each request by replying.

## Development

```bash
npm test            # unit tests (Node 20+)
npm run serve       # http://localhost:8000 (ES modules need http, not file://)
npm run dev         # same, plus the optional Cloudflare API on http://localhost:8001 (ADMIN_PASSWORD=test)
npm run build       # copies the site to dist/ and injects link-preview tags
```

No dependencies and no build step are needed to run the site. The code is plain ES modules: `src/slots.js`, `src/offer.js`, `src/links.js` and `src/messages.js` are pure and tested; `app.js`, `provider.js` and `setup.js` are the pages.

## Roadmap

A one-tap "Confirm / Sorry, taken" reply helper for the Provider, an optional shared backend that marks slots as taken, and per-client time zones.

## Limits worth knowing

- Link expiry is checked in the client's browser, so it stops honest clients from using stale links but is not a security boundary.
- The provider page and Setup are locked with a PIN, which is a simple lock and not strong security (see [docs/deploy.md](docs/deploy.md) for real protection). These pages only build messages and a config file; they cannot change your site.
- Cloudflare admin mode and the adoption report are described in the docs but were only tested locally in 1.0.

## Anonymous usage counts

On by default, event names only, with a visible notice and an opt-out (`"telemetry": false`). It never sends names, phone numbers, notes or chosen times, so a child's name stays inside the WhatsApp message. See [docs/telemetry.md](docs/telemetry.md).

## Versions

Current version: **1.0.1**. See [CHANGELOG.md](CHANGELOG.md) and the [Releases](https://github.com/ali-hamad/appointment-slots/releases) page. A copy made with *Use this template* is independent of this repository, so check the changelog for changes that need an update to your `config.json` (these bump the major version).

## Contributing

Only the owner can push to this repository; everyone else contributes by pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

MIT licence. See [GLOSSARY.md](GLOSSARY.md) for the project's vocabulary.
