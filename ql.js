// Print data for a Brother QL-570 with a 62 mm continuous roll (DK-2205).
// Commands follow Brother's published raster command reference for the QL series.

export const HEAD_DOTS = 720; // print head width, 90 bytes a row
export const LABEL_DOTS = 696; // printable width of a 62 mm roll at 300 dpi
export const DPI = 300;
export const MIN_ROWS = 150;
export const MAX_ROWS = 11811; // 1 metre
const RIGHT_OFFSET = 12; // dots between the printable area and the end of the head
const FEED_DOTS = 35; // blank feed the printer adds at each end, about 3 mm
const ROW_BYTES = HEAD_DOTS / 8;
const ESC = 0x1b;

const ERRORS = [
  "There is no label roll in the printer.",
  "The label roll has run out.",
  "The cutter is jammed.",
  null,
  "The printer is busy. Wait a moment and try again.",
  "The printer is turned off.",
  null,
  "The printer has a fan problem.",
  "The wrong label roll is loaded. Put in the 62 mm roll.",
  "The label is too long for the printer.",
  "The printer did not understand the label. Try again.",
  "The printer's memory is full. Turn it off and on, then try again.",
  "The printer's cover is open.",
  "Printing was cancelled on the printer.",
  "The labels are not feeding. Check the roll.",
  "The printer has a problem. Turn it off and on, then try again.",
];

/** Bytes that clear anything half received and ask the printer how it is. */
export function statusRequest() {
  const bytes = new Uint8Array(203);
  bytes.set([ESC, 0x69, 0x53], 200);
  return bytes;
}

/** Reads a 32-byte status reply. Returns null when the bytes are not one. */
export function parseStatus(reply) {
  if (!reply || reply.length < 32 || reply[0] !== 0x80 || reply[1] !== 0x20) return null;
  const flags = reply[8] | (reply[9] << 8);
  return {
    errors: ERRORS.filter((text, bit) => text && flags & (1 << bit)),
    widthMm: reply[10],
    continuous: reply[11] === 0x0a,
    printed: reply[18] === 0x01,
    failed: reply[18] === 0x02,
  };
}

/** How many rows a picture needs so that it fills the label's width. */
export function rowsFor(width, height) {
  return Math.max(1, Math.round((LABEL_DOTS * height) / width));
}

export function lengthMm(rows) {
  return (Math.max(rows, MIN_ROWS) / DPI) * 25.4;
}

/**
 * Turns grey levels (0 black to 255 white, LABEL_DOTS wide) into black and white dots.
 * Near-black and near-white snap, so text stays sharp; the greys between are dithered.
 * Returns one byte a dot, 1 for black.
 */
export function toDots(grey, rows) {
  const width = LABEL_DOTS;
  const levels = new Float32Array(width * rows);
  for (let i = 0; i < levels.length; i++) {
    levels[i] = Math.min(1, Math.max(0, (grey[i] / 255 - 0.2) / 0.6));
  }
  const dots = new Uint8Array(width * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const black = levels[i] < 0.5;
      dots[i] = black ? 1 : 0;
      const error = levels[i] - (black ? 0 : 1);
      if (error === 0) continue;
      if (x + 1 < width) levels[i + 1] += (error * 7) / 16;
      if (y + 1 < rows) {
        if (x > 0) levels[i + width - 1] += (error * 3) / 16;
        levels[i + width] += (error * 5) / 16;
        if (x + 1 < width) levels[i + width + 1] += error / 16;
      }
    }
  }
  return dots;
}

/** Adds blank rows above and below a label that is shorter than the printer allows. */
export function padRows(dots, rows) {
  if (rows >= MIN_ROWS) return { dots, rows };
  const padded = new Uint8Array(LABEL_DOTS * MIN_ROWS);
  padded.set(dots, Math.floor((MIN_ROWS - rows) / 2) * LABEL_DOTS);
  return { dots: padded, rows: MIN_ROWS };
}

/**
 * The whole print job: the label, `copies` times, cut after each one.
 * `dots` is LABEL_DOTS wide and `rows` tall, 1 for black.
 */
export function encodeJob(dots, rows, copies = 1) {
  if (dots.length !== LABEL_DOTS * rows) throw new Error("The label is the wrong size.");
  if (rows < MIN_ROWS) throw new Error("The label is too short.");
  if (rows > MAX_ROWS) throw new Error("The label is longer than 1 metre.");

  const header = Uint8Array.of(
    ESC, 0x69, 0x53, // ask for status
    ESC, 0x69, 0x7a, 0xce, 0x0a, 62, 0, // continuous roll, 62 mm, best quality
    rows & 0xff, (rows >> 8) & 0xff, (rows >> 16) & 0xff, rows >>> 24, 0, 0,
    ESC, 0x69, 0x4d, 0x40, // cut automatically
    ESC, 0x69, 0x41, 0x01, // after every label
    ESC, 0x69, 0x4b, 0x08, // and at the end
    ESC, 0x69, 0x64, FEED_DOTS & 0xff, FEED_DOTS >> 8,
  );

  const lineBytes = 3 + ROW_BYTES;
  const raster = new Uint8Array(rows * lineBytes);
  for (let y = 0; y < rows; y++) {
    const line = y * lineBytes;
    raster[line] = 0x67;
    raster[line + 2] = ROW_BYTES;
    for (let x = 0; x < LABEL_DOTS; x++) {
      if (!dots[y * LABEL_DOTS + x]) continue;
      // The head counts from the other side, so each row is mirrored.
      const dot = LABEL_DOTS - 1 - x + RIGHT_OFFSET;
      raster[line + 3 + (dot >> 3)] |= 0x80 >> (dot & 7);
    }
  }

  const page = header.length + raster.length + 1;
  const job = new Uint8Array(202 + page * copies);
  job.set([ESC, 0x40], 200); // 200 blank bytes, then reset
  for (let copy = 0; copy < copies; copy++) {
    const start = 202 + copy * page;
    job.set(header, start);
    job.set(raster, start + header.length);
    job[start + page - 1] = 0x1a; // print
  }
  return job;
}
