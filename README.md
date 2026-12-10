# Smart Classroom (React + Node/Express)

## Run
```bash
npm run install:all      # installs server + client
# terminal 1
npm --prefix server start        # API on :4000
# terminal 2
npm --prefix client run dev      # app on :5173
```
Demo accounts (password `demo1234`): `prof@demo.com`, `prof2@demo.com`, `student1@demo.com` … `student6@demo.com`.
Data lives in `server/db.json` (auto-created). Delete it to reset. Set `JWT_SECRET` in production.

## Features
**Teacher**: publish courses / announcements / session reports / free posts (with file, pin, delete + undo) · start attendance with a 10-min code, live roster, correct statuses, export CSV · schedule exams, enter grades, publish results · manage timetable (room-clash detection).
**Student**: check in with the code · weekly timetable (+ .ics export, "now" highlight) · feed with search, filters, comments · own grades vs class average · attendance rate per subject with a warning under 75% · overview dashboard.
**Both**: dark mode, responsive (bottom nav on mobile), keyboard shortcut `/` to search.

## New in v2
- **Séance now**: the app reads the timetable, shows the current séance on the home screen, and the student taps "I'm here" once the teacher opens attendance (optional code to prevent remote check-in).
- **Teacher live class**: seat map, list of present students with arrival times, arrival chart, **statistics** tab (overall rate, per subject, last sessions, students to watch), **random student picker** and **random teams**.
- New look: graph-paper background, chunky sticker cards, chalkboard hero.
Note: the timetable demo has weekday slots only. Outside them, teachers can still start attendance for any of their subjects.

## New in v3
- **Séance start/end**: the teacher sets the real start and end time (defaults come from the timetable). Check-in opens 10 min before the start and closes at the end; late after 5 min; "+10 min" extends a séance.
- **Timetable**: today's column is fully highlighted (and the séance in progress is outlined).
- **Holidays**: teachers add holiday periods in Timetable. While one is running: "Bonnes vacances !" banner and hero, wind and rain animation (can be switched off), nothing highlighted in the timetable, no séance can be started.

## HCI (IHM) rules applied
See the chat answer for the full mapping (Nielsen's 10 heuristics, Shneiderman's 8 golden rules, Fitts, Hick, WCAG).
