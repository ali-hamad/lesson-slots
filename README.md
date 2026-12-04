# lesson-slots

A free slot picker for **teachers and students**, over WhatsApp. A teacher taps a few times from a generic week, sends them to a student or a group, and the student picks up to the number the teacher allowed and sends the choice back. No accounts, no stored availability, no phone numbers: it runs on GitHub Pages.

**Use it now:** https://ali-hamad.github.io/lesson-slots/ (teachers open the page, students open the link their teacher sends).

**Demo and usage guide for teachers:** [English](https://ali-hamad.github.io/lesson-slots/demo.html?lang=en) · [العربية](https://ali-hamad.github.io/lesson-slots/demo.html?lang=ar)

## How it works

**The teacher** (on their own phone, nothing to set up):
1. Types their name once; the phone remembers it.
2. Chooses the lesson length: **30 minutes or 1 hour**.
3. Taps the times they can teach from a generic week: every day of the week **including Friday**, **8:00 AM to 5:00 PM** (the next 8 days).
4. Chooses how many times a student may pick: **1 to 5**.
5. Taps **Send via WhatsApp** and chooses the student or the WhatsApp group in WhatsApp's own chooser. No number is typed.

**The student** (opens the link):
1. Sees the teacher's name and only the offered times.
2. Picks up to the allowed number and types the **student's name**.
3. Taps **Send via WhatsApp** and sends it back in the same chat the link came from (the teacher or the group).
4. The teacher confirms by replying in WhatsApp.

<table>
  <tr>
    <td align="center"><img src="docs/images/lessons-1-teacher-pick.jpg" width="200" alt="Teacher: name, lesson length, pick limit and the week"><br><sub>Teacher picks times</sub></td>
    <td align="center"><img src="docs/images/lessons-2-teacher-send.jpg" width="200" alt="Teacher: message and Send via WhatsApp"><br><sub>Send on WhatsApp</sub></td>
    <td align="center"><img src="docs/images/lessons-3-student-pick.jpg" width="200" alt="Student: pick up to the limit"><br><sub>Student picks</sub></td>
    <td align="center"><img src="docs/images/lessons-4-student-form.jpg" width="200" alt="Student: student's name and send"><br><sub>Student sends back</sub></td>
  </tr>
</table>

Step-by-step help for teachers and families: [docs/lessons-guide.md](docs/lessons-guide.md).

## Privacy
- **Nothing is stored on a server.** The offer lives inside the link; the teacher's name is remembered only in their own browser.
- **No phone numbers anywhere** (not in the code, the config or the links). WhatsApp already shows the sender's number to the teacher.
- Families type only the **student's name**, inside the WhatsApp message.
- Anonymous usage counts are **on**: event names only, never names or phone numbers, with a notice on the pages and an opt-out (see [docs/telemetry.md](docs/telemetry.md)).

## Make your own copy (optional)
The site above is enough for any teacher, because nothing is configured per teacher. A copy is only for your own branding, language or hours:
1. **Fork** this repository (or copy it to your account).
2. In your copy: **Settings, Pages, Source: GitHub Actions**.
3. Edit `config.json` (below) and wait a minute for the site to redeploy.

## `config.json` (lessons mode)
```json
{
  "mode": "lessons",
  "brand": { "title": { "en": "Lesson times", "ar": "مواعيد الدروس" }, "accent": "#0f766e", "logo": "assets/logo.svg" },
  "locale": { "defaultLanguage": "en", "languages": ["en", "ar"], "timeZone": "auto" },
  "lessons": { "hours": ["08:00", "17:00"], "lengths": [30, 60], "defaultLength": 60, "maxPicks": [1, 2, 3, 4, 5], "defaultMaxPicks": 2, "daysAhead": 8 }
}
```
- `timeZone: "auto"` uses each phone's own time zone (teachers and students are in the same place); or put a zone such as `Asia/Hebron`.
- `hours` is the grid every day; `lengths` and `maxPicks` are the choices the teacher sees; `daysAhead` is how many days the grid covers (8 keeps every weekday, Friday included, available at any time).
- Text is available in English and Arabic (right-to-left); names and titles accept `{ "en": "...", "ar": "..." }`.

## Limits worth knowing
- Two students can pick the **same time**. The app has no server to prevent it; in a group the clash is visible and the teacher answers. A teacher can also send a separate offer to each student.
- The student must send the choice to the **right chat**. The page reminds them to reply where they got the link, and the message names the teacher.
- Offer links in a group are seen by everyone in it: nothing private is in them, only times and the teacher's name.
- Link expiry (if set) is checked in the browser, so it is not a security boundary.

## Relationship to appointment-slots
This project started from [appointment-slots](https://github.com/ali-hamad/appointment-slots) 1.0.1 (a booking page for clinics and similar). The clinic mode still works here: `examples/clinic-template.config.json` is the clinic template, and the clinic documentation is in [docs/user-guide.md](docs/user-guide.md) and [docs/deploy.md](docs/deploy.md). The git remote `upstream` points to appointment-slots so fixes can be merged in.

## Development
```bash
npm test            # unit tests (Node 20+)
npm run serve       # http://localhost:8000 (ES modules need http, not file://)
npm run build       # copies the site to dist/ and injects link-preview tags
```
Plain ES modules and no dependencies. The lessons code lives in `src/offer.js` (offer format v2), `src/slots.js` (`lessonsSchedule`), `src/provider.js` (teacher page) and `src/app.js` (student page). The design and decisions are in [docs/PLAN.md](docs/PLAN.md).

## Versions

Current version: **0.3.0**. See [CHANGELOG.md](CHANGELOG.md) and the [Releases](https://github.com/ali-hamad/lesson-slots/releases) page.

## Contributing
Only the owner can push to this repository; everyone else contributes by pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

MIT licence. See [GLOSSARY.md](GLOSSARY.md) for the project's vocabulary.
