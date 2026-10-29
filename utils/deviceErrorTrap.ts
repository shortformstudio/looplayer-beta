/**
 * Device error trap — dev only. Forwards uncaught JS errors and unhandled
 * promise rejections to the Metro log under a [device-error] tag so the
 * error-inbox watcher picks them up with full text + stack, no screenshot
 * relay needed. The previous handler still runs — redbox is preserved.
 */
export function installDeviceErrorTrap(): void {
  if (!__DEV__) return;
  try {
    const EU = (
      globalThis as {
        ErrorUtils?: {
          getGlobalHandler?: () => (e: unknown, isFatal?: boolean) => void;
          setGlobalHandler?: (h: (e: unknown, isFatal?: boolean) => void) => void;
        };
      }
    ).ErrorUtils;
    if (!EU?.getGlobalHandler || !EU?.setGlobalHandler) return;
    const prev = EU.getGlobalHandler();
    EU.setGlobalHandler((error, isFatal) => {
      try {
        const message = error instanceof Error ? error.message : String(error);
        const stack =
          error instanceof Error && error.stack
            ? `\n${error.stack.split("\n").slice(0, 6).join("\n")}`
            : "";
        // console.error forwards to Metro in dev — the watcher greps this tag.
        // eslint-disable-next-line no-console
        console.error(`[device-error] fatal=${!!isFatal} ${message}${stack}`);
      } catch {
        /* never break the handler chain */
      }
      try {
        prev(error, isFatal);
      } catch {
        /* preserve redbox best-effort */
      }
    });
  } catch {
    /* trap is observability only */
  }
}
