import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { findAgain, menuOf, niceName, titleOf } from "../names.js";
import { LABEL_DOTS, encodeJob, padRows, parseStatus, rowsFor, statusRequest, toDots } from "../ql.js";

test("the print job is byte for byte what brother_ql sends a QL-570", () => {
  const dir = mkdtempSync(join(tmpdir(), "ql-"));
  for (const rows of [150, 400, 1244]) {
    const base = join(dir, `label${rows}`);
    execFileSync("python3", [new URL("./reference.py", import.meta.url).pathname, base, String(rows)]);
    const dots = new Uint8Array(readFileSync(`${base}.dots`));
    const expected = new Uint8Array(readFileSync(`${base}.bin`));
    assert.deepEqual(encodeJob(dots, rows, 1), expected);
  }
});

test("copies repeat the page", () => {
  const dots = new Uint8Array(LABEL_DOTS * 150);
  const one = encodeJob(dots, 150, 1);
  const three = encodeJob(dots, 150, 3);
  assert.equal(three.length, 202 + (one.length - 202) * 3);
  assert.deepEqual(three.subarray(0, one.length), one);
  assert.deepEqual(three.subarray(one.length, one.length + one.length - 202), one.subarray(202));
});

test("black and white stay solid, grey is dithered", () => {
  const rows = 10;
  const grey = new Uint8Array(LABEL_DOTS * rows);
  grey.fill(255, 0, LABEL_DOTS * 3);
  grey.fill(0, LABEL_DOTS * 3, LABEL_DOTS * 6);
  grey.fill(128, LABEL_DOTS * 6);
  const dots = toDots(grey, rows);
  assert.equal(dots.subarray(0, LABEL_DOTS * 3).reduce((a, b) => a + b), 0);
  assert.equal(dots.subarray(LABEL_DOTS * 3, LABEL_DOTS * 6).reduce((a, b) => a + b), LABEL_DOTS * 3);
  const share = dots.subarray(LABEL_DOTS * 7).reduce((a, b) => a + b) / (LABEL_DOTS * 3);
  assert.ok(share > 0.4 && share < 0.6, `grey printed ${share}`);
});

test("sizes and short labels", () => {
  assert.equal(rowsFor(696, 1244), 1244);
  assert.equal(rowsFor(1392, 2488), 1244);
  const { rows, dots } = padRows(new Uint8Array(LABEL_DOTS * 100).fill(1), 100);
  assert.equal(rows, 150);
  assert.equal(dots.length, LABEL_DOTS * 150);
  assert.equal(dots[0], 0);
});

test("status", () => {
  assert.equal(statusRequest().length, 203);
  const reply = new Uint8Array(32);
  reply.set([0x80, 0x20, 0x42]);
  reply[10] = 62;
  reply[11] = 0x0a;
  assert.deepEqual(parseStatus(reply), { errors: [], widthMm: 62, continuous: true, printed: false, failed: false });
  reply[9] = 0x10;
  assert.deepEqual(parseStatus(reply).errors, ["The printer's cover is open."]);
  assert.equal(parseStatus(new Uint8Array(5)), null);
  assert.equal(parseStatus(null), null);
});

test("menu names", () => {
  assert.equal(niceName("BakeLab_PeppermintBark_Slice_62x114mm.png"), "Peppermint Bark Slice");
  assert.equal(niceName("BakeLab_ChantillyVanilla_GlutenFree_Whole_62x147mm.png"), "Chantilly Vanilla Gluten Free Whole");
  const menu = menuOf([
    { id: "1", name: "BakeLab_OneTime_Slice_PumpkinSpice_Sample_62x105mm.png", folder: "Slice Labels" },
    { id: "2", name: "BakeLab_OneTime_Slice_PumpkinSpice_Sample_62x93mm.png", folder: "Slice Labels" },
    { id: "3", name: "OLD - BakeLab_SugaredCranberries_62mm_1.0in (pixel text).png", folder: "Product Labels" },
    { id: "4", name: "BakeLab_Standard_Whole_PeppermintBark_62x152mm.png", folder: "Product Labels" },
    { id: "5", name: "BakeLab_Standard_Whole_ChantillyVanilla_GlutenFree_62x147mm.png", folder: "Product Labels" },
    { id: "7", name: "BakeLab_Extra_SugaredCranberries_62x51mm.png", folder: "Product Labels" },
    { id: "8", name: "BakeLab_Mystery_62x50mm.png", folder: "Slice Labels" },
    { id: "6", name: "BakeLab_PumpkinSpice_62mm_v9.png", folder: "Slice Labels" },
  ]);
  assert.deepEqual(
    menu.map((item) => `${item.group} | ${item.label}`),
    [
      "Standard · Whole | Chantilly Vanilla Gluten Free",
      "Standard · Whole | Peppermint Bark",
      "One-time · Slices | Pumpkin Spice Co-op Edition",
      "One-time · Slices | Pumpkin Spice Sample (62x105mm)",
      "One-time · Slices | Pumpkin Spice Sample (62x93mm)",
      "Extras | Sugared Cranberries",
      "Other | Mystery",
    ],
  );
});

test("the picked label is kept when its file is replaced", () => {
  const before = menuOf([
    { id: "a", name: "BakeLab_Standard_Whole_ChantillyVanilla_62x140mm.png" },
    { id: "b", name: "BakeLab_Extra_CrushedPeppermint_62x51mm.png" },
  ]);
  const title = titleOf(before.find((item) => item.id === "b"));
  const after = menuOf([
    { id: "a", name: "BakeLab_Standard_Whole_ChantillyVanilla_62x140mm.png" },
    { id: "b", name: "OLD - BakeLab_Extra_CrushedPeppermint_62x51mm.png" },
    { id: "c", name: "BakeLab_Extra_CrushedPeppermint_62x47mm.png" },
  ]);
  assert.equal(findAgain(after, "b", title).id, "c");
  assert.equal(findAgain(after, "a", title).id, "a");
  assert.equal(findAgain(after, "gone", "Extras | Gone"), undefined);
});
