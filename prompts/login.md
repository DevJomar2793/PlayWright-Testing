# Login Automation Testing Using Playwright MCP

## 1. Objective

Use Playwright MCP to explore the Staging login page, validate authentication functionality, inspect API requests and responses, identify potential issues, and generate a reusable Playwright TypeScript automation script.

## 2. General Instructions

- Read and strictly follow all QA automation rules defined in `AGENTS.md`.
- Use Playwright MCP to inspect the actual login page and application behavior.
- Review the existing automation script or Codegen procedure, if available.
- Identify the login form, input fields, buttons, validation messages, and authentication API endpoint.
- Confirm the expected behavior before generating the automation script.

## 3. Test Scenarios

### Positive Testing

- Log in using valid username and password.
- Verify successful authentication.
- Verify redirection to the expected dashboard or landing page.
- Verify that authenticated users can access protected pages.
- Verify the success message, if applicable.

### Negative Testing

- Valid username with an incorrect password.
- Invalid username with a valid password.
- Invalid username and password.
- Unregistered user account.
- Verify that unsuccessful login attempts do not grant access to protected pages.
- Verify the appropriate error messages for each scenario.

### Required Field Validation

- Submit with both fields empty.
- Submit with an empty username.
- Submit with an empty password.
- Submit whitespace-only credentials.
- Verify required field validation messages.
- Verify that invalid form submissions do not trigger unnecessary API requests, when client-side validation is expected.

### Login UI Validation

- Verify the visibility and functionality of input fields and the login button.
- Verify password masking.
- Verify the Show/Hide Password functionality, if available.
- Verify keyboard navigation and Enter key submission.
- Verify loading indicators and button states during authentication.
- Verify that repeated clicks do not cause unintended duplicate login requests.

## 4. API Request and Response Validation

Intercept and inspect the login API using Playwright network monitoring.

### Request Validation

- Verify the correct API endpoint.
- Verify the HTTP request method.
- Verify the required request headers.
- Verify the request payload structure.
- Verify that the submitted credentials match the intended test inputs without exposing their values.

### Response Validation

- Verify the expected HTTP status code.
- Verify the response body and data structure.
- Verify successful authentication responses.
- Verify unsuccessful authentication responses.
- Verify the authentication token or session cookie, depending on the application's authentication mechanism.
- Verify that unsuccessful authentication does not establish an authenticated session.
- Verify consistency between the API response and the displayed UI message.

Do not assume specific HTTP status codes, response structures, or authentication mechanisms. Use the documented API contract and confirmed application requirements as references.

## 5. Automation Script Requirements

Generate a reusable Playwright TypeScript automation script that:

- Uses `test`, `test.describe`, and `expect` from `@playwright/test`.
- Uses environment variables for the Staging URL and credentials.
- Uses reliable locators such as `getByRole`, `getByLabel`, and `getByTestId`.
- Uses parameterized test cases where appropriate.
- Uses `page.waitForResponse()` for API response validation.
- Registers network listeners before triggering the login request.
- Uses descriptive test names and assertion messages.
- Includes simple comments explaining important testing procedures.
- Ensures that each test runs independently with a clean authentication state.
- Automatically captures screenshots and traces for failed tests.
- Avoids hardcoded credentials, unnecessary forced clicks, fragile selectors, and fixed waiting times.

## 6. Test Execution and Reporting

Execute the generated automation script and provide a summary containing:

- Total test cases
- Passed, failed, skipped, and flaky tests
- Passing rate
- Total execution duration
- Positive and negative testing results
- Required field validation results
- API request and response validation results
- Identified defects and screenshot evidence
- Recommended actions
- Overall QA conclusion

## 7. Important Rules

- Test only within the Staging environment.
- Do not modify the application source code.
- Do not hardcode or expose credentials, authentication tokens, or session cookies.
- Do not expose sensitive information in logs, screenshots, traces, or reports.
- Use dedicated test accounts and avoid triggering unintended account lockouts.
- Do not assume expected behavior based solely on the application's current behavior.
- Do not modify assertions simply to make failed tests pass.
- Distinguish application defects from automation errors, environment issues, and test-data problems.
- If a precondition fails, document the reason before proceeding.
- Do not report unexecuted validations as passed.
- Ask for clarification if any requirements or expected behaviors are unclear.
