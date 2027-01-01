# SG TOTO Picker

An installable web app that suggests Singapore TOTO numbers in a few styles
(Random, Frequent, Not seen recently, Balanced), using past results published
by Singapore Pools as the reference. It works offline with the last results it
loaded.

**TOTO draws are random. Past results don't change your odds.** The styles only
shape what a pick looks like. For fun only; play responsibly. This project is
not affiliated with Singapore Pools.

## Local development

Needs Node 22.

```sh
npm ci
npm run dev        # local server
npm test
npm run test:tz    # screen tests again, in timezones far from UTC
npm run lint
npm run typecheck
npm run build      # output in dist/
npm run scrape     # add new results to public/data/draws.json
```

The app is served under `/sg-toto/`. The service worker only runs in a build
(`npm run build`, then `npx vite preview`).

## How the results stay current

The *Update data* workflow runs every night (23:30 Singapore time), fetches any
new results and, if there are some, redeploys the app.

The newest results live on a branch named `data`, in one file, `draws.json`,
because the workflow cannot commit to `main`. `public/data/draws.json` on `main`
is the starting copy; each deploy uses whichever of the two is newer.

## One-time setup

The repository is public and `main` is its default branch. Scheduled runs and
GitHub Pages only work from there. CI has run on the pull request, but the
*Deploy* and *Update data* workflows can only run from `main`, so **they will not
run until the pull request is merged**.

1. **Before merging**, set Settings → Pages → Source: **GitHub Actions**.
2. Merge the pull request. The push to `main` starts the first *Deploy* run.
   If it fails because Pages was not enabled, enable it (step 1), then open
   Actions → *Deploy* → **Run workflow**.
3. Open Actions → *Update data* → **Run workflow** once (or wait for the nightly
   run). It only redeploys when there are new results.

Optionally, make the CI job `check` a required status check in the ruleset for
`main`.

The app is then at `https://chuanseng-ng.github.io/sg-toto/`.

## When the nightly update fails

Open the failed run in Actions and read the log. The app keeps serving the last
good results in the meantime.

- **The site was unreachable:** run the workflow again later.
- **Parse or validation errors:** the results page has probably changed. The
  parser (`scraper/parse.ts`) needs a fix.
- **"altered by the update":** the site changed a result already stored. Check it
  on the Singapore Pools site and correct `draws.json` on the `data` branch (if
  there is no `data` branch yet, correct `public/data/draws.json` through a pull
  request to `main`), then run the *Deploy* workflow. Editing only `main` has no
  effect while the `data` branch is as new or newer.
- **"Stale data":** no draw newer than 6 days was found. Any newer draws that
  were fetched are still saved and deployed. Check the results site; if it shows
  newer draws, the scraper needs a fix.
- **The update worked but the deploy failed:** the next night will not retry it.
  Run the *Deploy* workflow fresh (Actions → *Deploy* → **Run workflow**). Do not
  use **Re-run failed jobs**: a re-run uploads a second Pages artifact and the
  deploy step rejects duplicates.

GitHub can pause scheduled workflows in a public repository that has had no
activity for 60 days. If that happens, re-enable *Update data* from the Actions
tab.

## License

The code is released under the MIT License; see [LICENSE](LICENSE).

The draw results in `public/data/draws.json` (and on the `data` branch) are
published by Singapore Pools and are not covered by that license. This project
is not affiliated with Singapore Pools.
