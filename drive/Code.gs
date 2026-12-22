// Lets the Bake Lab label page list and read the label pictures in two Drive folders.
// It can read nothing else. Deploy it as a web app: Execute as "Me", access "Anyone".

const FOLDERS = [
  '16v4RGnhd6GlStJag5qszZeJ_Lz9Hh6hj', // Product Labels
  '1_RzOopSy8oomO_ckmz4GREsgR_sHfTKW', // Slice Labels
];

function doGet(e) {
  try {
    const id = e && e.parameter && e.parameter.id;
    return json(id ? picture(id) : list());
  } catch (error) {
    return json({ error: String(error && error.message || error) });
  }
}

function list() {
  const files = [];
  FOLDERS.forEach(function (folderId) {
    const folder = DriveApp.getFolderById(folderId);
    const found = folder.getFiles();
    while (found.hasNext()) {
      const file = found.next();
      if (file.getMimeType().indexOf('image/') !== 0) continue;
      files.push({ id: file.getId(), name: file.getName(), folder: folder.getName() });
    }
  });
  return { files: files };
}

function picture(id) {
  const file = DriveApp.getFileById(id);
  let allowed = false;
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (FOLDERS.indexOf(parents.next().getId()) !== -1) allowed = true;
  }
  if (!allowed || file.getMimeType().indexOf('image/') !== 0) throw new Error('Not a label');
  const blob = file.getBlob();
  return { name: file.getName(), type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

function json(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
