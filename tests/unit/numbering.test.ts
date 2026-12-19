import { describe, expect, it } from 'vitest';
import { makeDevice, makeProject, makeShot } from '../../src/model/factory';
import { computeNumbering, fileName } from '../../src/model/numbering';
import { addDeviceEvent, insertBefore, launchTake, removeEvent } from '../../src/model/ops';

function setup() {
  const p = makeProject('Test');
  p.shots = [makeShot('1'), makeShot('2')];
  return p;
}

describe('file numbering', () => {
  it('formats file names', () => {
    expect(fileName({ prefix: 'C', digits: 4, ext: '.MP4' }, 12)).toBe('C0012.MP4');
    expect(fileName({ prefix: 'DSC_', digits: 0, ext: '.MOV' }, 7)).toBe('DSC_7.MOV');
  });

  it('numbers takes per device and counts takes per shot', () => {
    const p = setup();
    launchTake(p, [p.shots[0].id]);
    launchTake(p, [p.shots[0].id, p.shots[1].id]);
    const N = computeNumbering(p);
    const [a, b] = p.events;
    const cam = p.devices[0].id;
    expect(N.files[a.id][cam].name).toBe('C0001.MP4');
    expect(N.files[b.id][cam].name).toBe('C0002.MP4');
    expect(N.next[cam].num).toBe(3);
    expect(N.takeIndex[b.id][p.shots[0].id]).toBe(2);
    expect(N.takeIndex[b.id][p.shots[1].id]).toBe(1);
  });

  it('only advances the devices that roll', () => {
    const p = setup();
    const b = makeDevice('Son', { prefix: 'ZOOM', digits: 4, ext: '.WAV', start: 40 });
    p.devices.push(b);
    p.settings.rolling[b.id] = true;
    launchTake(p, [p.shots[0].id]);
    p.settings.rolling[b.id] = false;
    launchTake(p, [p.shots[0].id]);
    const N = computeNumbering(p);
    expect(N.next[b.id].name).toBe('ZOOM0041.WAV');
    expect(N.next[p.devices[0].id].num).toBe(3);
  });

  it('resets on format according to the device setting', () => {
    const p = setup();
    const cam = p.devices[0];
    launchTake(p, [p.shots[0].id]);
    addDeviceEvent(p, 'format', cam.id);
    let N = computeNumbering(p);
    expect(N.next[cam.id]).toMatchObject({ num: 1, card: 2 });
    cam.fmt = 'continue';
    N = computeNumbering(p);
    expect(N.next[cam.id]).toMatchObject({ num: 2, card: 2 });
  });

  it('verifies takes with checks and renumbers after an insertion', () => {
    const p = setup();
    const cam = p.devices[0].id;
    const t1 = launchTake(p, [p.shots[0].id])!;
    launchTake(p, [p.shots[0].id]);
    const chk = addDeviceEvent(p, 'check', cam, 3);
    let N = computeNumbering(p);
    expect(N.checks[chk.id]).toMatchObject({ ok: false, expected: 2 });
    expect(N.status[t1.id][cam]).toBe('bad');
    // A false start happened before the first take.
    const extra = insertBefore(p, t1.id, 'extra', { device: cam })!;
    N = computeNumbering(p);
    expect(N.checks[chk.id].ok).toBe(true);
    expect(N.files[t1.id][cam].num).toBe(2);
    expect(N.status[t1.id][cam]).toBe('ok');
    expect(N.sinceCheck[cam]).toBe(0);
    removeEvent(p, extra.id);
    expect(computeNumbering(p).checks[chk.id].ok).toBe(false);
  });

  it('a set event restarts numbering', () => {
    const p = setup();
    const cam = p.devices[0].id;
    launchTake(p, [p.shots[0].id]);
    addDeviceEvent(p, 'set', cam, 1777);
    const t = launchTake(p, [p.shots[1].id])!;
    expect(computeNumbering(p).files[t.id][cam].name).toBe('C1777.MP4');
  });
});

describe('timestamp file names', () => {
  it('formats French and English tokens, MM after HH being minutes', async () => {
    const { formatTimestamp, timestampFormatIssues } = await import('../../src/model/numbering');
    const d = new Date(2026, 11, 19, 9, 5, 7); // local time
    expect(formatTimestamp('JJMMAA_HHMMSS', d)).toBe('191226_090507');
    expect(formatTimestamp('AAAA-MM-JJ_HH-mm-SS', d)).toBe('2026-12-19_09-05-07');
    expect(formatTimestamp('HHMMSS_DDMMYY', d)).toBe('090507_191226');
    expect(formatTimestamp('YYYYMMDD', d)).toBe('20261219');
    expect(timestampFormatIssues('JJMMAA_HHMM')).toHaveLength(1);
    expect(timestampFormatIssues('HHMMSS')).toHaveLength(1);
    expect(timestampFormatIssues('JJMMAA_HHMMSS')).toEqual([]);
  });

  it('names each take from its start time and the device clock offset', () => {
    const p = setup();
    const zoom = makeDevice('Zoom', { naming: 'timestamp', prefix: 'ZOOM_', ext: '.WAV', tsFormat: 'JJMMAA_HHMMSS' });
    p.devices.push(zoom);
    p.settings.rolling[zoom.id] = true;
    const t0 = new Date(2026, 11, 19, 10, 30, 0).getTime();
    const a = launchTake(p, [p.shots[0].id], t0)!;
    const b = launchTake(p, [p.shots[0].id], t0 + 95_000)!;
    let N = computeNumbering(p);
    expect(N.files[a.id][zoom.id].name).toBe('ZOOM_191226_103000.WAV');
    expect(N.files[b.id][zoom.id].name).toBe('ZOOM_191226_103135.WAV');
    // The counter camera is unaffected.
    expect(N.files[b.id][p.devices[0].id].name).toBe('C0002.MP4');
    zoom.clockOffset = -4; // recorder 4 s late
    N = computeNumbering(p);
    expect(N.files[a.id][zoom.id].name).toBe('ZOOM_191226_102956.WAV');
  });

  it('old devices load as counter devices', async () => {
    const { migrate } = await import('../../src/model/factory');
    const p = setup() as unknown as { devices: Record<string, unknown>[] };
    delete p.devices[0].naming;
    delete p.devices[0].tsFormat;
    expect(migrate(p).devices[0]).toMatchObject({ naming: 'counter', tsFormat: 'JJMMAA_HHMMSS', clockOffset: 0 });
  });
});
