# Data Accuracy and Card Validation – Playwright MCP

## 1. Role and Objective

Act as a Junior QA Engineer specializing in Playwright UI automation, API testing, and database validation using TypeScript.

Use Playwright MCP to inspect the actual application and validate the accuracy of the information displayed in dashboard cards, summary cards, counters, and calculated values.

The objective is to ensure that the displayed information accurately reflects the actual records stored in the database and returned by the backend API.

## 2. Analyze the Existing Script

Before modifying the script:

- Review the specified Playwright test file.
- Understand the original Codegen procedure.
- Identify the page containing the cards to be validated.
- Identify all relevant cards, labels, counters, totals, and displayed values.
- Identify the business logic associated with each card.
- Identify applicable filters, date ranges, and record statuses.
- Preserve the original navigation, workflow, and business logic.
- Identify missing assertions and unstable locators.

Do not blindly rewrite the existing script.

## 3. Playwright MCP Inspection

Use Playwright MCP to inspect the actual application.

- Navigate to the target page using the original Codegen procedure.
- Inspect the dashboard or summary cards.
- Identify the actual card titles and displayed values.
- Verify the card locators.
- Identify loading indicators and empty states.
- Inspect browser network requests.
- Identify the GET API requests responsible for retrieving card information.
- Inspect API endpoints, query parameters, response statuses, and response bodies when available.
- Identify how the application calculates and displays each card value.
- Determine whether the values are calculated by the frontend or backend.

Do not invent card titles, API endpoints, response properties, or calculation formulas.

## 4. Database Data Validation

Identify the actual database records associated with each card.

When authorized database access is available:

- Identify the relevant database tables and columns.
- Review the relationships between tables.
- Identify the conditions used to include or exclude records.
- Execute read-only SELECT queries.
- Calculate the expected values independently from the database records.
- Compare the database results against the API response and displayed card values.

Validate applicable database calculations such as:

- Total record count using COUNT.
- Total quantity using SUM.
- Average values using AVG.
- Minimum and maximum values.
- Unique record counts using COUNT DISTINCT.
- Active and inactive record counts.
- Completed and pending record counts.
- Date-based record counts.
- Status-based record counts.
- Percentage calculations.
- Financial totals.

Consider the following when calculating expected values:

- Duplicate records.
- Soft-deleted records.
- Archived records.
- Null or missing values.
- Record statuses.
- User roles and permissions.
- Company or account restrictions.
- Date ranges and time zones.
- Pagination.
- Database relationships and joins.

Only execute authorized read-only database queries.

Do not execute INSERT, UPDATE, DELETE, DROP, TRUNCATE, or other database modification commands.

If direct database access is unavailable, use the available detailed API records to independently calculate the expected values.

Clearly report that API-based validation is not equivalent to direct database validation.

## 5. GET API Response Validation

Identify and monitor the actual GET API requests responsible for retrieving card information.

- Use `page.waitForResponse()` to capture the relevant GET API response.
- Register the response listener before performing the action that triggers the request.
- Validate the HTTP request method.
- Validate the actual API endpoint.
- Validate applicable query parameters.
- Validate the expected HTTP status code.
- Validate the response structure.
- Validate required response properties.
- Validate response field data types.
- Validate returned record counts and calculated values.
- Validate the applied filters and date ranges.

Do not filter the response listener by successful status code because unsuccessful responses must also be captured and validated.

Only parse the response as JSON when JSON is expected.

Do not introduce POST, PUT, PATCH, or DELETE API validation unless explicitly requested.

## 6. Independent Data Calculation

Calculate the expected card values independently using the actual underlying records.

Do not rely solely on the summary values returned by the same API that populates the cards.

Validate applicable calculations such as:

- Total records = Number of eligible records.
- Active records = Number of records matching the active status.
- Inactive records = Number of records matching the inactive status.
- Total quantity = Sum of eligible record quantities.
- Total amount = Sum of eligible record amounts.
- Average amount = Total eligible amount divided by eligible record count.
- Percentage = Relevant record count divided by the correct total count, multiplied by 100.

These are example calculations only.

Use the actual business rules and formulas defined by the application requirements.

When retrieving detailed API records, ensure all relevant pages are included before calculating totals.

Do not calculate the total record count using only the currently displayed table rows.

Handle zero denominators, rounding, decimal precision, currency formatting, and null values according to the application requirements.

## 7. Three-Level Data Accuracy Validation

Perform the following comparisons whenever the required data sources are available.

### Level 1: Database vs API Response

- Compare the independently calculated database values against the API response.
- Verify that the backend returns accurate counts and calculated values.
- Identify missing, duplicated, or incorrectly included records.

### Level 2: API Response vs UI Cards

- Compare the API response values against the displayed card values.
- Verify that the frontend displays the correct information.
- Verify that numeric and currency formatting is correct.
- Verify that no outdated values are displayed.

### Level 3: Database vs UI Cards

- Compare the independently calculated database values directly against the displayed card values.
- Verify that the displayed totals accurately represent the underlying database records.
- Identify discrepancies between the database, API, and frontend.

Ensure that all comparisons use the same filters, permissions, date ranges, time zones, and data scope.

Account for data changes, caching, and refresh delays during validation.

## 8. Card and Counter Validation

For every applicable card:

- Verify that the card is visible.
- Verify that the card title is correct.
- Verify that the displayed value is not unexpectedly empty.
- Verify that the displayed value uses the correct data format.
- Verify that the displayed count matches the independently calculated count.
- Verify that calculated totals match the expected values.
- Verify that zero records display the expected zero value or empty state.
- Verify that negative values are displayed only when allowed.
- Verify that the displayed values update correctly after applying filters.
- Verify that outdated values are not retained after refreshing the data.

Normalize displayed numeric values before comparison when necessary.

For example, handle commas, currency symbols, percentage symbols, and decimal places without changing the underlying numeric value.

## 9. Filter and Date Range Validation

When the application supports filters:

- Identify the available filter options.
- Apply filters based on the original Codegen procedure.
- Identify the actual API query parameters.
- Verify that the database calculation uses the same filter conditions.
- Verify that the API response reflects the selected filters.
- Verify that the card values update correctly.
- Verify that unrelated records are excluded.
- Verify that resetting the filters restores the expected values.

Validate applicable filters such as:

- Date range.
- Today.
- Last 7 days.
- Last 30 days.
- Monthly records.
- Yearly records.
- Company.
- Category.
- Record status.
- User account.
- Location.

Verify date boundaries and application time zones to prevent incorrect record inclusion or exclusion.

## 10. Positive and Negative Testing

### Positive Scenarios

- Validate cards containing existing records.
- Validate total record counts.
- Validate status-based counts.
- Validate calculated totals.
- Validate percentage calculations.
- Validate filtered card values.
- Validate date-based card values.
- Validate card values after refreshing the page.

### Negative and Edge Case Scenarios

- No available records.
- Empty API responses.
- Null or missing values.
- Duplicate database records.
- Incorrect record counts.
- Incorrect calculated totals.
- Incorrect percentage calculations.
- Incorrect date range calculations.
- Outdated card values.
- API errors.
- Large record counts.
- Decimal and rounding discrepancies.

Preserve the original Codegen scenario.

Recommend additional test scenarios separately unless explicitly requested to implement them.

Do not modify database records to create negative scenarios without authorization.

## 11. Playwright Script Improvement

Improve the existing script using Playwright and TypeScript best practices.

- Use descriptive test names.
- Use `test.describe()` to organize related tests.
- Use `test.step()` to organize test procedures.
- Add numbered comments identifying each test procedure.
- Use reliable and reusable locators.
- Use meaningful variable names.
- Store UI, API, and database values separately.
- Use appropriate `expect()` assertions.
- Provide clear assertion failure messages.
- Use exact comparisons for record counts.
- Use appropriate decimal precision for calculated values.
- Avoid unnecessary fixed timeouts.
- Handle asynchronous loading correctly.
- Use Playwright web-first assertions.
- Keep the script simple, readable, and maintainable.
- Follow the existing project structure and coding standards.

Do not weaken assertions to make incorrect data pass validation.

## 12. Data Comparison Logging

Provide readable and sanitized console logs for every validated card.

Use the following logging format:

```text
========== DATA ACCURACY VALIDATION ==========

Card Name: [Actual card name]
Applied Filter: [Actual filter]
Date Range: [Actual date range]

Database Value: [Actual database result]
API Value: [Actual API result]
UI Value: [Actual displayed value]

Database vs API: [PASS/FAIL/N/A]
API vs UI: [PASS/FAIL/N/A]
Database vs UI: [PASS/FAIL/N/A]

Difference: [Actual discrepancy]
Validation Result: [Actual result]

==============================================
```

Do not expose database credentials, authentication tokens, connection strings, or sensitive personal information.

Attach sanitized comparison results to the Playwright HTML report using `test.info().attach()` when appropriate.

## 13. Discrepancy Identification

When a mismatch is detected:

- Identify the affected card.
- Identify the expected value.
- Identify the actual displayed value.
- Calculate the numerical difference.
- Identify the relevant API endpoint.
- Identify the applicable database query when available.
- Identify the applied filters and date range.
- Determine whether the available evidence indicates a frontend, backend, database, calculation, or synchronization issue.
- Capture relevant screenshots and sanitized API response evidence.
- Report the discrepancy clearly.

Do not automatically modify the application source code, API implementation, or database to resolve the discrepancy.

Do not claim a confirmed root cause without sufficient evidence.

## 14. Test Execution and Reporting

After improving the script:

- Execute the specified Playwright test in the authorized QA or staging environment.
- Validate every applicable card.
- Review failed assertions.
- Investigate discrepancies using Playwright MCP.
- Distinguish application defects from automation script issues.
- Capture screenshots on failure using the existing configuration.
- Generate or update the Playwright HTML report.
- Report actual execution results.

Use the following reporting format:

| Card Name        | Database Value | API Value    | UI Value     | Difference        | Status    |
| ---------------- | -------------- | ------------ | ------------ | ----------------- | --------- |
| Actual card name | Actual value   | Actual value | Actual value | Actual difference | PASS/FAIL |

Also provide a validation summary containing:

- Total cards tested.
- Total passed validations.
- Total failed validations.
- Total discrepancies identified.
- Cards requiring further investigation.
- Database access availability.
- API validation results.
- Overall data accuracy result.

If execution is unavailable, report the test as NOT EXECUTED.

If database access is unavailable, report direct database validation as NOT VERIFIED.

## 15. Important QA Rules

- Act as a Junior QA Engineer.
- Use Playwright MCP to inspect actual application behavior.
- Follow the original Codegen procedure.
- Preserve the original business logic.
- Use actual database records or independently retrieved detailed API records as the basis for expected values.
- Do not use the displayed card value as its own expected value.
- Do not rely solely on matching UI and API summary values to establish database accuracy.
- Do not invent database tables, columns, API endpoints, or calculation formulas.
- Do not execute database modification commands.
- Do not modify production data.
- Only modify the specified test file.
- Do not modify unrelated test files or application source code.
- Do not hide actual data discrepancies.
- Do not report successful validation without actual evidence.
- Explain significant changes, assumptions, limitations, and missing information.

## 16. Expected Output

Provide the following:

1. Complete improved Playwright TypeScript script.
2. Numbered test procedures with comments.
3. Identified dashboard cards and displayed values.
4. Verified GET API endpoints.
5. Read-only database queries when authorized access is available.
6. Independently calculated expected values.
7. Database and API comparison.
8. API and UI comparison.
9. Database and UI comparison.
10. Card data accuracy validation.
11. Filter and date range validation.
12. Sanitized data comparison logs.
13. Playwright test execution results.
14. Identified data discrepancies.
15. Summary of script improvements.

## Final Objective

Create a reliable and maintainable Playwright automation test that uses Playwright MCP to inspect dashboard cards, validate actual GET API responses, independently calculate expected values from underlying records, compare database, API, and UI information, and identify inaccurate counts, totals, percentages, or other data discrepancies.
