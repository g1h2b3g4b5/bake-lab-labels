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

/**
 * The list for the menu: old files dropped, names tidied, and the size put back
 * on any names that would otherwise be the same.
 */
export function menuOf(files) {
  const kept = files.filter((file) => !isOld(file.name)).map((file) => ({ ...file, label: niceName(file.name) }));
  for (const item of kept) {
    const twins = kept.filter((other) => other.folder === item.folder && niceName(other.name) === niceName(item.name));
    if (twins.length < 2) continue;
    const size = item.name.match(/\d+\s*x\s*\d+(\.\d+)?\s*mm/i);
    item.label = size ? `${item.label} (${size[0].replace(/\s/g, "")})` : item.name.replace(/\.[a-z0-9]+$/i, "");
  }
  return kept.sort((a, b) => a.folder.localeCompare(b.folder) || a.label.localeCompare(b.label));
}
