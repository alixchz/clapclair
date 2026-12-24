import type { RawFile } from '../model/rush';

/**
 * Read what a recording says about itself (date, duration) from its header.
 * Only a few hundred bytes are read, whatever the size of the video.
 */

const bytes = async (f: Blob, from: number, len: number) => new DataView(await f.slice(from, from + len).arrayBuffer());
const tag = (v: DataView, at: number) => (v.byteLength >= at + 4 ? String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3)) : '');

interface Header {
  dur: number | null;
  meta: number | null;
}
const NONE: Header = { dur: null, meta: null };

/** Seconds between 1904 (QuickTime epoch) and 1970. */
const QT_EPOCH = 2082844800;

/** MP4 / MOV: find moov > mvhd by hopping from box to box. */
async function quicktime(f: Blob): Promise<Header> {
  let at = 0;
  let end = f.size;
  for (let hops = 0; hops < 200 && at + 8 <= end; hops++) {
    const v = await bytes(f, at, 16);
    if (v.byteLength < 8) return NONE;
    const type = tag(v, 4);
    let size = v.getUint32(0);
    let head = 8;
    if (size === 1 && v.byteLength >= 16) {
      size = v.getUint32(8) * 2 ** 32 + v.getUint32(12);
      head = 16;
    } else if (size === 0) size = end - at;
    if (size < head) return NONE;
    if (type === 'moov') {
      end = Math.min(end, at + size);
      at += head;
      continue;
    }
    if (type === 'mvhd') {
      const b = await bytes(f, at + head, 32);
      const long = b.getUint8(0) === 1;
      const created = long ? b.getUint32(4) * 2 ** 32 + b.getUint32(8) : b.getUint32(4);
      const scale = b.getUint32(long ? 20 : 12);
      const dur = long ? b.getUint32(24) * 2 ** 32 + b.getUint32(28) : b.getUint32(16);
      return {
        dur: scale ? dur / scale : null,
        // Devices without a clock leave zero or an absurd date.
        meta: created > QT_EPOCH + 946684800 ? (created - QT_EPOCH) * 1000 : null,
      };
    }
    at += size;
  }
  return NONE;
}

/** WAV: byte rate, data size, and the start time of Broadcast Wave files. */
async function wave(f: Blob): Promise<Header> {
  const out = { ...NONE };
  let rate = 0;
  let ds64 = 0;
  let at = 12;
  for (let hops = 0; hops < 60 && at + 8 <= f.size; hops++) {
    const v = await bytes(f, at, 8);
    if (v.byteLength < 8) break;
    const type = tag(v, 0);
    const size = v.getUint32(4, true);
    if (type === 'ds64') {
      const b = await bytes(f, at + 8, 16);
      ds64 = b.getUint32(8, true) + b.getUint32(12, true) * 2 ** 32;
    } else if (type === 'fmt ') rate = (await bytes(f, at + 8, 16)).getUint32(8, true);
    else if (type === 'bext') {
      const b = await bytes(f, at + 8 + 320, 18);
      let s = '';
      for (let i = 0; i < b.byteLength; i++) s += String.fromCharCode(b.getUint8(i));
      const m = /^(\d{4}).(\d\d).(\d\d)(\d\d).(\d\d).(\d\d)/.exec(s);
      if (m) {
        const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
        if (+m[1] >= 2000 && Number.isFinite(t)) out.meta = t;
      }
    } else if (type === 'data') {
      const len = size === 0xffffffff ? ds64 : Math.min(size, f.size - at);
      if (rate) out.dur = len / rate;
      break;
    }
    at += 8 + size + (size % 2);
  }
  return out;
}

export async function readHeader(f: Blob): Promise<Header> {
  try {
    const v = await bytes(f, 0, 12);
    const id = tag(v, 0);
    if (id === 'RIFF' || id === 'RF64') return tag(v, 8) === 'WAVE' ? await wave(f) : NONE;
    if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(tag(v, 4))) return await quicktime(f);
  } catch {
    /* unreadable file: its name and date are enough */
  }
  return NONE;
}

/** Describe the files of a chosen folder, a few at a time. */
export async function describeFiles(list: File[], onProgress: (done: number) => void): Promise<RawFile[]> {
  const out = new Array<RawFile>(list.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      const f = list[i];
      out[i] = { name: f.name, path: f.webkitRelativePath || f.name, size: f.size, mtime: f.lastModified, ...(await readHeader(f)) };
      onProgress(++done);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}
