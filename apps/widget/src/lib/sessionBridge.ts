let destroySessionCallback: (() => void) | null = null;

/**
 * Registers the active widget session's teardown handler so `AnswelWidget.destroy()` can revoke
 * the server session token and clear in-memory session refs without importing `main.tsx`.
 */
export function setDestroySessionCallback(callback: (() => void) | null): void {
  destroySessionCallback = callback;
}

export function invokeDestroySessionCallback(): void {
  const callback = destroySessionCallback;
  destroySessionCallback = null;
  callback?.();
}
