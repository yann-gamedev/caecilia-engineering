// Internal diagnostics only; command/UI layers localize errors before display.
export class UsageError extends Error {
  readonly exitCode = 2;
  override readonly name = "UsageError";
}

export class RuntimeError extends Error {
  readonly exitCode = 1;
  override readonly name = "RuntimeError";
}

export type ErrorCode =
  | "DOWNLOAD_NOT_FOUND"
  | "UPSTREAM_LAYOUT_CHANGED"
  | "DOWNLOAD_FAILED"
  | "NETWORK_REQUEST"
  | "NETWORK_STREAM"
  | "DOWNLOAD_EMPTY_BODY"
  | "INVALID_DOWNLOAD_SOURCE"
  | "LOCKFILE_READ"
  | "LOCKFILE_WRITE"
  | "INVALID_LOCKFILE"
  | "COPY_FAILED"
  | "INVALID_CWD"
  | "INVALID_TARGET"
  | "MISSING_CONFLICT_PROMPT"
  | "INVALID_CONFLICT_CHOICE"
  | "UNSAFE_RELATIVE_PATH"
  | "UNSAFE_DESTINATION"
  | "MISSING_STAGED_REPO"
  | "INVALID_DESTINATION_SKILL"
  | "UNSAFE_STAGED_FILE"
  | "ATTRIBUTION_COLLISION"
  | "INVALID_REGISTRY"
  | "REGISTRY_READ";

export class CoreError extends RuntimeError {
  constructor(
    readonly code: ErrorCode,
    readonly vars: Record<string, string | number> = {},
    options?: ErrorOptions,
  ) {
    super(code, options);
  }
}

export class CoreUsageError extends UsageError {
  constructor(
    readonly code: "UNKNOWN_PACK" | "UNKNOWN_SKILL",
    readonly vars: Record<string, string | number>,
  ) {
    super(code);
  }
}

export function rawReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class CancelError extends Error {
  readonly exitCode = 130;
  override readonly name = "CancelError";
}
