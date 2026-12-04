import {
  CoreError,
  CoreUsageError,
  rawReason,
  type ErrorCode,
} from "../errors.js";
import { t } from "../i18n.js";
import type { Lang } from "../types.js";

const keys: Record<ErrorCode | CoreUsageError["code"], string> = {
  DOWNLOAD_NOT_FOUND: "error.downloadNotFound",
  UPSTREAM_LAYOUT_CHANGED: "error.upstreamLayoutChanged",
  DOWNLOAD_FAILED: "error.download",
  NETWORK_REQUEST: "error.networkRequest",
  NETWORK_STREAM: "error.networkStream",
  DOWNLOAD_EMPTY_BODY: "error.downloadEmptyBody",
  INVALID_DOWNLOAD_SOURCE: "error.invalidDownloadSource",
  LOCKFILE_READ: "error.lockfileRead",
  LOCKFILE_WRITE: "error.lockfileWrite",
  INVALID_LOCKFILE: "error.invalidLockfile",
  COPY_FAILED: "error.copyFailed",
  INVALID_CWD: "error.invalidCwd",
  INVALID_TARGET: "error.invalidTarget",
  MISSING_CONFLICT_PROMPT: "error.missingConflictPrompt",
  INVALID_CONFLICT_CHOICE: "error.invalidConflictChoice",
  UNSAFE_RELATIVE_PATH: "error.unsafeRelativePath",
  UNSAFE_DESTINATION: "error.unsafeDestination",
  MISSING_STAGED_REPO: "error.missingStagedRepo",
  INVALID_DESTINATION_SKILL: "error.invalidDestinationSkill",
  UNSAFE_STAGED_FILE: "error.unsafeStagedFile",
  ATTRIBUTION_COLLISION: "error.attributionCollision",
  INVALID_REGISTRY: "error.invalidRegistry",
  REGISTRY_READ: "error.registryRead",
  UNKNOWN_PACK: "error.unknownPack",
  UNKNOWN_SKILL: "error.unknownSkill",
};

export function renderError(lang: Lang, error: unknown): string {
  if (error instanceof AggregateError)
    return error.errors.map((entry) => renderError(lang, entry)).join("\n");
  if (error instanceof CoreError || error instanceof CoreUsageError)
    return t(lang, keys[error.code], error.vars);
  return t(lang, "error.runtime", { reason: rawReason(error) });
}
