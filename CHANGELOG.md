# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/) and the project uses [Semantic Versioning](https://semver.org/): a **major** version means a change to `config.json` that needs action when you update, **minor** adds features, **patch** fixes bugs.

Copies made with *Use this template* are independent of this repository: read this file to see what you might want to copy over.

## [0.3.2] - 2026-12-04

### Changed
- The student screenshots on the demo page (English and Arabic) now show the lesson title, description and the time zone note.

## [0.3.1] - 2026-12-04

### Changed
- The demo page (English and Arabic) now explains the lesson title and description, its sample student link shows them, and the teacher screenshots show the new fields.

## [0.3.0] - 2026-12-04

### Added
- Teachers can add an optional **lesson title** (up to 50 characters) and **description** (up to 200 characters, 4 lines) to an offer. They appear in the WhatsApp message and at the top of the student page. Old links keep working.

## [0.2.2] - 2026-12-04

### Added
- Offers now carry the **teacher's time zone**. Students see "Times are in the teacher's time zone" and a warning when their phone is on a different clock.
- Tests for the lesson messages and link logic (`src/lessons.js`).

### Fixed
- The teacher's own send through the **share sheet** is now counted in usage counts.
- `teacher-name-set` is counted once per phone, not on every retype.
- The pick limit shown to students is exactly the teacher's number (it was silently lowered to the number of offered times).
- A saved draft is restored only with times that are still offered.
- The expiry time on the student page is shown in the teacher's time zone.
- The stray clinic contact link no longer appears on the lessons page.

## [0.2.1] - 2026-12-04

Every weekday offered (Friday included), up to 5 picks per student, and anonymous usage counts. No change to `config.json` is needed for existing copies, but copy `lessons.daysAhead: 8` and `maxPicks: [1, 2, 3, 4, 5]` into yours to get the same behaviour.

### Changed
- **Anonymous usage counts are on**, reporting event names only to this project's own GoatCounter site `lesson-slots` (never names, phone numbers, notes or chosen times). A notice is shown on the home, teacher and setup pages, and `"telemetry": false` opts out.
- The teacher's grid now covers the **next 8 days**, so every weekday, **Friday included**, is always offered. With 7 days, late on a Friday the window ended the day before the next Friday and Friday disappeared.
- A teacher can let a student pick **up to 5** times (the pick limit now offers 1 to 5).

## [0.2.0] - 2026-12-04

First release of the lessons mode. Checked by the maintainer on a phone: WhatsApp's chooser, opened with no number, **lists WhatsApp groups**, so a teacher can send to a group and students can reply to it.

### Added
- **Lessons mode** (`"mode": "lessons"`, now the shipped `config.json`): teachers and students, over WhatsApp only.
- **Teacher page:** remembered name, lesson length (30 minutes or 1 hour), a per-offer pick limit (1, 2 or 3), a generic week (every day, 08:00 to 17:00), nothing ticked to start; no PIN, no setup, no recipient field; sends through WhatsApp's own chooser (no number), with the native Share button as a backup.
- **Student page:** pick up to the teacher's limit (a limit of 1 replaces the earlier pick), student's name only, message listing every pick and the teacher, reminder to reply in the chat where the link arrived, resume after a reload.
- **Demo and usage guide for teachers** (`demo.html`, English and Arabic with a language switch): what it does, 5 steps for teachers and 4 for students with real screenshots in both languages, and buttons to open the teacher page or a sample student view whose dates are always fresh. Linked from the home page and the repository description.
- **Offer format v2:** teacher name (base64url, cleaned), lesson length and pick limit inside the link; clinic offers stay v1.
- `timeZone: "auto"` (each device's own time zone), usage events for the lessons features (reported only if telemetry is switched on), tests that keep English and Arabic text in sync, and a guide for teachers and families (`docs/lessons-guide.md`).

### Changed
- The clinic template config moved to `examples/clinic-template.config.json`; clinic mode still works unchanged.
- The form says **Student's name** (English) and اسم الطالب (Arabic).

### Known limitations
- The chooser check was done on one phone; other phone models and WhatsApp versions are untested. The native Share button is there as a backup.
- Two students can pick the same time: there is no server to prevent it. In a group the teacher sees both replies and answers.
- A student must send the choice to the right chat; the page reminds them and the message names the teacher.
- Link expiry is checked in the browser, so it is not a security boundary.
- Usage counts are off; the events for the lessons features are in the code for when they are switched on.

## [0.1.0] - 2026-12-04

Started lesson-slots from appointment-slots 1.0.1 (full history kept; the `upstream` remote points to appointment-slots). Usage counts are off for now; when switched on they report event names only to this project's own GoatCounter site (`lesson-slots`). The lessons mode is planned in `docs/PLAN.md`; the entries below are the inherited history.

## [1.0.1] - 2026-11-28

Patch release: PIN behaviour and documentation fixes. No change to `config.json` is needed.

### Changed
- **Setup always asks for the PIN**, including the default 1234 and including on a brand-new copy of the template (it was open on a new copy).
- The provider page shows **one** notice instead of two: the template notice and the default-PIN reminder are merged, and the reminder stays until the PIN is changed in Setup.
- Documentation now states the default PIN (1234) wherever Setup or the provider page is mentioned.

## [1.0.0] - 2026-11-28

First stable release.

### Added
- **Offer links:** send open times as one link over WhatsApp or email. The link carries exactly the chosen times, expires after the last time or sooner (2 hours to 7 days, or custom), and a damaged link never shows the full schedule.
- **Ask for a time:** the home page lets a client ask for available times; the doctor replies with an offer link.
- **Booking request flow:** a client picks a time, enters a name and phone, and sends a prefilled WhatsApp or email message. A "Did it send?" step offers edit and resend, switch channel, and copy; unsent details survive a reload.
- **Flexible times:** any start minute and any slot length, per day; extra one-off times or a filled range (for example 10:10 to 15:00 every 10 minutes) when sending an offer. Compact links and readable messages for regular runs.
- **Provider tools:** the provider page starts with the next two times ticked; a PIN (default 1234) locks the provider page and Setup; Setup is reached only from the provider page.
- **Setup and branding:** first-run setup with logo upload, accent colour, time zone, weekly hours, days off, live preview, and name, title and tagline in English and Arabic. Link-preview tags are generated at build time.
- **English and Arabic** (right-to-left) throughout.
- **Optional Cloudflare admin mode:** save settings from the web page and mark booked times, with a password (`functions/api`, see `docs/deploy.md`).
- **Anonymous usage counts for the maintainer**, on by default with a visible notice and an opt-out (`"telemetry": false`), plus `scripts/adoption-report.mjs`.
- Default week Saturday to Thursday, 9:00 AM to 5:30 PM in half-hour slots. The shipped `config.json` is a sample template (Dr. Sample) flagged `"template": true`: every page shows a "this is a template, set it up" banner until Setup has been run, and Setup starts from blank personal fields.

### Known limitations
- Cloudflare admin mode was only tested against a local stand-in, not on real Cloudflare.
- The adoption report has not been run against GoatCounter's real API, and GoatCounter may count a repeated event in one session once.
- Confirmed on a real phone: WhatsApp. Not yet confirmed: email (`mailto:`), the Share button, and Arabic message text on a phone.
- Link expiry and the PIN are checked in the browser: they are soft locks, not security boundaries.
- Without Cloudflare admin mode the app cannot know which times are already taken; the doctor chooses the times when sending.
- Not yet built: a one-tap "Confirm / Sorry, taken" reply helper and per-client time zones.
