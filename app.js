import { findAgain, menuOf, titleOf } from "./names.js?v=2";
import { canPrint, print } from "./printer.js";
import { LABEL_DOTS, MAX_ROWS, encodeJob, lengthMm, padRows, rowsFor, toDots } from "./ql.js";

const $ = (id) => document.getElementById(id);
const ui = {
  pick: $("pick"),
  pickRow: $("pick-row"),
  preview: $("preview"),
  size: $("size"),
  copies: $("copies"),
  less: $("less"),
  more: $("more"),
  print: $("print"),
  status: $("status"),
  setup: $("setup"),
  link: $("link"),
  saveLink: $("save-link"),
  file: $("file"),
  reload: $("reload"),
};

const store = {
  get(key) {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
};

/** The label on screen: its dots and how many rows. */
let current = null;
let busy = false;
const pictures = new Map();

function say(text, kind = "") {
  ui.status.textContent = text;
  ui.status.dataset.kind = kind;
}

function refresh() {
  ui.print.disabled = busy || !current || !canPrint();
  ui.less.disabled = busy || Number(ui.copies.value) <= 1;
  ui.more.disabled = busy || Number(ui.copies.value) >= 50;
}

/** Where the list of labels comes from: a link kept on this phone. */
function source() {
  const fromLink = location.hash.match(/^#src=(.+)$/);
  if (fromLink) {
    store.set("source", decodeURIComponent(fromLink[1]));
    history.replaceState(null, "", location.pathname);
  }
  const saved = store.get("source");
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(saved) ? saved : "";
}

async function getJson(url) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`Drive answered ${response.status}`);
  const data = await response.json();
  if (data.error) throw new Error(data.error);
  return data;
}

async function loadList() {
  const url = source();
  ui.setup.hidden = Boolean(url);
  ui.pickRow.hidden = !url;
  ui.reload.hidden = !url;
  if (!url) {
    say("");
    return;
  }
  say("Getting the labels from Drive…");
  ui.pick.disabled = true;
  try {
    const { files } = await getJson(url);
    const menu = menuOf(files);
    ui.pick.replaceChildren();
    let group = null;
    for (const item of menu) {
      if (!group || group.label !== item.group) {
        group = document.createElement("optgroup");
        group.label = item.group;
        ui.pick.append(group);
      }
      const option = new Option(item.label, item.id);
      option.dataset.title = titleOf(item);
      group.append(option);
    }
    if (menu.length === 0) {
      say("There are no labels in the Drive folders yet.", "problem");
      return;
    }
    const last = store.get("last");
    const again = findAgain(menu, last, store.get("lastTitle"));
    ui.pick.disabled = false;
    if (again) ui.pick.value = again.id;
    else if (last) {
      // Never swap in a different label without her noticing.
      const ask = new Option("Pick a label", "", true, true);
      ask.disabled = true;
      ui.pick.prepend(ask);
      current = null;
      refresh();
      say("The label you had picked is no longer in Drive. Pick another one.", "problem");
      return;
    }
    await showPicked();
  } catch (error) {
    say("The labels could not be loaded from Drive. Check the internet connection, then tap Reload.", "problem");
    console.error(error);
  }
}

async function showPicked() {
  const id = ui.pick.value;
  if (!id) return;
  store.set("last", id);
  store.set("lastTitle", ui.pick.selectedOptions[0].dataset.title);
  current = null;
  refresh();
  say("Loading the label…");
  try {
    if (!pictures.has(id)) {
      const { type, data } = await getJson(`${source()}?id=${encodeURIComponent(id)}`);
      pictures.set(id, `data:${type};base64,${data}`);
    }
    if (ui.pick.value !== id) return; // she picked another one meanwhile
    await show(pictures.get(id));
  } catch (error) {
    say("That label could not be loaded. Try again.", "problem");
    console.error(error);
  }
}

/** Sizes a picture to the label's width and shows exactly what will print. */
async function show(url) {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  const rows = rowsFor(picture.naturalWidth, picture.naturalHeight);
  if (rows > MAX_ROWS) {
    say("That picture is too long to print as one label.", "problem");
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = LABEL_DOTS;
  canvas.height = rows;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, LABEL_DOTS, rows);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(picture, 0, 0, LABEL_DOTS, rows);
  const pixels = pen.getImageData(0, 0, LABEL_DOTS, rows);
  const grey = new Uint8Array(LABEL_DOTS * rows);
  for (let i = 0; i < grey.length; i++) {
    grey[i] = 0.299 * pixels.data[i * 4] + 0.587 * pixels.data[i * 4 + 1] + 0.114 * pixels.data[i * 4 + 2];
  }
  const fitted = padRows(toDots(grey, rows), rows);

  // Show the dots themselves, so the preview is the print.
  canvas.height = fitted.rows;
  const out = pen.createImageData(LABEL_DOTS, fitted.rows);
  for (let i = 0; i < fitted.dots.length; i++) {
    const shade = fitted.dots[i] ? 0 : 255;
    out.data.set([shade, shade, shade, 255], i * 4);
  }
  pen.putImageData(out, 0, 0);
  ui.preview.replaceChildren(canvas);

  current = fitted;
  const mm = Math.round(lengthMm(fitted.rows) + 6); // the printer adds 3 mm at each end
  ui.size.textContent = `62 mm wide, ${mm} mm long (${(mm / 25.4).toFixed(1)} in)`;
  say(canPrint() ? "" : "Printing needs Chrome on an Android phone, with the printer plugged in.", canPrint() ? "" : "problem");
  refresh();
}

ui.pick.addEventListener("change", showPicked);
ui.reload.addEventListener("click", () => {
  pictures.clear();
  loadList();
});

ui.less.addEventListener("click", () => {
  ui.copies.value = String(Math.max(1, Number(ui.copies.value) - 1));
  refresh();
});
ui.more.addEventListener("click", () => {
  ui.copies.value = String(Math.min(50, Number(ui.copies.value) + 1));
  refresh();
});

ui.print.addEventListener("click", async () => {
  if (!current || busy) return;
  const copies = Number(ui.copies.value) || 1;
  busy = true;
  refresh();
  try {
    const job = encodeJob(current.dots, current.rows, copies);
    const result = await print(job, copies, (text) => say(text));
    say(
      result === "printed"
        ? copies > 1 ? `Done. ${copies} labels printed.` : "Done. The label printed."
        : "Sent to the printer. If nothing came out, unplug the cable, plug it back in, and tap Print again.",
      result === "printed" ? "good" : "",
    );
  } catch (error) {
    say(error instanceof Error ? error.message : String(error), "problem");
  } finally {
    busy = false;
    refresh();
  }
});

ui.saveLink.addEventListener("click", () => {
  store.set("source", ui.link.value.trim());
  if (!source()) {
    say("That is not the right link. It starts with https://script.google.com/macros/s/ and ends with /exec.", "problem");
    return;
  }
  loadList();
});

ui.file.addEventListener("change", async () => {
  const [file] = ui.file.files;
  ui.file.value = "";
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    await show(url);
  } catch {
    say("That file is not a picture.", "problem");
  } finally {
    URL.revokeObjectURL(url);
  }
});

refresh();
loadList();
