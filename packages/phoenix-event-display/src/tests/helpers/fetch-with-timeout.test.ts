import {
  RESPONSE_TIMEOUT_MS,
  fetchWithTimeout,
} from '../../helpers/fetch-with-timeout';

const TIMEOUT_MESSAGE = 'No response from the server after 30 s.';

/**
 * A server which accepts the request and starts its response after `ms`, or
 * never. Like a browser, the fetch fails when its signal is aborted, with the
 * reason of the abort or with a generic AbortError.
 */
const server = (
  ms?: number,
  response: unknown = { ok: true },
  failsWith: 'reason' | 'AbortError' = 'reason',
) =>
  jest.fn(
    (_url: string, init: { signal: AbortSignal }) =>
      new Promise((resolve, reject) => {
        const fail = () =>
          reject(
            failsWith === 'reason'
              ? init.signal.reason
              : new DOMException('The operation was aborted.', 'AbortError'),
          );
        if (init.signal.aborted) return fail();
        if (ms !== undefined) setTimeout(() => resolve(response), ms);
        init.signal.addEventListener('abort', fail);
      }),
  );

/** The signal which the helper gave to fetch. */
const fetchSignal = (): AbortSignal =>
  (globalThis.fetch as jest.Mock).mock.calls[0][1].signal;

describe('fetchWithTimeout', () => {
  const originalFetch = globalThis.fetch;
  let view: AbortController;

  beforeEach(() => {
    jest.useFakeTimers();
    view = new AbortController();
  });

  afterEach(() => {
    jest.useRealTimers();
    globalThis.fetch = originalFetch;
  });

  it('waits 30 s for a response', () => {
    expect(RESPONSE_TIMEOUT_MS).toBe(30000);
  });

  it.each(['reason', 'AbortError'] as const)(
    'gives up with a clear message if the server does not respond in 30 s (fetch fails with the %s)',
    async (failsWith) => {
      globalThis.fetch = server(undefined, undefined, failsWith) as any;
      let settled = false;
      const request = fetchWithTimeout('/file.json', view.signal).finally(
        () => (settled = true),
      );
      const rejected = expect(request).rejects.toThrow(TIMEOUT_MESSAGE);

      await jest.advanceTimersByTimeAsync(RESPONSE_TIMEOUT_MS - 1);
      expect(settled).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await rejected;
      expect(fetchSignal().aborted).toBe(true);
    },
  );

  it('does not give up on a response which started in time, however long its body takes', async () => {
    const body = new Promise((resolve) =>
      setTimeout(() => resolve('the event data'), 60000),
    );
    const response = { ok: true, text: () => body };
    globalThis.fetch = server(RESPONSE_TIMEOUT_MS - 1000, response) as any;

    const request = fetchWithTimeout('/file.json', view.signal);
    await jest.advanceTimersByTimeAsync(RESPONSE_TIMEOUT_MS - 1000);
    const started = await request;
    expect(started).toBe(response);

    // The body takes 60 s, twice the time to wait for a response
    const text = started.text();
    await jest.advanceTimersByTimeAsync(60000);
    await expect(text).resolves.toBe('the event data');
    expect(fetchSignal().aborted).toBe(false);
  });

  it('cancels the request without the message when the view is left', async () => {
    globalThis.fetch = server() as any;
    const request = fetchWithTimeout('/file.json', view.signal);
    const rejected = expect(request).rejects.not.toThrow(TIMEOUT_MESSAGE);

    await jest.advanceTimersByTimeAsync(10000);
    view.abort();
    await rejected;
    expect(fetchSignal().aborted).toBe(true);
  });

  it('cancels the download when the view is left after the response started', async () => {
    globalThis.fetch = server(0) as any;
    const request = fetchWithTimeout('/file.json', view.signal);
    await jest.advanceTimersByTimeAsync(0);
    await request;

    view.abort();
    expect(fetchSignal().aborted).toBe(true);
  });

  it('does not start a request for a view which was already left', async () => {
    globalThis.fetch = server(0) as any;
    view.abort();

    await expect(fetchWithTimeout('/file.json', view.signal)).rejects.toThrow();
    expect(fetchSignal().aborted).toBe(true);
  });

  it('passes on other errors', async () => {
    const error = new TypeError('Failed to fetch');
    globalThis.fetch = jest.fn().mockRejectedValue(error);

    await expect(fetchWithTimeout('/file.json', view.signal)).rejects.toBe(
      error,
    );
  });

  describe('cleans up its timer', () => {
    it('when the response starts', async () => {
      globalThis.fetch = server(5000) as any;
      const request = fetchWithTimeout('/file.json', view.signal);
      await jest.advanceTimersByTimeAsync(5000);
      await request;
      expect(jest.getTimerCount()).toBe(0);
    });

    it('when it gives up', async () => {
      globalThis.fetch = server() as any;
      const rejected = expect(
        fetchWithTimeout('/file.json', view.signal),
      ).rejects.toThrow();
      await jest.advanceTimersByTimeAsync(RESPONSE_TIMEOUT_MS);
      await rejected;
      expect(jest.getTimerCount()).toBe(0);
    });

    it('when the view is left', async () => {
      globalThis.fetch = server() as any;
      const rejected = expect(
        fetchWithTimeout('/file.json', view.signal),
      ).rejects.toThrow();
      view.abort();
      await rejected;
      expect(jest.getTimerCount()).toBe(0);
    });

    it('when the request fails', async () => {
      globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('offline'));
      await expect(fetchWithTimeout('/file.json')).rejects.toThrow('offline');
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});
