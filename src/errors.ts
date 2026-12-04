// Internal diagnostics only; command/UI layers localize errors before display.
export class UsageError extends Error {
  readonly exitCode = 2;
  override readonly name = "UsageError";
}

export class RuntimeError extends Error {
  readonly exitCode = 1;
  override readonly name = "RuntimeError";
}

export class CancelError extends Error {
  readonly exitCode = 130;
  override readonly name = "CancelError";
}
