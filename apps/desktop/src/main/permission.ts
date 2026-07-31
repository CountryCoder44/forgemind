import { hasPermission, PERMISSION_MODE_LABELS, type PermissionMode } from "../shared/ipc-types.js";

export class PermissionDeniedError extends Error {
  constructor(
    public readonly action: string,
    public readonly required: PermissionMode,
    public readonly current: PermissionMode
  ) {
    super(
      `"${action}" requires permission mode "${PERMISSION_MODE_LABELS[required]}" or higher, but this project is ` +
        `currently set to "${PERMISSION_MODE_LABELS[current]}". Change it in the Settings tab if this was intentional.`
    );
    this.name = "PermissionDeniedError";
  }
}

/**
 * The real enforcement boundary for permission modes: the renderer also hides/disables actions
 * the current mode doesn't allow (for UX), but that's cosmetic - a buggy or compromised renderer
 * could still invoke any IPC channel directly, so every mutating/model-calling handler must check
 * here too, the same way file access is never trusted to the renderer and always re-checked by the
 * main process's Repository Service.
 */
export function requirePermission(current: PermissionMode, required: PermissionMode, action: string): void {
  if (!hasPermission(current, required)) {
    throw new PermissionDeniedError(action, required, current);
  }
}
