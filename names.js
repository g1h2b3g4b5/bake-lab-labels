/** "BakeLab_PeppermintBark_Slice_62x114mm.png" becomes "Peppermint Bark Slice". */
export function niceName(fileName) {
  return fileName
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/^BakeLab[_ -]*/i, "")
    .replace(/[_ ]*\d+\s*(x\s*\d+(\.\d+)?)?\s*mm\b/gi, "")
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Files to leave out of the list: anything marked old. */
export const isOld = (fileName) => /^\s*old\b/i.test(fileName);

const KINDS = { standard: "Standard", onetime: "One-time" };
const SIZES = { whole: "Whole", slice: "Slices" };
// Files that can't be renamed in Drive, and the name each should be read as.
const ALIASES = { "BakeLab_PumpkinSpice_62mm_v9.png": "BakeLab_OneTime_Slice_PumpkinSpice_Co-opEdition_62mm.png" };
const ORDER = ["Standard · Whole", "Standard · Slices", "One-time · Whole", "One-time · Slices", "Extras", "Other"];

/**
 * Reads a name written as BakeLab_<Standard|OneTime>_<Whole|Slice>_<Flavor>[_<Variant>]_62x<length>mm.png,
 * or BakeLab_Extra_<Name>_62x<length>mm.png for toppings and other extras.
 * Standard is a label that gets used again; OneTime is one made for a single occasion, like the co-op edition.
 * The group is where it goes in the menu; the label is the flavor and variant.
 * Names written any other way go under "Other" with their tidied name.
 */
export function sortOf(driveName) {
  const fileName = ALIASES[driveName] || driveName;
  const extra = fileName.match(/^BakeLab_Extra_(.+)$/i);
  if (extra) return { group: "Extras", label: niceName(extra[1]) };
  const found = fileName.match(/^BakeLab_(Standard|OneTime)_(Whole|Slice)_(.+)$/i);
  if (!found) return { group: "Other", label: niceName(fileName) };
  return {
    group: `${KINDS[found[1].toLowerCase()]} · ${SIZES[found[2].toLowerCase()]}`,
    label: niceName(found[3]),
  };
}

/**
 * The list for the menu: old files dropped, sorted into groups, and the size put
 * back on any names that would otherwise be the same.
 */
export function menuOf(files) {
  const kept = files.filter((file) => !isOld(file.name)).map((file) => ({ ...file, ...sortOf(file.name) }));
  for (const item of kept) {
    const plain = sortOf(item.name).label;
    const twins = kept.filter((other) => other.group === item.group && sortOf(other.name).label === plain);
    if (twins.length < 2) continue;
    const size = item.name.match(/\d+\s*x\s*\d+(\.\d+)?\s*mm/i);
    item.label = size ? `${plain} (${size[0].replace(/\s/g, "")})` : item.name.replace(/\.[a-z0-9]+$/i, "");
  }
  return kept.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || a.label.localeCompare(b.label));
}

/** What a label is called in the menu, used to recognise it after its file is replaced. */
export const titleOf = (item) => `${item.group} | ${item.label}`;

/** The label picked last time: the same file, or else the file that now has its place in the menu. */
export function findAgain(menu, id, title) {
  return menu.find((item) => item.id === id) || menu.find((item) => titleOf(item) === title);
}
