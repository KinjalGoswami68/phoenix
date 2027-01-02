/**
 * @jest-environment jsdom
 */
import { ImportManager } from '../../../managers/three-manager/import-manager';

describe('ImportManager loading a glTF geometry from a URL', () => {
  const originalFetch = globalThis.fetch;
  let importManager: ImportManager;
  let view: AbortController;

  /** Load the LHCb geometry as the LHCb page does. */
  const loadGeometry = () =>
    importManager.loadGLTFGeometry(
      'assets/geometry/LHCb/LHCb.glb.zip',
      undefined,
      undefined,
      1,
      true,
      view.signal,
    );

  beforeEach(() => {
    jest.useFakeTimers();
    view = new AbortController();
    importManager = new ImportManager([], 'EventData', 'Geometries');
  });

  afterEach(() => {
    jest.useRealTimers();
    globalThis.fetch = originalFetch;
  });

  it('should stop waiting for a server which does not respond after 30 s', async () => {
    globalThis.fetch = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          init.signal.addEventListener('abort', () =>
            reject(init.signal.reason),
          ),
        ),
    ) as any;

    const loading = expect(loadGeometry()).rejects.toThrow(
      'No response from the server after 30 s.',
    );
    await jest.advanceTimersByTimeAsync(30000);
    await loading;
    expect(jest.getTimerCount()).toBe(0);
  });

  it('should say what the server answered when the file is not there', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    });

    await expect(loadGeometry()).rejects.toThrow(
      'Bad response from server (404 Not Found)',
    );
  });

  it('should cancel the download when the view is left', async () => {
    globalThis.fetch = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          init.signal.addEventListener('abort', () =>
            reject(
              new DOMException('The operation was aborted.', 'AbortError'),
            ),
          ),
        ),
    ) as any;

    const loading = expect(loadGeometry()).rejects.toThrow(
      'The operation was aborted.',
    );
    view.abort();
    await loading;
    expect(jest.getTimerCount()).toBe(0);
  });
});
