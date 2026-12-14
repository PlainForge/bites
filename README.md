# Bites

A calorie tracker. Set a daily limit, log what you eat, and watch the doughnut get eaten as your calories run down.

React, Vite and TypeScript, with Firebase (`plainbites`) for phone sign-in, storage and hosting. It installs to the iOS home screen: open it in Safari, then Share > Add to Home Screen.

## Run it

```sh
npm install
cp .env.example .env.local   # then fill it in, see below
npm run dev
```

To work without touching the real project, run the emulators (needs Java 21) in one terminal and the app in another. The sign-in code is printed in the emulator's terminal.

```sh
npm run emulators
npm run dev:emulators
```

## Set up once

1. **Phone sign-in.** In the [Firebase console](https://console.firebase.google.com/project/plainbites/authentication/providers), enable the Phone provider. Under Authentication > Settings > SMS region policy, allow the countries you want: new projects allow none. Real text messages need the Blaze plan. Firebase never texts real numbers from `localhost`, so for `npm run dev` add a fictional number and code under "Phone numbers for testing", such as +1 650-555-3434, and sign in with that.
2. **USDA key.** Get a [free key](https://fdc.nal.usda.gov/api-key-signup) and set `VITE_USDA_API_KEY`. The shared demo key allows about 10 searches a day.
3. **Web lookup.** In the console, open AI Logic and choose the Gemini Developer API. Create a [reCAPTCHA Enterprise key](https://console.cloud.google.com/security/recaptcha?project=plainbites) for the web domains, without `localhost`. Register the app with it under App Check and set `VITE_APPCHECK_SITE_KEY`. On localhost, the browser console prints a debug token. Add it under App Check > Manage debug tokens. Each browser has its own token. This is needed with the emulators too, because web lookups always use the real project.
   Billing changes how this works:
   - **Spark plan:** Gemini is free within its limits, but can't use Google Search. It answers from memory and the app labels the results "AI estimates".
   - **Blaze plan:** Gemini can search the web, but [most projects must buy Gemini credits first](https://ai.google.dev/gemini-api/docs/billing#prepay) in [AI Studio](https://aistudio.google.com/billing). These are separate from Firebase billing. At a zero balance every lookup fails, including the ones without search.
4. **Deploy.** Pushing to `main` publishes the app and `firestore.rules`, once the steps below are done. `npm run deploy` does the same from your computer, using the keys in `.env.local`.

## Automatic deploys

[deploy.yml](.github/workflows/deploy.yml) runs the tests and then `npm run deploy` on every push to `main`. If a test fails, nothing is published. It needs a service account and three secrets.

1. In Google Cloud, [create a service account](https://console.cloud.google.com/iam-admin/serviceaccounts/create?project=plainbites) named `github-deploy` with these roles:
   - Firebase Hosting Admin
   - Firebase Rules Admin
   - Cloud Datastore Index Admin (`roles/datastore.indexAdmin`)
   - Service Usage Consumer
2. Open the account, go to **Keys > Add key > Create new key**, and choose JSON. A file downloads.
3. On GitHub, under [Settings > Secrets and variables > Actions](https://github.com/PlainForge/bites/settings/secrets/actions), add:

   | Secret | Value |
   | --- | --- |
   | `FIREBASE_SERVICE_ACCOUNT` | Everything in the JSON file |
   | `VITE_USDA_API_KEY` | Same as in `.env.local` |
   | `VITE_APPCHECK_SITE_KEY` | Same as in `.env.local` |

4. Delete the JSON file. It can change the live project, so never commit it.

The two `VITE_` values can be read from the published site, so they aren't really secret. They're stored this way to keep them out of a public repo. The service account key is a real secret.

## Where food data comes from

| Source | Covers |
| --- | --- |
| [USDA FoodData Central](https://fdc.nal.usda.gov/) | Everyday foods, with household portions |
| [Open Food Facts](https://world.openfoodfacts.org/) | Packaged foods and some chain restaurants |
| Gemini with Google Search | Local restaurant dishes. Runs by itself when the databases have no full match. These are estimates. |

Searches run when typing pauses, or straight away on Enter. Open Food Facts blocks anyone making more than 10 searches a minute, so the app stops at 9 and shows USDA results alone until the minute is up. The web lookup waits for a longer pause, because each one uses Gemini quota. It sends two requests at once: one answered from memory, which fills the wait with quick estimates, and one with Google Search, which replaces them when it finishes.

## Data

`users/{uid}` holds `calorieLimit`. `users/{uid}/entries/{id}` holds one logged food with its local calendar `day`. People can only read and write their own, and `firestore.rules` checks the shape of every write.

## Test

```sh
npm test             # search, parsing and dates
npm run test:rules   # security rules, in the emulator
```

If Vitest on Windows says it "failed to find the runner", your terminal opened the folder with a lowercase `c:`. Run `cd C:\path\to\bites` and try again.
