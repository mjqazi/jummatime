(function () {
  'use strict';

  // Android app only. The website reads board photos on the device and
  // keeps them there: without the native shell this file installs nothing,
  // opens no IndexedDB and uploads nothing.
  if (!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) return;

  const DB_NAME = 'takbeer-timetable-uploads';
  const STORE = 'captures';
  const DB_VERSION = 1;
  const CONSENT_VERSION = '2026-09-11';
  const PENDING_STALE_MS = 2 * 60_000;
  const memoryQueue = new Map();
  let flushing = null;
  let flushAgain = false;
  let retryTimer = null;

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
      return (c === 'x' ? r : (r & 3) | 8).toString(16);
    });
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Could not open upload queue'));
    });
  }

  async function withStore(mode, action) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Upload queue operation failed'));
        tx.onabort = () => reject(tx.error || new Error('Upload queue transaction failed'));
      });
    } finally {
      db.close();
    }
  }

  const put = record => withStore('readwrite', store => store.put(record));
  const get = id => withStore('readonly', store => store.get(id));
  const remove = id => withStore('readwrite', store => store.delete(id));
  const all = () => withStore('readonly', store => store.getAll());

  async function queuedRecords() {
    let persisted = [];
    try { persisted = await all(); } catch { /* use current-session fallback */ }
    const records = new Map(persisted.map(record => [record.id, record]));
    memoryQueue.forEach((record, id) => records.set(id, record));
    return [...records.values()];
  }

  async function queuedRecord(id) {
    if (memoryQueue.has(id)) return memoryQueue.get(id);
    try { return await get(id); } catch { return undefined; }
  }

  async function saveQueuedRecord(record) {
    if (memoryQueue.has(record.id)) {
      memoryQueue.set(record.id, record);
      return;
    }
    try { await put(record); } catch { memoryQueue.set(record.id, record); }
  }

  async function removeQueuedRecord(id) {
    memoryQueue.delete(id);
    try { await remove(id); } catch { /* not persisted */ }
  }

  // The account a photo belongs to is the subject of the app JWT that
  // would authenticate its upload. No app JWT (signed out, or an old
  // Firebase-only session) means no account: nothing is uploaded.
  function currentAccountId() {
    const token = window.authExchange?.getStoredAppJwt?.();
    if (!token || typeof token !== 'string') return null;
    try {
      const part = token.split('.')[1] || '';
      const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
      const claims = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')));
      return typeof claims.sub === 'string' && claims.sub ? claims.sub : null;
    } catch {
      return null;
    }
  }

  // A queued photo (with its GPS fix) may only ever be sent with the
  // credentials of the account that took it. Records of any other account,
  // or taken while signed out, are deleted from the device rather than
  // kept for later: after a sign-out or account switch they must not stay
  // behind for the next user. Returns the current account id.
  async function dropOtherAccounts() {
    const account = currentAccountId();
    for (const record of await queuedRecords()) {
      if (!record.accountId || record.accountId !== account) await removeQueuedRecord(record.id);
    }
    return account;
  }

  function imageDataToBlob(image, quality = 0.92) {
    return new Promise((resolve, reject) => {
      if (!image?.width || !image?.height) return reject(new Error('Invalid timetable image'));
      // The viewfinder burst merges frames into a plain
      // {width, height, data} object; putImageData only accepts a real
      // ImageData, so wrap it (same pixels, no copy).
      const pixels = typeof ImageData !== 'undefined' && !(image instanceof ImageData)
        ? new ImageData(image.data, image.width, image.height)
        : image;
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.putImageData(pixels, 0, 0);
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode timetable photo')), 'image/jpeg', quality);
    });
  }

  function compactResult(result, error) {
    if (error) return { error: String(error.message || error).slice(0, 500) };
    if (!result) return null;
    return {
      timings: result.timings || {},
      unread: result.unread || [],
      rows: (result.rows || []).map(row => ({
        prayer: row.prayer,
        raw: row.raw,
        display: row.display,
        time24: row.time24,
        status: row.status,
        confidence: row.confidence,
        reason: row.reason,
      })),
      boardClock: result.boardClock || null,
      quality: result.quality,
      confidence: result.confidence,
      stats: result.stats || null,
    };
  }

  async function enqueue(image, metadata) {
    const blob = image instanceof Blob ? image : await imageDataToBlob(image);
    const id = metadata.clientCaptureId || uuid();
    const record = {
      id,
      blob,
      accountId: currentAccountId(),
      revision: 1,
      failedAttempts: 0,
      metadata: {
        ...metadata,
        clientCaptureId: id,
        consentVersion: CONSENT_VERSION,
      },
    };
    try {
      await put(record);
      flush().catch(() => {});
    } catch {
      // Older WebViews may not clone Blob values into IndexedDB. Keep a
      // current-session queue so the image still waits for its OCR result.
      memoryQueue.set(id, record);
    }
    return id;
  }

  async function markStored(id) {
    if (!id) return;
    await removeQueuedRecord(id);
  }

  async function update(id, patch) {
    try {
      const record = await queuedRecord(id);
      if (!record) return;
      const priorResult = record.metadata.result;
      record.metadata = { ...record.metadata, ...patch };
      if (patch.result && priorResult) {
        record.metadata.result = { ...priorResult, ...patch.result };
      }
      record.revision += 1;
      await saveQueuedRecord(record);
      flush().catch(() => {});
    } catch { /* upload already completed or storage unavailable */ }
  }

  async function runFlush() {
    if (!window.api?.uploadTimetableScan) return;
    const account = await dropOtherAccounts();
    if (!account) return;
    const records = await queuedRecords();
    for (const record of records) {
      if (record.accountId !== account) continue;
      if (record.metadata.status === 'pending') {
        const age = Date.now() - Date.parse(record.metadata.capturedAt || '');
        if (!Number.isFinite(age) || age < PENDING_STALE_MS) {
          scheduleRetry(Number.isFinite(age) ? Math.max(1000, PENDING_STALE_MS - age) : PENDING_STALE_MS);
          continue;
        }
        record.metadata = {
          ...record.metadata,
          status: 'error',
          result: {
            ...(record.metadata.result || {}),
            error: 'Scan ended before on-device reading completed',
          },
        };
        record.revision += 1;
        await saveQueuedRecord(record);
      }
      try {
        const sentRevision = record.revision;
        // The account can change while earlier uploads are in flight.
        if (currentAccountId() !== record.accountId) {
          await removeQueuedRecord(record.id);
          continue;
        }
        await window.api.uploadTimetableScan(record.blob, record.metadata);
        const current = await queuedRecord(record.id);
        if (current?.revision === sentRevision) await removeQueuedRecord(record.id);
      } catch (err) {
        if (err?.status === 401 || err?.status === 429 || err?.status === 0) {
          scheduleRetry(err?.status === 401 ? 5 * 60_000 : 60_000);
          break;
        }
        record.failedAttempts = (record.failedAttempts || 0) + 1;
        await saveQueuedRecord(record);
        scheduleRetry(Math.min(30 * 60_000, 15_000 * (2 ** Math.min(record.failedAttempts, 7))));
      }
    }
  }

  function scheduleRetry(delay) {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      flush().catch(() => {});
    }, delay);
  }

  function flush() {
    if (flushing) {
      flushAgain = true;
      return flushing;
    }
    flushing = runFlush().finally(() => {
      flushing = null;
      if (flushAgain) {
        flushAgain = false;
        flush().catch(() => {});
      }
    });
    return flushing;
  }

  window.addEventListener('online', () => flush().catch(() => {}));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') flush().catch(() => {});
  });
  setTimeout(() => flush().catch(() => {}), 1000);

  window.JAMAT_TIMETABLE_UPLOAD = {
    enqueue,
    update,
    markStored,
    flush,
    dropOtherAccounts,
    compactResult,
    imageDataToBlob,
    CONSENT_VERSION,
  };
})();
