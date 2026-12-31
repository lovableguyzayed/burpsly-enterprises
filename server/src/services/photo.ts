/** What a photo needs to be shown: size, colours, picture. Everything else is taken out before a photo is saved, because phones also write the place where it was taken into it. */
const PNG_EXTRAS = ['tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'sBIT', 'pHYs', 'bKGD', 'acTL', 'fcTL', 'fdAT'];

/** How the phone was held (2 to 8), or 1 for upright. Without it such a photo would lie on its side. */
function turned(exif: Buffer) {
  try {
    const t = exif.subarray(6), little = t.toString('latin1', 0, 2) === 'II', u16 = (i: number) => (little ? t.readUInt16LE(i) : t.readUInt16BE(i)), at = little ? t.readUInt32LE(4) : t.readUInt32BE(4);
    for (let n = 0; n < u16(at); n++) if (u16(at + 2 + n * 12) === 0x0112) { const v = u16(at + 10 + n * 12); return v > 1 && v < 9 ? v : 1; }
  } catch { /* broken data: upright */ }
  return 1;
}
const turnedPart = (n: number) => Buffer.concat([Buffer.from([0xff, 0xe1, 0, 34]), Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0', 'latin1'), Buffer.from([n, 0, 0, 0, 0, 0, 0])]);

function jpg(b: Buffer) {
  const keep: Buffer[] = [];
  let i = 2, turn = 1, picture = false;
  while ((i = b.indexOf(0xff, i)) >= 0 && i + 1 < b.length) {
    const kind = b[i + 1];
    if (kind === 0xff) { i++; continue; }
    if (kind === 0xd9) break; // the end. Some phones add a short video after it.
    if (kind < 0xc0 || (kind >= 0xd0 && kind <= 0xd8)) { i += 2; continue; }
    if (i + 4 > b.length) break;
    let end = Math.min(b.length, i + 2 + b.readUInt16BE(i + 2));
    const part = b.subarray(i, end), name = part.toString('latin1', 4, 16);
    if (kind === 0xda) {
      picture = true;
      // Inside the picture 0xFF is followed by 0 or a restart mark. Anything else starts the next part.
      for (end = b.indexOf(0xff, end); end >= 0 && (b[end + 1] === 0 || b[end + 1] === 0xff || (b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7)); ) end = b.indexOf(0xff, end + (b[end + 1] === 0xff ? 1 : 2));
      if (end < 0) end = b.length;
      keep.push(b.subarray(i, end));
    } else if (kind === 0xe1 && name.startsWith('Exif\0')) turn = turned(part.subarray(4));
    else if ((kind < 0xe0 || kind > 0xef) && kind !== 0xfe) keep.push(part);
    else if ((kind === 0xe0 && name.startsWith('JFIF')) || (kind === 0xe2 && name.startsWith('ICC_PROFILE')) || (kind === 0xee && name.startsWith('Adobe'))) keep.push(part);
    i = Math.max(end, i + 2);
  }
  return picture ? Buffer.concat([b.subarray(0, 2), ...(turn > 1 ? [turnedPart(turn)] : []), ...keep, Buffer.from([0xff, 0xd9])]) : null;
}

function png(b: Buffer) {
  const keep = [b.subarray(0, 8)];
  let picture = false;
  for (let i = 8, end = 0; i + 8 <= b.length; i = end) {
    const name = b.toString('latin1', i + 4, i + 8);
    end = Math.min(b.length, i + 12 + b.readUInt32BE(i));
    picture ||= name === 'IDAT';
    if (/^[A-Z]/.test(name) || PNG_EXTRAS.includes(name)) keep.push(b.subarray(i, end));
    if (name === 'IEND') break;
  }
  return picture ? Buffer.concat(keep) : null;
}

/** The photo without its hidden data, or null when there is no picture in it. */
export const cleanPhoto = (b: Buffer, type: 'jpg' | 'png') => (type === 'jpg' ? jpg(b) : png(b));
