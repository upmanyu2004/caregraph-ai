# Share CareGraph AI

Send visitors the [interactive demo](https://upmanyu2004.github.io/caregraph-ai/). It opens without an account on desktop and mobile. The **Copy link** button shares the current section. A new visitor starts with a fresh sample.

## A short presentation

1. Open [Patient visit](https://upmanyu2004.github.io/caregraph-ai/#visit). Check in Mira Sen and follow the worklist from reception to the doctor and lab. Point out that the lab result stays pending until verification. Complete dispensing, signature and a sandbox payment. Each handoff appears in the timeline.
2. Select [Copilot](https://upmanyu2004.github.io/caregraph-ai/#copilot). Choose a sentence, compare it with the source and confirm the match. Check all three sources and add the text to an unsigned draft.
3. Open [Hospitals](https://upmanyu2004.github.io/caregraph-ai/#network). Switch between Central Hospital and Heart Institute to compare occupancy. Return to **All hospitals** and show the network totals.
4. Return to [Overview](https://upmanyu2004.github.io/caregraph-ai/) for screenshots of the full application. See the [complete walkthrough](walkthrough.md) to try those workflows locally.

## How the tour works

The public site runs React in the browser with fictional examples, static screenshots and a prepared copilot summary. It makes no calls to the hospital API or private model. Refreshing clears the in-memory visit. Browser navigation preserves visit progress within the same page. The public site cannot sign real records, transfer money or access a local installation.

## Build and verify

From a clean checkout of the source branch, install Node 24.14+ within the 24 line or Node 26. Run the following commands in the repository root.

```sh
npm ci
npx playwright install chromium
npm run showcase:build
npm run showcase:test
```

For development, run `npm run showcase` and open the loopback URL printed by Vite. The tour needs no database, Docker services, credentials or model. The automated tests use Chromium at 1440, 390 and 320 pixels wide. They complete the visit, reset it, confirm the review gate, check the hospital totals, copy a link and open all three screenshots. They also check for unexpected requests, browser errors and horizontal overflow.

To refresh the share image after changing the home page, run `npm run showcase:test -- --preview-image`, review [the generated preview](../showcase/public/preview.png) and rebuild. GitHub Pages serves the root of the separate `gh-pages` branch. Publish only the reviewed contents of `showcase/dist` including `.nojekyll` and `licenses.txt`. Keep app files, local settings, database volumes and service data out of that branch. After a deployment, run `npm run showcase:test -- --public` to exercise the public URL without a signed-in session.
