# Bake Lab labels

A one-screen page for printing label pictures on a Brother QL-570 from an Android phone, over the USB cable.

- Pick a label from the menu. The list comes from the Product Labels and Slice Labels folders in Google Drive.
- The picture is sized to the 62 mm roll, and the label is as long as the picture needs.
- Tap Print. The first time, the phone asks to allow the printer.

Needs Chrome on Android, the printer's USB cord with a USB-C adapter, and the 62 mm continuous roll (DK-2205).

## Parts

- `index.html`, `app.js`: the page.
- `ql.js`: turns a picture into the printer's commands.
- `printer.js`: sends them over USB.
- `drive/Code.gs`: a Google Apps Script that lists and reads the label pictures. Deploy it as a web app (Execute as: Me, Who has access: Anyone), then open the page once with `#src=<web app link>` on the end, or paste the link into the page.

## Tests

`node --test test/` compares the print commands with the `brother_ql` Python library (needs `pip install brother_ql`).
