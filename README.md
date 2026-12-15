# Six Week Reset

A home-first training plan with a gym option for every session, running Tuesday Dec 15, 2026 to Sunday Jan 24, 2027.

- Three workouts a week: Strength A (Mon), Strength B (Wed), Full body circuit (Fri), with an optional bonus walk (Tue) and cardio mix (Sat)
- Built-in timers for every timed block (walk intervals, skipping rope rounds, circuits, planks, stretches)
- How to demos: a looping animated figure and form tips for every home move, plus a video link for every exercise
- Progress saves on the device, with no account or body weight tracking
- Installable as a home screen app, and works offline after the first visit
- Optional 6 pm reminders on compulsory workout days that aren't ticked off yet (setup in `reminders/README.md`)

## Install on a phone

- iPhone: open the site in Safari, tap Share, then Add to Home Screen
- Android: open the site in Chrome, tap the menu, then Install app

## Files

- `index.html`: the full plan and tracker
- `manifest.webmanifest`, icons: app name and home screen icon
- `sw.js`: offline support and reminder notifications
- `reminders/`: the Cloudflare Worker that sends the 6 pm reminders
