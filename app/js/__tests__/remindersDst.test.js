// Reminders are scheduled one calendar day at a time. Stepping by 24 hours
// instead skipped a day when it ran late on the night before clocks spring
// forward. The check runs in a child process because Jest gives each test
// file its own copy of process.env, so TZ cannot be changed in here.
const path = require('path');
const { execFileSync } = require('child_process');

function scheduleIn(tz, when) {
  const out = execFileSync(process.execPath, [path.join(__dirname, 'helpers', 'remindersDstChild.js'), JSON.stringify(when)], {
    env: { ...process.env, TZ: tz },
    encoding: 'utf8',
  });
  return JSON.parse(out);
}

describe('reminders across a clock change', () => {
  it('schedules every calendar day when run late before spring-forward', () => {
    // Clocks in New York go forward at 02:00 on Sunday 8 March 2026.
    // It is 23:30 on Saturday, so Saturday's Fajr has passed.
    const fires = scheduleIn('America/New_York', [2026, 2, 7, 23, 30]);
    expect(fires).toEqual([
      '2026-03-08 05:40',
      '2026-03-09 05:40',
      '2026-03-10 05:40',
      '2026-03-11 05:40',
      '2026-03-12 05:40',
      '2026-03-13 05:40',
      '2026-03-14 05:40',
    ]);
  });
});
