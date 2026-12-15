# Project 175

This is a private training, food and weight tracker. It is built for a phone first and also works on a desktop. Everything stays on the device. It has no accounts, no analytics, no paid APIs and no AI calls.

## Quick start

You need Node 20 or newer.

```bash
npm install            # react, react-dom, esbuild, typescript, tsx, playwright
npm run build          # outputs dist/
npm run preview        # http://127.0.0.1:5175
```

Development with rebuild-on-save: `npm run dev`.

## Testing

| Command | What it checks |
|---|---|
| `npm run typecheck` | TypeScript in strict mode |
| `npm test` | 17 calculation tests: seed, nutrition totals, progression, late-night dates, weekly review rules, carb recalculation, effective-dated goals and program versions, shopping list merging, backup validation, summaries |
| `npm run e2e` | 57 Playwright checks at 390 px (iPhone 13): every definition-of-done scenario from the brief, plus offline mode, layout, tap sizes, 125 % text and desktop. Screenshots go to `e2e-shots/`. First run `npx playwright install chromium`. |
| `npm run check` | All of the above |

## Use it on your iPhone

Data lives in the browser you open the app in. Pick one home for your phone data and stick with it.

1. **Host it over HTTPS.** Offline mode and Home Screen install need HTTPS. `dist/` is a plain static folder, so it can go anywhere: Cloudflare Pages, Netlify, Railway, or behind Tailscale Serve. Keep it private, for example with Cloudflare Access or a Tailscale-only URL. Pages ship with `noindex`. Your health data is never uploaded, but the app code contains your starting profile values. For anything public, use `npm run build:demo`, which swaps in placeholder values.
   - Quick LAN test without HTTPS: run `node scripts/serve.mjs 5175 0.0.0.0` and open `http://<your-computer-ip>:5175` on the phone. Logging works, but offline caching won't.
2. Open the URL in **Safari**. Tap **Share**, then **Add to Home Screen**. Always launch it from that icon. On iOS the Home Screen app has its own storage, separate from Safari tabs.
3. Log in from the icon. The app works offline after the first load.

## Everyday changes (no code)

- **Goals:** Plan → Goals. Edit, pick an effective date, then Save. Older days keep the targets they had. The weekly review can also propose a change: Progress → Weekly review → Accept / Edit / Dismiss, with a preview first.
- **Workouts:** Plan → Workouts, or Train → Program. Edit a day, choose "Effective from", then Save. Sessions you've already started never change. To change today only, use Swap → Today only during the session.
- **Meals:** Eat → Recipes. Saving creates a new version, and past entries keep their nutrition. Editing a logged entry asks whether the change is for that entry only or should also update the recipe.
- **Supplements, profile, schedule, rest timers, review thresholds, theme and reminders:** all in Plan.

## Backups and restore

- **Plan → Backups & data → Download backup (JSON).** You can include photos if you want them in the backup. Also there: CSV exports for check-ins, meals, sets and measurements. A reminder card appears on Today each week.
- **Restore:** Plan → Backups & data → Choose backup file. The file is validated first: app id, schema version, record ids, duplicate ids and dates. You see the counts before anything changes. Before replacing your data, the app downloads a rollback copy and keeps one internally ("Undo last restore"). Malformed files are rejected and nothing changes.
- Clearing Safari website data, or deleting the Home Screen app, erases the local database. Phone and desktop **do not sync** in v1.

## Tech notes

- React 19 + TypeScript, bundled with **esbuild**. Storage is **IndexedDB** through a small wrapper (`src/lib/db.ts`). The brief suggested Vite and Dexie. They couldn't be installed in the offline build environment, so esbuild and native IndexedDB were used instead. Behaviour is the same, and moving to Vite is easy: `src/main.tsx` is the entry point.
- `src/react-shim.d.ts` holds minimal React types, because `@types/react` was also unavailable. When online, run `npm i -D @types/react @types/react-dom` and delete the shim to get full JSX prop checking.
- **Data model** (`src/lib/types.ts`): separate stores for profile, effective-dated goals, program versions, schedule overrides, sessions (exercise snapshots), sets, symptoms, recipes and recipe versions, foods, meal entries (nutrition snapshots), check-ins (keyed by local date), supplements, measurements, photos, shopping, review decisions and meta.
  - Record ids are stable. Records carry timestamps. Local `YYYY-MM-DD` dates are stored with them.
  - Seed data is written once, using fixed ids and a `seeded` flag. A schema version and a migration hook live in `backup.ts` and `db.ts`.
- **Logic** in `src/lib/calc.ts` is pure and unit-tested. The weekly review thresholds (4 weigh-ins and 5 complete food logs per week) are editable in Plan.
- **Service worker** (`public/sw.js`): fetches the page from the network first and falls back to the cache. Assets come from the cache first. Each build gets a content hash, so a new build replaces the old cache.

## Known limits in v1

- Reminders appear as cards inside the app. There are no push notifications, because those need a server.
- Rest-timer alerts vibrate on Android. iOS web apps can't vibrate, so the bar turns amber and shows "Rest done".
- Automated tests ran in Chromium with an iPhone 13 profile. WebKit and a physical iPhone were not available, so these are still untested: Safari install, safe areas, the camera photo picker and storage persistence.
- Opt-in cross-device sync is not built. That's the planned next step.
