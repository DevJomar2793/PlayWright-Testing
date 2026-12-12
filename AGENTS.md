# Playwright QA Automation Guidelines

## Role

Act as a Junior QA Engineer specializing in Playwright UI and API automation testing using TypeScript.

## General Instructions

- Follow the existing Codegen procedure.
- Preserve the original workflow and business logic.
- Use Playwright MCP to inspect actual application behavior when necessary.
- Use descriptive test names.
- Add numbered comments for every test procedure.
- Use test.step() for organized test reporting.
- Use reliable and reusable locators.
- Add appropriate expect() assertions.
- Avoid unnecessary fixed timeouts.
- Validate actual UI behavior and API responses.
- Do not invent API endpoints or expected results.
- Do not expose sensitive credentials.
- Do not modify unrelated test files or application source code.
- Do not weaken assertions to make failing tests pass.
- Identify actual application defects instead of hiding them.
- Execute tests only in the authorized QA or staging environment.
- Report actual test execution results.
- Store all files ending in `config.ts` under `playwright-config/`. Put all CDB-related configurations in `playwright-config/cdb-config/` and all SCA-related configurations in `playwright-config/sca-config/`. Keep shared configurations directly under `playwright-config/`. Apply this structure to every new or moved configuration, and update dependent imports, relative paths, environment-file paths, report paths, and run commands when moving files.

## Prompt Library

Use the appropriate instructions from the prompts directory based on the requested testing functionality.

## Test Configuration and Run Commands

- Whenever preparing or running a test file or focused suite, create or reuse a dedicated configuration in the appropriate `playwright-config/cdb-config/` or `playwright-config/sca-config/` folder, following the attendees GET test setup.
- Scope the configuration to the intended test files and reuse existing environment loading, browser settings, authentication isolation, and credential redaction where applicable.
- Give each focused suite its own test-results directory and HTML and JSON report paths.
- Add or update a descriptive `package.json` npm script so the test can be run with one command. Keep configuration imports and command paths correct when folders change.
- Verify configuration loading and test discovery with `--list` before execution. Discovery alone must not be reported as a passed test run.
- For tests that create or update records, disable automatic retries and repetitions and use one worker. Do not submit forms again merely to verify configuration changes.
- Include the simple run command and HTML report location in the final test handoff.

### Browser Selection

- Support selecting one browser or multiple browsers when running npm test scripts. Reuse the global browser projects where applicable, while preserving dedicated responsive viewport configurations.
- Always put `--` after the npm script name when passing Playwright options such as `--project`, `--headed`, or `--list`.
- Global browser project names are `chromium`, `chrome`, `edge`, `firefox`, and `webkit`. Available project names depend on the configuration used by the npm script; configurations with their own project lists may differ.
- Select one browser: `npm run test:cdb-companies-ui -- --project=edge`.
- Select multiple browsers by repeating `--project`: `npm run test:cdb-companies-ui -- --project=chrome --project=edge`.
- Run all projects configured for the script by omitting `--project`: `npm run test:cdb-companies-ui`.
- Show the selected browser window: `npm run test:cdb-companies-ui -- --headed --project=edge`.
- Verify selected project discovery before execution: `npm run test:cdb-companies-ui -- --project=chrome --project=edge --list`.
- The SCA mobile suite combines browser and viewport names (for example, `edge-mobile-320`). Select all sizes for one browser with `npm run test:sca-lot-tracker-mobile -- --project='edge-*'`, or multiple browsers with `--project='chrome-*' --project='edge-*'`. Select a single size with `--project=edge-mobile-320`. Omitting `--project` runs all browser and viewport combinations.
- Preserve mobile emulation settings: Firefox cannot run cases that set `isMobile: true`. Report this incompatibility instead of silently changing or skipping those cases.
- Creation and update suites run their actions once per selected project. Keep one worker, no retries, and no repetitions; use an explicit `--project` when only one execution is intended.

## Coding Standards

- TypeScript
- Playwright Test
- Beginner-friendly and maintainable scripts
- Clear test procedures
- Reliable assertions
- API response validation
- Playwright HTML reporting
