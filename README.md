# GeoGuru — readable source

GeoGuru is a React 17 + Capacitor app with three daily geography games: **Globe** (Globle), **Shape** (Worldle) and **Flag** (Flagle).
This project was rebuilt from the minified production bundle into readable, editable source.

## Folders

```
build/          ← READY TO UPLOAD. Put the contents of this folder on your web host.
src/            ← the readable source code; edit this
public/         ← static files copied as-is into build/ (index.html, images, flags, sounds, favicon)
package.json    ← dependencies and scripts
```

## Using it

**Just host the site:** upload everything *inside* `build/` to your web server's root, replacing the old
`index.html`, `static/` and `asset-manifest.json`.

**Change something:**

```
npm install        (first time only; needs Node.js 18 or newer)
npm start          (live dev server at http://localhost:3000, reloads as you edit src/)
npm run build      (regenerates build/ with your changes)
```

Never edit files in `build/static/js` by hand. They're generated, and every build overwrites them.

## Where things are in `src/`

| File | What it does |
|---|---|
| `index.jsx` | Entry point: loads fonts and CSS, mounts the app |
| `App.jsx` | The whole UI: home, archive, stats, awards, settings, the game screen and every popup. It's one big component, as in the original, with sections marked by `── comments ──` |
| `game/logic.js` | Scoring (distance, direction arrow, % proximity), country name matching and search, hints, share text |
| `game/countries.js` | Country list and how each day's answer is picked |
| `game/games.js` | Game names, colours and icons |
| `components/GlobeView.jsx` | The 3D globe (react-globe.gl) |
| `storage/storage.js` | Everything saved in localStorage (stats, streaks, archive, practice), including `addManualStats` |
| `settings/prefs.js` | User preferences and defaults |
| `services/` | Native features: analytics, notifications, haptics, sound |
| `data/` | Country outlines, territories, alternate names, geo facts |
| `index.css` | Global styles and animations |

## How it was verified

- The build compiles with zero errors and zero warnings.
- `game/logic.js` was compared with the original minified module on 484 test cases, and every result matched.
- The built site was loaded in a headless browser. Home, Globe, Shape and Flag all play correctly, with no console errors and no missing files.

## Original module → new location

| Original | Now |
|---|---|
| `entry.js` (main app section at the end) | `App.jsx`, `index.jsx`, `components/*`, `services/*`, `storage/*`, `settings/*`, `config.js`, `data/geoFacts.js` |
| `entry.js` module 9029 (chunk 29) | `components/GlobeView.jsx` |
| `module-1648` | `game/logic.js` |
| `module-9254` | `game/countries.js` |
| `module-2716` | `game/games.js` |
| `module-9149` | `utils/dates.js` |
| `module-7565`, entry 7236, `module-8119` | `data/countries.json`, `data/territories.json`, `data/alternate-names.json` |
| entry 4806 / 9962 | `assets/earth-day.webp` / `assets/earth-night.webp` |
| `module-2049`, `-8345`, `-7119`, `-1761`, `-2654` (+ re-export stubs `-9950`, `-4414`, `-5340`) | `react`, `react-dom` 17.0.2 |
| entry module 700 (~105k lines) + 4133, 1942, 3488, 3959 | `react-globe.gl` + `three` r185 (+ frame-ticker, prop-types) |
| `module-172` and its ~35 helpers (`-304`, `-8283`, `-2011`, `-3729` …) | `geolib` |
| `module-2521`, `-1868` | `polylabel` (+ tinyqueue) |
| LatLng/distance code inside `module-1648` | `spherical-geometry-js` |
| `module-9344`, `-1725`, `-2979`, `-6891`, entry 9455/6480/5615/722/1801/814/6970 | `@capacitor/*`, `@capacitor-community/admob`, `@capacitor-community/in-app-review`, `@capacitor-firebase/analytics` |
| `module-7075`, `-5715`, `-2987`, `-1156`, `-7122`, `-79`, `-7752`, `-2555`, `-2897`, `-3693`, `-7736`, `-9045`, `-3738` | Babel runtime helpers (inlined, gone) |

## Notes

- **Native-only features** (haptics, notifications, the Android back button, analytics) only work in the Capacitor phone build. In a browser they quietly do nothing, which matches the original.
- **One lint rule is off.** `react-hooks/exhaustive-deps` is disabled in `package.json` because several effects deliberately run only on specific changes, as in the original. "Fixing" those warnings would change behaviour.
- **Variable names are inferred**, not the author's originals.
- **Folders I left out:** `recovered-geoguru/` (the raw wakaru output), `geoguru.bundle.readable.js` and the old `static/` build. They're superseded by `src/` and `build/`.

## Building the Android APK with GitHub Actions

1. Create a GitHub repository and push this project to it (the `build/` folder is ignored; CI rebuilds it).
2. Open the repository's **Actions** tab. A "Build Android APK" run starts on every push to `main`/`master`, or press **Run workflow**.
3. When it finishes (about 5-10 minutes), open the run and download the **geoguru-debug-apk** artifact. Unzip it and install `app-debug.apk` on your phone.

Change the app ID in `capacitor.config.json` (`com.geoguru.app`) to your own before publishing anywhere. This produces a *debug* APK, which is fine for your own devices; Play Store releases need a signed build.
