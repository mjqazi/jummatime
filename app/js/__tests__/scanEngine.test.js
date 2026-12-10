/**
 * Scan engine selection: Vision when online, local reader offline or on
 * 503/network failure, plus the multipart FormData the Vision route expects.
 */

const path = require('path');
const fs = require('fs');

function loadRender() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'components.js'), 'utf8');
  // eslint-disable-next-line no-eval
  window.eval(src);
  return window.JAMAT_RENDER;
}

function loadAuthExchange() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'auth-exchange.js'), 'utf8');
  // eslint-disable-next-line no-eval
  window.eval(src);
}

function loadApi() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'api.js'), 'utf8');
  // eslint-disable-next-line no-eval
  window.eval(src);
  return window.api;
}

function fakeResponse(status, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 503 ? 'Service Unavailable' : 'OK',
    text: () => Promise.resolve(text),
  };
}

describe('resolveTimetableScanEngine', () => {
  const R = loadRender();

  it('selects Vision when online', () => {
    expect(R.resolveTimetableScanEngine({ online: true })).toEqual({
      engine: 'vision',
      summaryKey: 'scan.engineVision',
    });
  });

  it('selects the local reader when offline', () => {
    expect(R.resolveTimetableScanEngine({ online: false })).toEqual({
      engine: 'local',
      summaryKey: 'scan.engineLocal',
    });
  });

  it('falls back to local with the offline summary line on 503', () => {
    expect(R.resolveTimetableScanEngine({
      online: true,
      remoteError: { status: 503, payload: { error: 'scan_unavailable' } },
    })).toEqual({
      engine: 'local',
      summaryKey: 'scan.engineLocal',
    });
  });

  it('keeps the engine on the normalised scan stats', () => {
    const out = R.normalizeTimetableScan({
      panel: { x: 0, y: 0, w: 100, h: 200, warped: false },
      rows: [
        { kind: 'clock', display: '6:55:42', hh: 6, mm: 55, ss: 42, confidence: 0.95, digitHeight: 60, leftX: 80, bbox: { x: 80, y: 0, w: 200, h: 60 }, digits: [] },
        { kind: 'time', display: '4:50', hh: 4, mm: 50, confidence: 0.9, digitHeight: 40, leftX: 80, bbox: { x: 80, y: 80, w: 120, h: 40 }, digits: [] },
      ],
      stats: { ms: 12, medianDigitHeight: 40, engine: 'vision' },
    }, { clientLocalTime: '18:56:00', windows: null });
    expect(out.stats.engine).toBe('vision');
  });

  it('falls back to local on a network error', () => {
    expect(R.resolveTimetableScanEngine({
      online: true,
      remoteError: { status: 0, message: 'Network error' },
    })).toEqual({
      engine: 'local',
      summaryKey: 'scan.engineLocal',
    });
  });
});

describe('scanTimetableImage FormData', () => {
  let api;
  let fetchMock;

  beforeEach(() => {
    localStorage.clear();
    window.JAMAT_CONFIG = { apiBase: 'http://localhost:6001/api', useMockData: false };
    window.state = { user: { favoriteMosques: [] }, mosques: [], submissions: {}, notifications: [] };
    window.storage = { saveMosqueCache: jest.fn(), getMosqueCache: jest.fn(() => null), saveFavorites: jest.fn() };
    fetchMock = jest.fn().mockResolvedValue(fakeResponse(200, { data: { rows: [], stats: { engine: 'vision' } } }));
    window.fetch = fetchMock;
    // Photo reading through the backend is Android-app only.
    window.Capacitor = { isNativePlatform: () => true };
    loadAuthExchange();
    api = loadApi();
  });

  afterEach(() => {
    localStorage.clear();
    delete window.api;
    delete window.ApiError;
    delete window.authExchange;
    delete window.JAMAT_CONFIG;
    delete window.state;
    delete window.storage;
    delete window.auth;
    delete window.fetch;
    delete window.Capacitor;
  });

  it('sends nothing from a browser, even when signed in', async () => {
    localStorage.setItem('jamat_app_jwt', 'app.jwt.token');
    delete window.Capacitor;
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    await expect(api.scanTimetableImage({ mosqueId: 'm1', blob, clientLocalTime: '12:00:00' }))
      .rejects.toMatchObject({ payload: { error: 'native_only' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POSTs multipart fields the Vision route expects', async () => {
    localStorage.setItem('jamat_app_jwt', 'app.jwt.token');
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    const captureLocation = { lat: 33.72, lng: 73.08, accuracyM: 20 };
    const clientCaptureId = '46f80a0f-89ea-4a72-994a-58a5fdc37a19';

    await api.scanTimetableImage({
      mosqueId: 'e3627e1c-b923-4cf9-8f67-5187a0eb692f',
      blob,
      clientLocalTime: '18:56:10',
      captureLocation,
      clientCaptureId,
      source: 'viewfinder',
      variant: 'dark',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:6001/api/mosques/e3627e1c-b923-4cf9-8f67-5187a0eb692f/timetable-scan');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer app.jwt.token');
    expect(init.headers['Content-Type']).toBeUndefined();
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.body.get('image')).toBeInstanceOf(Blob);
    expect(init.body.get('clientLocalTime')).toBe('18:56:10');
    expect(init.body.get('clientCaptureId')).toBe(clientCaptureId);
    expect(init.body.get('source')).toBe('viewfinder');
    expect(init.body.get('variant')).toBe('dark');
    expect(JSON.parse(init.body.get('captureLocation'))).toEqual(captureLocation);
  });

  it('builds the same FormData via buildTimetableScanForm', () => {
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    const form = api.buildTimetableScanForm({
      mosqueId: 'm1',
      blob,
      clientLocalTime: '06:55:42',
      clientCaptureId: '46f80a0f-89ea-4a72-994a-58a5fdc37a19',
    });
    expect(form.get('clientLocalTime')).toBe('06:55:42');
    expect(form.get('image')).toBeInstanceOf(Blob);
    expect(form.get('captureLocation')).toBeNull();
  });

  it('treats 503 as a remote-scan miss so the local reader can run', async () => {
    expect(api.preferRemoteTimetableScan()).toBe(true);
    expect(api.isRemoteScanUnavailable({ status: 503, payload: { error: 'scan_unavailable' } })).toBe(true);
    expect(api.isRemoteScanUnavailable({ status: 0 })).toBe(true);
    expect(api.isRemoteScanUnavailable({ status: 400 })).toBe(false);
  });
});
