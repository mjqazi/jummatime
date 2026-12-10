// The earliest and latest a Jummah time can reasonably be in a city on a
// given date: from true midday (Dhuhr starts just after the sun crosses
// its highest point) to the start of Asr by the Hanafi rule (shadow twice
// an object's length plus its noon shadow), the later of the two Asr
// rules. Times are minutes after local midnight in the city's time zone.
//
// Solar position from the NOAA approximations; accurate to about a minute,
// far tighter than the 5-minute leeway used for midday.

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

function solar(dateUtcNoon) {
  // Fractional year (radians) for the given day.
  const start = Date.UTC(dateUtcNoon.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((dateUtcNoon - start) / 86400000) + 1;
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  // Equation of time, minutes.
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  // Solar declination, radians.
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  return { eqTime, decl };
}

// The city's UTC offset in minutes on that date (handles daylight saving).
function utcOffsetMinutes(tz, date) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName').value; // "GMT+5", "GMT-4:30", "GMT"
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
  if (!m) return 0;
  const minutes = parseInt(m[2], 10) * 60 + (m[3] ? parseInt(m[3], 10) : 0);
  return m[1] === '-' ? -minutes : minutes;
}

function jummahWindow({ lat, lng, tz }, date = new Date()) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12));
  const { eqTime, decl } = solar(day);
  const offset = utcOffsetMinutes(tz, day);
  const noon = 720 - 4 * lng - eqTime + offset;
  // Hanafi Asr: the sun's altitude where shadow = 2 + noon shadow ratio.
  const phi = rad(lat);
  const noonShadow = Math.abs(Math.tan(phi - decl));
  const asrAltitude = Math.atan(1 / (2 + noonShadow));
  const cosH = (Math.sin(asrAltitude) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl));
  const asr = cosH >= 1 || cosH <= -1 ? noon + 180 : noon + (deg(Math.acos(cosH)) / 15) * 60;
  return { noon, asr };
}

module.exports = { jummahWindow };
