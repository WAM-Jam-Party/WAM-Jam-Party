const digits = [
  '01110 10001 10011 10101 11001 10001 01110', '00100 01100 00100 00100 00100 00100 01110', '01110 10001 00001 00010 00100 01000 11111',
  '11110 00001 00001 01110 00001 00001 11110', '00010 00110 01010 10010 11111 00010 00010',
  '11111 10000 10000 11110 00001 00001 11110', '01110 10000 10000 11110 10001 10001 01110',
  '11111 00001 00010 00100 01000 01000 01000', '01110 10001 10001 01110 10001 10001 01110',
  '01110 10001 10001 01111 00001 00001 01110',
];
const letterC = '01111 10000 10000 10000 10000 10000 01111';
/** Left edge of each 5×7 glyph (6 px cells): « C1 »…« C9 » keep their historic layout, « C10 »… are tighter. */
const starts: Readonly<Record<number, readonly number[]>> = { 2: [24, 72], 3: [10, 49, 88] };

/** 128×64 RGBA label « Cn » of a capture camera case (C1…C18). */
export function cameraLabel(id: number, selected: boolean): Uint8Array {
  if (!Number.isInteger(id) || id < 1 || id > 99) throw new Error('Numéro de caméra hors étiquette.');
  const bytes = new Uint8Array(128 * 64 * 4);
  const color = selected ? [242, 182, 76] : [112, 219, 224];
  const bitmap = [letterC, ...String(id).split('').map((digit) => digits[Number(digit)])].map((glyph) => glyph.split(' '));
  const left = starts[bitmap.length];
  for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
    const offset = ((63 - y) * 128 + x) * 4;
    const border = x < 3 || x > 124 || y < 3 || y > 60;
    const row = Math.floor((y - 11) / 6);
    const filled = bitmap.some((glyph, index) => {
      const column = Math.floor((x - left[index]) / 6);
      return x >= left[index] && column < 5 && row >= 0 && row < 7 && glyph[row]?.[column] === '1';
    });
    bytes.set(border || filled ? color : [12, 23, 34], offset);
    bytes[offset + 3] = 255;
  }
  return bytes;
}
