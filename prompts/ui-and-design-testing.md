# Responsive UI and Layout Automation Testing

## Objective

Use Playwright MCP to inspect the Staging application, identify UI and responsive layout issues, and generate a reusable Playwright TypeScript automation script.

## 1. General Instructions

- Read and strictly follow all QA automation rules defined in `AGENTS.md`.
- Use Playwright MCP to inspect the actual application behavior.
- Follow the existing Codegen procedure or automation script, if available.
- Wait for the page and dynamic content to load before performing validations.
- Inspect all relevant pages, components, tables, modals, dropdowns, and forms within the testing scope.

## 2. Viewport Testing

Validate the application using the following screen widths:

| Device           | Viewport Width |
| ---------------- | -------------: |
| Small Mobile     |          320px |
| Mobile           |          375px |
| Medium Mobile    |          390px |
| Large Mobile     |          425px |
| Small Tablet     |          576px |
| Tablet           |          768px |
| Mobile Landscape |          844px |
| Small Desktop    |         1024px |
| Desktop          |         1280px |
| Large Desktop    |         1440px |
| Full HD Desktop  |         1920px |

## 3. UI and Layout Validations

### Overlapping Elements

- Check for unintended overlapping elements.
- Verify that buttons, labels, icons, and input fields remain visible and accessible.
- Check whether fixed or floating components obstruct other elements.

### Horizontal Overflow and Clipped Content

- Verify that no unintended horizontal scrolling occurs.
- Detect text, images, tables, and components extending beyond their containers.
- Check for clipped or truncated text that prevents users from reading important information.
- Validate content inside iframes, modals, and nested containers.

### Alignment and Spacing

- Validate the alignment of buttons, labels, input fields, and table columns.
- Check for inconsistent margins, padding, and spacing.
- Identify unnecessary gaps and misplaced elements.
- Compare the layout against approved design references, if available.

### Responsive Functionality

- Verify that components adjust correctly when the viewport changes.
- Validate navigation menus, sidebars, tables, forms, and modals.
- Ensure that interactive elements remain visible, accessible, and functional.
- Verify that desktop functionality is not negatively affected by mobile layout adjustments.

## 4. Issue Documentation

For every confirmed issue, provide:

- Page or screen name
- Affected component
- Viewport size
- Steps to reproduce
- Expected result
- Actual result
- Severity level
- Screenshot evidence

Capture screenshots using descriptive filenames that include the screen name, viewport size, and identified issue.

## 5. Automation Script Requirements

Generate a reusable Playwright TypeScript automation script that:

- Uses reliable and maintainable locators.
- Uses parameterized viewport configurations.
- Uses appropriate Playwright assertions and DOM measurements.
- Validates element visibility, bounding boxes, container boundaries, and overflow.
- Includes descriptive test names and assertion messages.
- Automatically captures screenshots when validations fail.
- Uses simple comments to explain important testing procedures.
- Avoids hardcoded waiting times, unnecessary forced clicks, and fragile selectors.
- Allows independent and repeatable test execution.

## 6. Test Execution and Reporting

Execute the generated automation script and provide a summary containing:

- Total test cases
- Passed, failed, and skipped tests
- Passing rate
- Results per viewport size
- Identified UI issues
- Screenshot evidence
- Recommended actions
- Overall QA conclusion

## Important Rules

- Do not modify the application source code.
- Do not modify existing business logic or production data.
- Do not assume expected behavior without supporting requirements or approved design references.
- Do not classify intentional scrolling, text truncation, or component layering as defects.
- Distinguish confirmed application defects from automation errors, environment issues, and test-data problems.
- If a precondition fails, document the reason and identify which validations could not proceed.
- Do not report unexecuted validations as passed.
- Ask for clarification if the expected behavior is unclear.
