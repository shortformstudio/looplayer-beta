/**
 * Shared async poll — one home for the bounded ready-probes
 * (native media duration, player seekability). Resolves true on the first
 * passing check, false on timeout. Never throws.
 */
export async function pollUntil(
  check: () => boolean,
  timeoutMs = 2500,
  intervalMs = 120
): Promise<boolean> {
  const t0 = Date.now();
  for (;;) {
    try {
      if (check()) return true;
    } catch {
      return false;
    }
    if (Date.now() - t0 >= timeoutMs) return false;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
