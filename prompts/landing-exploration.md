# Landing Page – Playwright MCP Exploration and Automation Testing

## 1. Objective

Use Playwright MCP to thoroughly explore, inspect, and understand the entire Staging landing page before generating any automation test scripts.

Do not immediately generate automation scripts. Complete the application exploration and test planning phases first.

## 2. General Instructions

- Read and strictly follow all QA automation rules defined in `AGENTS.md`.
- Use the existing project configuration in `playwright.config.ts`.
- Use Playwright MCP to inspect the actual application.
- Review existing automation scripts and Codegen procedures, if available.
- Do not assume the page structure, locators, functionality, or expected behavior.

## 3. Phase 1 – Landing Page Exploration

Navigate to the Staging landing page and thoroughly inspect all sections from top to bottom.

### Page Structure

Identify and document all available components, including:

- Page title and metadata
- Header and navigation menu
- Company logo and branding
- Hero section
- Headings and subheadings
- Text content and descriptions
- Images and icons
- Buttons and hyperlinks
- Cards and feature sections
- Tabs and interactive previews
- Dropdown menus
- Forms and input fields
- Animations and transitions
- Footer and footer links
- Other visible or interactive components

### Element Inspection

For every relevant element:

- Identify its accessibility role and accessible name.
- Inspect its DOM structure.
- Identify reliable Playwright locators.
- Determine its purpose and functionality.
- Identify its default state.
- Inspect its behavior during user interaction.
- Identify dependencies between components.

Use browser snapshots, screenshots, and DOM inspection to understand the page structure.

### Functional Exploration

Interact with all relevant and safe interactive elements.

- Click buttons and navigation links.
- Verify internal and external link destinations.
- Explore all available tabs and dropdown options.
- Inspect scrolling behavior and anchor navigation.
- Verify hover and focus states.
- Inspect dynamic content and loading behavior.
- Verify interactive animations and transitions.
- Identify any broken or nonfunctional components.

Document the actual behavior of each component.

### Network and API Exploration

- Inspect relevant network requests and responses.
- Identify API endpoints and HTTP methods.
- Inspect response status codes and data structures.
- Identify failed network requests.
- Check for missing images, stylesheets, fonts, and other resources.
- Inspect browser console errors.
- Determine whether displayed dynamic data originates from an API.

Do not expose sensitive information in the findings.

### Responsive Layout Exploration

Inspect the landing page using the following viewport sizes:

- 320 × 568
- 375 × 812
- 390 × 844
- 425 × 915
- 576 × 900
- 768 × 1024
- 844 × 390
- 1024 × 768
- 1280 × 800
- 1440 × 900
- 1920 × 1080

Check for:

- Overlapping elements
- Horizontal overflow
- Clipped or unreadable text
- Incorrect alignment
- Inconsistent spacing
- Broken layouts
- Hidden or inaccessible controls
- Distorted images
- Responsive navigation behavior

Capture screenshots of confirmed issues.

## 4. Phase 2 – Exploration Report

After completing the exploration, provide a detailed report containing:

- Landing page structure
- List of discovered components
- Available functionalities
- Observed component behavior
- Recommended Playwright locators
- Discovered API endpoints
- Network and console errors
- Responsive layout findings
- Potential application defects
- Screenshot evidence
- Recommended automation test scenarios
- Areas requiring clarification

Clearly distinguish observed behavior from confirmed expected behavior.

## 5. Phase 3 – Test Planning

Based on the exploration findings, prepare a test plan covering:

- Positive test scenarios
- Negative test scenarios
- Edge cases
- UI and layout validation
- Functional validation
- Navigation validation
- API validation, where applicable
- Responsive testing
- Cross-browser testing

For every proposed test case, provide:

- Test case ID
- Test description
- Preconditions
- Testing procedure
- Expected result
- Required assertions
- Priority

Identify any functionality that cannot be reliably automated.

## 6. Approval Checkpoint

Stop after completing the exploration report and test plan.

Present the findings and proposed test scenarios for my review and approval.

Do not generate, modify, or execute automation test scripts until I approve the proposed test plan.

## 7. Phase 4 – Automation Script Generation

Once the test plan is approved:

- Generate a reusable Playwright TypeScript automation script.
- Use `test`, `test.describe`, `test.step`, and `expect`.
- Use reliable locators based on actual MCP exploration.
- Use appropriate hard and soft assertions.
- Use parameterized test cases where applicable.
- Follow the existing global browser configuration.
- Include simple comments explaining important testing procedures.
- Capture screenshots and diagnostic information when tests fail.
- Avoid hardcoded waiting times, unnecessary forced clicks, and fragile selectors.

## 8. Phase 5 – Test Execution and Reporting

Execute the approved automation script using the existing project test execution command.

Provide a summary containing:

- Total test cases
- Passed, failed, skipped, and flaky tests
- Passing rate
- Execution duration
- Functional testing results
- Responsive testing results
- API validation results, if applicable
- Identified defects
- Screenshot evidence
- Recommended actions
- Overall QA conclusion

## 9. Strict Rules

- Exploration must be completed before script generation.
- Do not modify application source code.
- Do not modify existing business logic.
- Do not create unnecessary files or configurations.
- Do not assume expected behavior based solely on observed application behavior.
- Do not modify assertions simply to make failed tests pass.
- Distinguish application defects from automation, environment, and test-data issues.
- Do not report unexecuted validations as passed.
- Document any components that could not be inspected.
- Ask for clarification when requirements are unclear.
