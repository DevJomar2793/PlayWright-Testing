import type { Reporter, TestCase, TestError, TestResult, TestStep } from "@playwright/test/reporter";
import { readFileSync, writeFileSync } from "node:fs";

// Keep Playwright's standard HTML report while hiding credential values.
export default class CredentialRedactor implements Reporter {
  private readonly credentials = [
    process.env.QACDB_USERNAME,
    process.env.QACDB_PASSWORD,
    process.env.QACDB_WRONG_USERNAME,
    process.env.QACDB_WRONG_PASSWORD,
    process.env.QACDB_NEW_USER_PASSWORD,
    process.env.QACDB_SET_PASSWORD_NEW_PASSWORD,
    process.env.QACDB_SET_PASSWORD_WRONG_PASSWORD,
    process.env.QACDB_SET_PASSWORD_DENIED_PASSWORD,
    process.env.QACDB_SET_PASSWORD_SHORT_PASSWORD,
  ].filter((value): value is string => !!value)
    .flatMap(value => [value, encodeURIComponent(value), new URLSearchParams({ value }).toString().slice(6)]);

  private redact(value: string): string {
    for (const credential of this.credentials) value = value.split(credential).join("[redacted]");
    return value;
  }

  private redactValues(value: unknown): unknown {
    if (typeof value === "string") return this.redact(value);
    if (Array.isArray(value)) return value.map(item => this.redactValues(item));
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.redactValues(item)]));
    }
    return value;
  }

  private redactError(error: TestError) {
    for (const key of ["message", "stack", "value", "snippet"] as const) {
      if (typeof error[key] === "string") error[key] = this.redact(error[key]!);
    }
  }

  private redactStep(step: TestStep) {
    step.title = this.redact(step.title);
    if (step.subtitle) step.subtitle = this.redact(step.subtitle);
    if (step.params) step.params = this.redactValues(step.params) as Record<string, unknown>;
    if (step.error) this.redactError(step.error);
    for (const child of step.steps) this.redactStep(child);
  }

  onStepBegin(_test: TestCase, _result: TestResult, step: TestStep) {
    this.redactStep(step);
  }

  onStepEnd(_test: TestCase, _result: TestResult, step: TestStep) {
    this.redactStep(step);
  }

  onTestEnd(_test: TestCase, result: TestResult) {
    // Failure-context text can include input values even with traces disabled.
    for (const attachment of result.attachments) {
      if (!/(?:text\/|application\/json)/.test(attachment.contentType)) continue;
      if (attachment.path) writeFileSync(attachment.path, this.redact(readFileSync(attachment.path, "utf8")));
      if (attachment.body) attachment.body = Buffer.from(this.redact(attachment.body.toString()));
    }
    // Redaction changes reporting text only; outcomes and assertions stay intact.
    for (const step of result.steps) this.redactStep(step);
    for (const error of result.errors) this.redactError(error);
    result.stdout = result.stdout.map(value => typeof value === "string" ? this.redact(value) : Buffer.from(this.redact(value.toString())));
    result.stderr = result.stderr.map(value => typeof value === "string" ? this.redact(value) : Buffer.from(this.redact(value.toString())));
  }

  onError(error: TestError) {
    this.redactError(error);
  }

  printsToStdio() {
    return false;
  }
}
