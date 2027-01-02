/** Time to wait for a server to start its response, in milliseconds. */
export const RESPONSE_TIMEOUT_MS = 30000;

/**
 * Fetch a URL, and give up if the server has not started its response after
 * `timeoutMs`. Only the wait for the response counts: once it has started,
 * its body may take as long as it needs. Aborting `signal` still cancels the
 * request, also while the body downloads.
 * @param url URL to fetch.
 * @param signal Signal which is aborted when the view is left.
 * @param timeoutMs Time to wait for the response to start, in milliseconds.
 * @returns The response, once the server has started to send it.
 * @throws {Error} With a message for users if the server does not respond in time.
 */
export async function fetchWithTimeout(
  url: string,
  signal?: AbortSignal,
  timeoutMs: number = RESPONSE_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const cancel = () => controller.abort(signal?.reason);
  if (signal?.aborted) {
    cancel();
  } else {
    signal?.addEventListener('abort', cancel, { once: true });
  }
  const timeout = new Error(
    `No response from the server after ${timeoutMs / 1000} s.`,
  );
  const timer = setTimeout(() => controller.abort(timeout), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } catch (error) {
    // A browser may fail the fetch with a generic AbortError instead of the reason
    throw controller.signal.reason === timeout ? timeout : error;
  } finally {
    clearTimeout(timer);
  }
}
