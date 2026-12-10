# Company Page – Search and Dropdown Automation Testing

## 1. Objective

Use Playwright MCP to explore the Company page in the Staging environment, validate search and dropdown filtering functionality, verify GET API responses, and generate a reusable Playwright TypeScript automation script.

## 2. General Instructions

- Read and strictly follow all QA automation rules defined in `AGENTS.md`.
- Use Playwright MCP to inspect the actual application behavior.
- Review the existing automation script or Codegen procedure, if available.
- Identify the search field, dropdown options, company table, pagination, and relevant API endpoints.
- Preserve the existing testing procedure while improving the script and assertions.

## 3. Search Functionality Validation

### Positive Testing

- Search using an existing company name.
- Search using a complete company name.
- Search using partial keywords.
- Search using uppercase and lowercase characters according to the expected search behavior.
- Verify that the displayed results match the search criteria.
- Verify that unrelated company records are not displayed.

### Negative Testing

- Search using a nonexistent company name.
- Search using special characters.
- Search using numeric values.
- Search using leading and trailing spaces.
- Verify the appropriate empty-state message when no matching records are found.
- Verify that invalid search values do not cause application errors.

### Empty Search Validation

- Submit an empty search value.
- Clear an existing search value.
- Verify that the company list returns to its expected default state.
- Verify that previously applied search criteria are removed.

## 4. Dropdown Filtering Validation

- Inspect and identify all available dropdown options.
- Verify the default selected option.
- Validate the functionality of every available dropdown option.
- Verify that displayed company records match the selected filter.
- Verify that unrelated records are excluded.
- Validate the All or default option, if available.
- Verify the behavior when switching between dropdown options.
- Validate the appropriate empty-state message when a selected filter has no matching records.

## 5. Combined Search and Dropdown Validation

- Apply a dropdown filter and enter a valid search value.
- Apply a dropdown filter and enter an invalid search value.
- Change the dropdown selection while a search value is active.
- Clear the search while retaining the selected dropdown filter.
- Reset both search and dropdown filters.
- Verify that the displayed results satisfy all active filtering criteria.
- Verify that pagination behaves correctly when search or filter criteria change, if applicable.

## 6. GET API Request and Response Validation

Use Playwright network monitoring to intercept and inspect relevant GET API requests.

### Request Validation

- Verify the correct API endpoint.
- Verify that the HTTP method is GET.
- Verify search and filter query parameters.
- Verify pagination parameters, if applicable.
- Verify that request parameters match the selected UI values.
- Verify that clearing filters removes or resets the corresponding query parameters as expected.

### Response Validation

- Verify the expected HTTP status code.
- Verify the response body and data structure.
- Verify required company record fields and their data types.
- Verify that returned records match the requested search and filter criteria when server-side filtering is used.
- Verify the response behavior when no matching records are found.
- Validate pagination metadata, if available.
- Verify that the company records displayed in the UI match the corresponding API response data.
- Verify that the UI handles empty responses and API errors appropriately.

Determine whether filtering is performed on the client side or server side. Do not require a new GET request for every interaction if filtering is intentionally handled on the client side.

## 7. UI and Functionality Validation

- Verify that the search field and dropdowns are visible and functional.
- Verify loading indicators, if applicable.
- Verify that outdated search results are not displayed after a new search.
- Verify that rapid changes to search values do not produce incorrect results.
- Verify that the company table updates correctly without displaying duplicate or unrelated records.
- Verify that no unexpected application or console errors occur during testing.

## 8. Automation Script Requirements

Generate a reusable Playwright TypeScript automation script that:

- Uses `test`, `test.describe`, and `expect` from `@playwright/test`.
- Uses reliable and maintainable locators.
- Uses parameterized test cases for search values and dropdown options.
- Uses `page.waitForResponse()` when API requests are expected.
- Registers network listeners before triggering API requests.
- Uses appropriate UI and API assertions.
- Uses environment variables for credentials and the Staging URL.
- Uses descriptive test names and assertion messages.
- Includes simple comments explaining important testing procedures.
- Ensures independent and repeatable test execution.
- Captures screenshots and traces when tests fail.
- Avoids hardcoded waiting times, unnecessary forced clicks, and fragile selectors.

## 9. Test Execution and Reporting

Execute the generated automation script and provide a summary containing:

- Total test cases
- Passed, failed, skipped, and flaky tests
- Passing rate
- Total execution duration
- Search validation results
- Dropdown filtering results
- Combined search and filter results
- GET API validation results
- UI and API data consistency results
- Identified defects and screenshot evidence
- Recommended actions
- Overall QA conclusion

## 10. Important Rules

- Test only within the Staging environment.
- Do not modify application source code or existing business logic.
- Do not create, update, or delete company records during search and filtering tests.
- Do not hardcode company records or assume that specific test data will always exist.
- Validate test-data availability before executing dependent scenarios.
- Do not assume API endpoints, status codes, response structures, or expected behavior.
- Use documented requirements as the basis for assertions.
- Do not modify assertions simply to make failed tests pass.
- Distinguish application defects from automation errors, environment issues, and test-data problems.
- Do not report unexecuted validations as passed.
- Ask for clarification if requirements or expected behaviors are unclear.
