// Run by remindersDst.test.js in a separate Node process started with
// TZ=America/New_York: Jest gives each test file its own copy of
// process.env, so a time zone set inside a test never reaches Date.
// Prints the local date of every scheduled reminder as JSON.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const [y, mo, d, h, mi] = JSON.parse(process.argv[2]);
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://jummatime.com/app/', runScripts: 'outside-only' });
const { window } = dom;

// Freeze "now" inside the page.
const FIXED = new window.Date(y, mo, d, h, mi).getTime();
const RealDate = window.Date;
window.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [FIXED])); }
  static now() { return FIXED; }
};
window.api = { putMyReminderPrefs: () => Promise.resolve() };
window.nativeReminders = {
  schedule: () => Promise.resolve(),
  cancelAll: () => Promise.resolve(),
  ensurePermission: () => Promise.resolve(true),
};
window.setTimeout = () => 0; // nothing should actually fire

window.eval(fs.readFileSync(path.join(__dirname, '..', '..', 'reminders.js'), 'utf8'));
const reminders = window.reminders;
reminders.savePrefs({
  enabled: true,
  perPrayer: { fajr: 10, dhuhr: null, asr: null, maghrib: null, isha: null, jummah: null },
  prayerEnabled: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false, jummah: false },
});
const scheduled = reminders.schedule({ fajr: '05:50', zuhr: '13:15', jummah: '13:30' }, 'Test Masjid');
const out = scheduled.map((s) => {
  const t = new RealDate(s.fireAt);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`;
});
process.stdout.write(JSON.stringify(out));
