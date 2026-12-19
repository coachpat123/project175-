# CryptoFit — UI redesign handoff

Live app: https://cryptofit.fun · Mobile-first PWA (iPhone home-screen app), dark mode, blue accent.

## Stack
- React 19 + TypeScript, bundled with esbuild (`scripts/build.mjs`). No UI framework, no Tailwind — plain CSS.
- Data is stored on the phone in IndexedDB (`src/lib/db.ts`), with optional Supabase sync (`src/lib/sync.ts`).
- Deploys automatically to Netlify from GitHub (`netlify.toml` runs `npm run build:demo`).

## Where the UI lives (change these)
| File | What it is |
|---|---|
| `src/styles.css` | All styling. Design tokens (colors, radius, spacing) are the CSS variables at the top (`:root`). Start here. |
| `src/ui/kit.tsx` | Shared components: `Btn`, `Card`, `Seg`, `Field`, `Toggle`, `Icon`, `IconBtn`, etc. |
| `src/App.tsx` | App shell: header, bottom tab bar, sheets (modals), toasts. |
| `src/ui/Today.tsx` | Today tab (weight, workout card, nutrition, saved meals, daily stats, copy/export). |
| `src/ui/Train.tsx` | Workout logging (sets, rest timer, exercise cards). |
| `src/ui/Eat.tsx`, `Nutrition.tsx`, `Recipes.tsx`, `FoodFlow.tsx` | Food logging, meal plan, recipe library, grocery/prep. |
| `src/ui/Progress.tsx`, `Year.tsx` | Progress charts, year grid. |
| `src/ui/Plan.tsx`, `Account.tsx`, `Onboarding.tsx` | Settings, account/sync, first-run setup. |
| `src/ui/Flex.tsx` | Shareable flex card (canvas image/video). |

## Please don't change (or the app breaks / data is lost)
- `src/lib/*` (data model, calculations, migrations) and `src/store.tsx` — logic only, no UI.
- Storage names: IndexedDB database `project175`, `localStorage` keys starting with `p175.`.
- Record IDs, field names and exercise ids (`ex-…`).
- **Every `data-testid` attribute** — the automated test suite (250+ checks in `scripts/e2e.mjs`) clicks through the app using them. Keep them on the equivalent element if you restructure markup.
- `public/sw.js`, `public/manifest.webmanifest`, `scripts/build.mjs` (offline/update behavior).
- Safe-area handling for the iPhone notch / Dynamic Island (`env(safe-area-inset-*)`), and tap targets of at least 44 px.

## Run it
```
npm install
npm run dev          # builds + serves on http://localhost:5199
npm run check        # typecheck + unit tests + build + full browser test run
```
The browser tests need Playwright's Chromium (`npx playwright install chromium`).

## Sending changes back
Return the full contents of each changed file (or a git patch), and a short list of what changed visually.
