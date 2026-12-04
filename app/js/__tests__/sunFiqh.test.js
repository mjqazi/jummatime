const path = require('path');
const { execFileSync } = require('child_process');
const sun = require('../sun');

// Times are formatted in the process time zone, which a Jest worker cannot
// switch reliably; run the calculation in a child Node with TZ set.
function prayerTimesInZone(tz, lat, lng, fiqh, iso) {
  const script = `
    const sun = require(${JSON.stringify(path.join(__dirname, '..', 'sun.js'))});
    const times = sun.prayerTimesForCoords(${lat}, ${lng}, ${JSON.stringify(fiqh)}, new Date(${JSON.stringify(iso)}));
    process.stdout.write(JSON.stringify(times));
  `;
  const out = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, TZ: tz },
    encoding: 'utf8',
  });
  return JSON.parse(out);
}

// Sunset as a local "YYYY-MM-DD HH:MM" in `tz`, plus the formatted prayer times.
function sunsetInZone(tz, lat, lng, iso) {
  const script = `
    const sun = require(${JSON.stringify(path.join(__dirname, '..', 'sun.js'))});
    const date = new Date(${JSON.stringify(iso)});
    const s = sun.sunsetForCoords(${lat}, ${lng}, date);
    const p = (n) => String(n).padStart(2, '0');
    const local = (d) => d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    process.stdout.write(JSON.stringify({
      requestedDate: local(date),
      sunsetDate: local(s),
      sunsetTime: p(s.getHours()) + ':' + p(s.getMinutes()),
      times: sun.prayerTimesForCoords(${lat}, ${lng}, 'shafi', date),
    }));
  `;
  const out = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, TZ: tz },
    encoding: 'utf8',
  });
  return JSON.parse(out);
}

// Prayer times from the committed (HEAD) sun.js, to prove ordinary cases are unchanged.
function committedPrayerTimesInZone(tz, lat, lng, fiqh, iso) {
  const repoRoot = path.join(__dirname, '..', '..', '..');
  const script = `
    const src = require('child_process').execFileSync('git', ['show', 'HEAD:app/js/sun.js'], {
      cwd: ${JSON.stringify(repoRoot)}, encoding: 'utf8',
    });
    const mod = { exports: {} };
    new Function('module', src)(mod);
    const times = mod.exports.prayerTimesForCoords(${lat}, ${lng}, ${JSON.stringify(fiqh)}, new Date(${JSON.stringify(iso)}));
    process.stdout.write(JSON.stringify(times));
  `;
  const out = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, TZ: tz },
    encoding: 'utf8',
  });
  return JSON.parse(out);
}

describe('sun-position fiqh presets', () => {
  const islamabad = { lat: 33.6844, lng: 73.0479 };
  const date = new Date('2026-05-03T12:00:00+05:00');
  const minutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  it('uses a later Hanafi Asr than Shafi-style presets', () => {
    const hanafi = sun.prayerTimesForCoords(islamabad.lat, islamabad.lng, 'hanafi', date);
    const shafi = sun.prayerTimesForCoords(islamabad.lat, islamabad.lng, 'shafi', date);

    expect(hanafi.asr).not.toBe(shafi.asr);
    expect(minutes(hanafi.asr)).toBeGreaterThan(minutes(shafi.asr));
  });

  it('changes Fajr/Isha for angle-based methods', () => {
    const hanafi = sun.prayerTimesForCoords(islamabad.lat, islamabad.lng, 'hanafi', date);
    const isna = sun.prayerTimesForCoords(islamabad.lat, islamabad.lng, 'isna', date);

    expect(isna.fajr).not.toBe(hanafi.fajr);
    expect(isna.isha).not.toBe(hanafi.isha);
  });

  it('anchors on the local calendar date, so a DST-change morning matches the evening', () => {
    const sydney = { lat: -33.8688, lng: 151.2093 };
    // 4 Oct 2026 is the first day of daylight time in Sydney (UTC+11).
    // 08:00 local is still 3 Oct in UTC.
    const morning = prayerTimesInZone('Australia/Sydney', sydney.lat, sydney.lng, 'shafi', '2026-10-03T21:00:00Z');
    const evening = prayerTimesInZone('Australia/Sydney', sydney.lat, sydney.lng, 'shafi', '2026-10-04T09:00:00Z');

    expect(morning.maghrib).toBe(evening.maghrib);
    expect(morning.maghrib).toBe('19:00');
  });

  it('returns the requested local day for zones a day off their longitude (Chatham)', () => {
    // 26 Sep 2026 08:00 in Chatham (UTC+12:45); daylight time starts the next day.
    const r = sunsetInZone('Pacific/Chatham', -43.95, -176.56, '2026-09-26T08:00:00+12:45');

    expect(r.requestedDate).toBe('2026-09-26');
    expect(r.sunsetDate).toBe('2026-09-26');
    expect(r.times.maghrib).toBe(r.sunsetTime);
  });

  it('returns the requested local day at UTC+14 (Kiritimati)', () => {
    const r = sunsetInZone('Pacific/Kiritimati', 1.87, -157.4, '2026-03-10T08:00:00+14:00');

    expect(r.requestedDate).toBe('2026-03-10');
    expect(r.sunsetDate).toBe('2026-03-10');
    expect(r.times.maghrib).toBe(r.sunsetTime);
  });

  it('leaves an ordinary case unchanged to the minute (Karachi)', () => {
    const iso = '2026-05-03T12:00:00+05:00';
    const now = prayerTimesInZone('Asia/Karachi', 24.86, 67.0, 'shafi', iso);
    const committed = committedPrayerTimesInZone('Asia/Karachi', 24.86, 67.0, 'shafi', iso);

    expect(now).toEqual(committed);
  });

  it('returns null Isha for Umm al-Qura when there is no sunset (polar day)', () => {
    const svalbard = { lat: 78.22, lng: 15.65 };
    const times = sun.prayerTimesForCoords(svalbard.lat, svalbard.lng, 'ummalqura', new Date('2026-06-21T12:00:00Z'));

    expect(times.maghrib).toBeNull();
    expect(times.isha).toBeNull();
  });
});
