# Plan: lessons mode

Status: **built and released as 0.2.0** (see the changelog). Built: lessons mode switch, generic week, teacher page, offer format v2, student multi-pick, WhatsApp chooser, usage events (off), English and Arabic, tests and docs. **Verified by the maintainer on a phone:** WhatsApp's chooser (opened with no number) lists groups, so sending to and replying in a group works; other devices and WhatsApp versions are untested. This document records what was agreed and why.

## The idea
A stateless slot picker for teachers and students. Nothing about availability is stored: the **teacher** manages their own availability simply by choosing which times to send. The app only supports the **slot picking**.

## The flow
**Teacher** (own phone, no setup, no PIN):
1. Enters their name once (the browser remembers it).
2. Chooses the lesson length: **30 minutes or 1 hour**.
3. Sees a generic week grid: **every day including Friday, 8:00 AM to 5:00 PM** (the next 8 days).
4. Taps a few slots, for example Sunday 8:00, 12:00 and 3:00, and two or three on Tuesday. The existing *Add extra times* still works.
5. Sets the **pick limit for this offer** (1 to 5).
6. Taps **Send via WhatsApp** and chooses the student or the WhatsApp group in WhatsApp's own chooser (no number is typed).

**Student** (opens the link):
1. Sees the teacher's name and only the offered slots.
2. Picks **up to the limit the teacher set**, and types the **student's name** (no phone: WhatsApp already shows the sender's number).
3. Taps **Send via WhatsApp** and chooses the teacher or the group in the chooser. The message lists the picks and names the teacher.
4. The existing "Did it send?" step stays. The teacher accepts by replying in WhatsApp; there is no accept button.

## Decisions made
- Separate repository from appointment-slots, public, GitHub Pages, owned by the same account; history copied from appointment-slots v1.0.1 with an `upstream` remote for pulling fixes.
- **WhatsApp only** (no email), and **no phone numbers** in config or links: the chooser is used on both sides.
- **The teacher sets the pick limit per offer** (1 to 5).
- Lesson length (30 minutes or 1 hour) is chosen **per offer**.
- Families type the **student's name only**.
- No PIN: nothing in the config is secret. No central teacher list or availability.
- **Telemetry is off for now.** When switched on it reports **event names only** to this project's **own** GoatCounter site (`lesson-slots`), so the maintainer can see how much the app and its features are used. It never sends names (including the student's), phone numbers, notes or the chosen times; the pages show a notice and a site can opt out. See `docs/telemetry.md`.
- Out of scope for now: preventing two students from picking the same slot (needs a backend; in a group the teacher resolves it by replying), a Cloudflare admin mode for lessons.

## What already exists (inherited from appointment-slots 1.0.1)
Provider page with a slot grid and *Add extra times*, offer links with expiry, the client page, "Did it send?" with edit and resend, English and Arabic with right-to-left, flexible slot lengths, compact links.

## Build backlog
1. **Config switches** for the lessons mode: WhatsApp only, recipient chosen in WhatsApp, no PIN, no phone field, generic week (all days, 8:00 to 17:00), lesson lengths 30 and 60, pick limits 1 to 5.
2. **Teacher page:** name field remembered in the browser; length toggle that regenerates the grid; pick-limit selector; no PIN, no setup step.
3. **Offer format v2:** teacher name, lesson length and pick limit inside the link (still decodes v1 links).
4. **Student page:** multi-select up to the limit with a counter, student's name only, send through the chooser, a hint to reply in the chat the link came from, message listing all picks and the teacher.
5. **(Built)** **Usage events for the new features** (event names only, same mechanism as today): `lesson-length-30` / `lesson-length-60` and `pick-limit-1` / `-2` / `-3` when a teacher sends an offer, `teacher-name-set` the first time a name is saved, and, when a student sends their choice, `picks-1` / `picks-2` / `picks-3` (how many slots they picked) alongside the existing `booking-whatsapp` and `booking-confirmed`. Already reported: visits, offer opened / expired / invalid, provider opened, offers sent, extra times added.
6. **Tests, English and Arabic strings, docs** for teachers and families, a ready-made `examples/lessons.config.json`.
7. Later, only if needed: slot reservation with a backend.

## Risks and things to verify first
- **Verified:** WhatsApp's chooser (opened with no number) lists groups on the maintainer's phone. The whole design relies on it, so other devices and WhatsApp versions are still worth a check; the native Share button is the backup.
- A student can send the picks to the **wrong chat**. Mitigation: the page says to reply in the chat where the link arrived, and the message names the teacher.
- Two students can pick the **same slot**. In a group the clash is visible and the teacher answers; otherwise it is resolved by hand.
- Offer links in a group are seen by everyone in it: do not put anything private in them.
