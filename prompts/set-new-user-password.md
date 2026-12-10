# Admin – Set New User Password

Use Playwright MCP to perform automation testing for the Admin's ability to set a new password for a user account.

## Testing Instructions

1. Read and strictly follow the QA automation rules defined in `AGENTS.md`.
2. Review the existing automation script and follow the recorded Codegen procedure, if available.
3. Log in using a valid Admin account.
4. Select a user account without an existing or default password.
5. Validate the GET API response and confirm that the password field is blank, if exposed by the API.
6. Enter a valid new password and save the changes.
7. Intercept and validate the PUT/PATCH API request:
   - Verify the correct user ID.
   - Verify the request method and endpoint.
   - Verify that the new password is included in the request payload without logging its value.
   - Validate the expected response status code.
   - Verify that the update was successful.
8. Log out of the Admin account.
9. Log in using the updated user account and its newly assigned password.
10. Verify that the user can successfully access the application.

## Negative Testing

- Empty password submission.
- Password that does not meet the application's requirements.
- Mismatched password and confirmation, if applicable.
- Login using an incorrect password.
- Unauthorized user attempting to set another user's password.

## Important Rules

- Do not assume that the account has a default password.
- Validate the initial account state before performing the update.
- If the precondition fails, report it as a test-data issue rather than automatically classifying it as an application defect.
- Use a dedicated test account to avoid affecting existing users.
- Never expose plaintext passwords in logs, screenshots, or test reports.
- Do not expect the GET API to return the newly assigned password. Validate the update through successful authentication.
- Do not modify application source code.
- Generate a reusable Playwright TypeScript automation script.
- Execute the test and provide a summary of passed, failed, and skipped tests, including API validation results.
