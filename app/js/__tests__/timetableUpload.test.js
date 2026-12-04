const fs = require('fs');
const path = require('path');
const { IDBFactory } = require('fake-indexeddb');

// An app JWT whose subject is the signed-in account (null = signed out).
let signedInAccount = null;
function signInAs(account) { signedInAccount = account; }
function appJwtFor(sub) {
  const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub })}.signature`;
}

function loadUploader() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'timetable-upload.js'), 'utf8');
  // eslint-disable-next-line no-eval
  window.eval(src);
  return window.JAMAT_TIMETABLE_UPLOAD;
}

describe('timetable photo upload queue on the website', () => {
  it('installs nothing outside the Android app', () => {
    delete window.Capacitor;
    window.JAMAT_TIMETABLE_UPLOAD = undefined;
    const open = jest.fn();
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: { open } });
    expect(loadUploader()).toBeUndefined();
    expect(open).not.toHaveBeenCalled();
  });
});

describe('timetable photo upload queue', () => {
  beforeEach(() => {
    // The queue only runs inside the Capacitor shell.
    window.Capacitor = { isNativePlatform: () => true };
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: new IDBFactory() });
    window.api = { uploadTimetableScan: jest.fn().mockResolvedValue({ capture: { id: 'stored' } }) };
    window.authExchange = { getStoredAppJwt: () => (signedInAccount ? appJwtFor(signedInAccount) : null) };
    signInAs('account-a');
  });

  afterEach(() => {
    delete window.JAMAT_TIMETABLE_UPLOAD;
    delete window.api;
    delete window.Capacitor;
    delete window.authExchange;
  });

  function finishedCapture() {
    return {
      mosqueId: 'e3627e1c-b923-4cf9-8f67-5187a0eb692f',
      source: 'viewfinder',
      variant: 'dark',
      selected: true,
      status: 'read',
      width: 1080,
      height: 1920,
      capturedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      captureLocation: { lat: 33.72, lng: 73.08, accuracyM: 20 },
    };
  }

  it('never uploads a queued photo with the credentials of another account', async () => {
    window.api.uploadTimetableScan.mockRejectedValue(Object.assign(new Error('offline'), { status: 0 }));
    const uploads = loadUploader();
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    await uploads.enqueue(image, finishedCapture());
    await uploads.flush();
    // Offline: account A's photo stays queued.
    expect(window.api.uploadTimetableScan).toHaveBeenCalledTimes(1);

    window.api.uploadTimetableScan.mockClear();
    window.api.uploadTimetableScan.mockResolvedValue({ capture: { id: 'stored' } });
    signInAs('account-b');
    await uploads.flush();
    expect(window.api.uploadTimetableScan).not.toHaveBeenCalled();

    // Dropped, not merely skipped: switching back to A sends nothing either.
    signInAs('account-a');
    await uploads.flush();
    expect(window.api.uploadTimetableScan).not.toHaveBeenCalled();
  });

  it('drops queued photos on sign-out and never sends a photo taken while signed out', async () => {
    const uploads = loadUploader();
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    window.api.uploadTimetableScan.mockRejectedValue(Object.assign(new Error('offline'), { status: 0 }));
    await uploads.enqueue(image, finishedCapture());
    await uploads.flush();
    window.api.uploadTimetableScan.mockClear();
    window.api.uploadTimetableScan.mockResolvedValue({ capture: { id: 'stored' } });

    signInAs(null);
    await uploads.dropOtherAccounts();
    signInAs('account-a');
    await uploads.flush();
    expect(window.api.uploadTimetableScan).not.toHaveBeenCalled();

    signInAs(null);
    await uploads.enqueue(image, finishedCapture());
    signInAs('account-a');
    await uploads.flush();
    expect(window.api.uploadTimetableScan).not.toHaveBeenCalled();
  });

  it('encodes the viewfinder burst, which is a plain {width, height, data} object', async () => {
    const realImageData = window.ImageData;
    const realCreate = document.createElement.bind(document);
    class FakeImageData {
      constructor(data, width, height) { Object.assign(this, { data, width, height }); }
    }
    window.ImageData = FakeImageData;
    const putImageData = jest.fn((img) => {
      if (!(img instanceof FakeImageData)) throw new TypeError("parameter 1 is not of type 'ImageData'.");
    });
    const spy = jest.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag !== 'canvas') return realCreate(tag);
      return {
        getContext: () => ({ putImageData }),
        toBlob: (cb, type) => cb(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type })),
      };
    });
    try {
      const uploads = loadUploader();
      const burst = { width: 2, height: 1, data: new Uint8ClampedArray(8) };
      const blob = await uploads.imageDataToBlob(burst, 0.9);
      expect(blob.type).toBe('image/jpeg');
      expect(putImageData).toHaveBeenCalledTimes(1);
      expect(putImageData.mock.calls[0][0].data).toBe(burst.data);
    } finally {
      spy.mockRestore();
      window.ImageData = realImageData;
    }
  });

  it('holds pending captures, then uploads the finalized photo once', async () => {
    const uploads = loadUploader();
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    const id = await uploads.enqueue(image, {
      mosqueId: 'e3627e1c-b923-4cf9-8f67-5187a0eb692f',
      source: 'viewfinder',
      variant: 'dark',
      selected: false,
      status: 'pending',
      width: 1080,
      height: 1920,
      capturedAt: new Date().toISOString(),
      result: { capture: { exposureCompensation: -2 } },
    });

    await uploads.flush();
    expect(window.api.uploadTimetableScan).not.toHaveBeenCalled();

    await uploads.update(id, {
      selected: true,
      status: 'unread',
      result: { error: 'No rows read' },
    });
    await uploads.flush();

    expect(window.api.uploadTimetableScan).toHaveBeenCalledTimes(1);
    const [sentImage, sentMeta] = window.api.uploadTimetableScan.mock.calls[0];
    expect(sentImage).toBe(image);
    expect(sentMeta).toMatchObject({
      clientCaptureId: id,
      consentVersion: '2026-09-11',
      status: 'unread',
      selected: true,
      result: {
        capture: { exposureCompensation: -2 },
        error: 'No rows read',
      },
    });

    await uploads.flush();
    expect(window.api.uploadTimetableScan).toHaveBeenCalledTimes(1);
  });

  it('keeps only OCR fields needed for training labels', () => {
    const uploads = loadUploader();
    expect(uploads.compactResult({
      timings: { fajr: '05:15' },
      rows: [{ prayer: 'fajr', raw: '5:15', status: 'ok', privateDebug: 'drop me' }],
      stats: { clockMatched: true },
      largeIntermediateImage: [1, 2, 3],
    }, null)).toEqual({
      timings: { fajr: '05:15' },
      unread: [],
      rows: [{
        prayer: 'fajr',
        raw: '5:15',
        display: undefined,
        time24: undefined,
        status: 'ok',
        confidence: undefined,
        reason: undefined,
      }],
      boardClock: null,
      quality: undefined,
      confidence: undefined,
      stats: { clockMatched: true },
    });
  });

  it('drops a capture that Vision already stored so the photo is not uploaded twice', async () => {
    const uploads = loadUploader();
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    const id = await uploads.enqueue(image, {
      mosqueId: 'e3627e1c-b923-4cf9-8f67-5187a0eb692f',
      source: 'viewfinder',
      variant: 'dark',
      selected: true,
      status: 'read',
      width: 1080,
      height: 1920,
      capturedAt: new Date().toISOString(),
    });
    await uploads.markStored(id);
    await uploads.flush();
    expect(window.api.uploadTimetableScan).not.toHaveBeenCalled();
  });

  it('uploads a stale pending capture as an interrupted scan', async () => {
    const uploads = loadUploader();
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
    await uploads.enqueue(image, {
      mosqueId: 'e3627e1c-b923-4cf9-8f67-5187a0eb692f',
      source: 'file',
      variant: 'file',
      selected: false,
      status: 'pending',
      width: 1080,
      height: 1920,
      capturedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      result: { capture: { source: 'gallery' } },
    });
    await uploads.flush();

    expect(window.api.uploadTimetableScan).toHaveBeenCalledTimes(1);
    expect(window.api.uploadTimetableScan.mock.calls[0][1]).toMatchObject({
      status: 'error',
      result: {
        capture: { source: 'gallery' },
        error: 'Scan ended before on-device reading completed',
      },
    });
  });
});
