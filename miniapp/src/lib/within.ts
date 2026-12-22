/** A signal that gives up after a while. `AbortSignal.timeout` isn't there on iOS 15. */
export function within(ms: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}
