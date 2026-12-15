# The Lift Dept. WOD Timer

A free, installable (PWA) interval timer for The Lift Dept., Bexley. White background, black text, red `#D82228` accents, Inter font.
Static site (Vite + React + TypeScript + Tailwind). No backend, no accounts. Everything is saved in the browser.

## Timers

| Mode | What it does |
| --- | --- |
| For Time | Counts up, optional time cap, tap rounds for splits, DONE stops the clock |
| AMRAP | Counts down, tap + ROUND for each completed round |
| EMOM | Every N minutes/seconds for X rounds |
| Tabata | Work / rest / rounds (default 20 / 10 x 8, no rest after the last round) |
| Custom | A list of work/rest blocks, number of sets, rest between sets |

All modes: configurable get-ready countdown (default 10 s), pause / resume / reset, presets (localStorage), screen wake lock while running, installable PWA.

## Sound effects (all synthesized live with the Web Audio API, no audio files)

| Cue | When | Sound |
| --- | --- | --- |
| Countdown 3-2-1 | last 3 s of the get-ready countdown | three sine beeps (880, 880, 1175 Hz) |
| Start horn | the moment the workout starts | layered sawtooth/square horn, about 1 s |
| New round / interval | every new EMOM minute, Tabata round, custom block after a rest | bright rising 3-note chime |
| Work -> rest | start of every rest | falling 2-note tone |
| Set rest | start of the rest between sets (Custom) | falling 4-note tone |
| Last 3 seconds | 3, 2, 1 s before the end of every interval of 5 s or more | short square beep (740 Hz) |
| Halfway | AMRAP and capped For Time (2 min or longer) | double bell |
| 1 minute left | AMRAP and capped For Time (90 s or longer) | 3 pings and a long ping |
| 10 seconds left | AMRAP and capped For Time (30 s or longer) | double ping |
| Every minute | uncapped For Time | soft chime |
| Finish | end of the workout, or DONE | buzzer: two short blasts and one long |
| Round tap | + ROUND | click |

Optional spoken cues (speechSynthesis): "Get ready", 3-2-1, "Go", "Round N", block names, "Rest", "Halfway", "One minute left", "Ten seconds", "Time".
Mute and volume controls, and a Sound check button that beeps immediately and then plays every cue.

Audio robustness: the AudioContext is created and resumed synchronously inside the user gesture (Start, Resume, Sound check, any tap/key), again on every Start/unpause, and whenever it falls back to `suspended`/`interrupted`. A silent buffer and a looping silent `<audio>` element are played inside the gesture so iOS ignores the ringer switch. A red "Tap to enable sound" banner shows whenever the context is not running. Default: unmuted, volume 90%. A press of Start gives an immediate confirmation blip.

Timing is timestamp based (`Date.now()` differences), never tick counting. Cues are handed to the audio clock ahead of time with their exact delay (1.5 s ahead in the foreground, 2 minutes ahead when the tab is hidden), so they stay on time when timers are throttled.

## TV mode

Horizontal (16:9) by default, for casting a laptop to a widescreen TV: MM:SS on one line filling about 85% of the width, with a compact band above (brand, mode, WORK/REST state, round, total left) and below (rounds count, next up). Checked at 1920x1080 and 1280x720.

If a TV is mounted portrait, pick **Rotate right** or **Rotate left** (setup screen, the TV control bar, or the O key): the content is then laid out as a portrait page and turned 90 degrees to fill the window. The rotation choice is stored under `ldt.rotation.v2`; the old v1 key (which defaulted to clockwise) is ignored, so everyone starts horizontal.

Keys (work on the setup and timer screens): **Space** start / pause / resume, **R** reset, **Up / Right** add a round, **Down / Left** undo a round, **Enter** done (For Time), **O** cycle rotation, **T** TV mode, **F** fullscreen, **M** mute, **Esc** exit TV.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests: timeline, cue schedule, scheduler simulation, display
npm run build      # type-check + production build in dist/
node scripts/make-icons.mjs   # regenerate PWA icons (needs Chrome)
node scripts/e2e.mjs http://127.0.0.1:4173/        # mobile 390px checks + screenshots (vite preview)
node scripts/e2e-tv.mjs http://127.0.0.1:4173/     # TV mode 1920x1080 + 1280x720
node scripts/e2e-audio.mjs http://127.0.0.1:4173/  # AnalyserNode proof that the sound reaches the output
```

Deploy: Render static site, build `npm install && npm run build`, publish `dist`, auto-deploy from `main`.
