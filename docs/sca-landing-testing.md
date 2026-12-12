# SCA landing-page automation

The suite implements the approved landing exploration plan against
`https://www-test.scrapcatapp.com/`. It contains 29 cases per browser,
including 11 exact viewport sizes. It uses anonymous contexts, one worker,
no retries, and no repetitions. It does not submit registration, contact,
recovery, or complete login forms.

## Run

Verify discovery before execution:

```sh
npm run test:sca-landing -- --project=chromium --list
npm run test:sca-landing -- --project=chromium
```

Select multiple browsers with repeated `--project` options. Available projects
are `chromium`, `chrome`, `edge`, `firefox`, and `webkit`. Omitting the option
runs every configured browser. Add `--headed` to display the browser.
Responsive cases resize the viewport without mobile emulation.

- HTML: `playwright-report/sca-landing/index.html`
- JSON: `test-results/sca-landing-summary.json`
- Failure screenshots and attachments: `test-results/sca-landing/`

## Coverage and interpretation

- LP-01–03: metadata, visible sections, four cards, recovery, signup, and
  desktop/mobile contact navigation.
- LP-04–06: empty-field validation, password masking, and password accessible
  name. Validation tests block API writes to prevent accidental authentication.
- LP-07: the page's actual PGM response status, numeric fields, and displayed
  prices and deltas; no hardcoded market prices.
- LP-08: viewport containment and control hit testing at all approved sizes.
  Automated geometry checks do not replace human review of typography and images.
- LP-09: keyboard stops, focus styling, and Enter navigation.
- LP-10: visible image loading and captured landing resource/console errors.
- LP-11: PGM transport failure with independent controls still usable. Fallback
  values are attached as observations because their requirements are unconfirmed.
- LP-12: sales response status and displayed value observed for up to 15 seconds.
  A passing observation is **not** validation of sales-total correctness.

The password accessible name, duplicate card focus stops, and 768px overflow
remain normal acceptance assertions. They are not skipped or marked as expected
failures. Previously observed destination image 404s are outside the landing-only
resource check. Full sign-in and sales masking policy remain outside acceptance
coverage pending clarified requirements.

## Execution handoff — 2026-12-12

Chromium discovery found 29 cases. Chrome plus Edge discovery found 58 cases.
Discovery verifies configuration loading, not test success.

The initial sandbox execution could not launch Chromium due to a macOS permission
error. An approved execution outside the sandbox launched Chromium but repeatedly
timed out navigating to staging. A separate curl connection check also timed out
after 15 seconds. Execution was stopped after repeated connectivity failures.

Latest report: 0 passed, 4 failed during navigation, 1 interrupted, 24 unrun,
0 flaky; elapsed approximately 3 minutes 26 seconds. The JSON reporter groups
the interrupted and unrun cases under its skipped count of 25.
Application assertions were not reached, so there is no application pass rate
or new confirmation of the exploration defects from this run. API and responsive
checks were not executed. Rerun when staging is reachable from the local runner.

Playwright loaded the TypeScript suite successfully during discovery. A separate
TypeScript compiler check was unavailable: the compiler was not installed and
the attempted package download stalled. No dependency changes were retained.
