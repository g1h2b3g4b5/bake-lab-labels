// Talks to the label printer over the USB cable, from Chrome on Android.
import { parseStatus, statusRequest } from "./ql.js";

const BROTHER = 0x04f9;
const PRINTER_CLASS = 7;

export const canPrint = () => "usb" in navigator;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The printer the phone already allowed, or the one the person now picks. Needs a tap. */
async function findPrinter() {
  const known = (await navigator.usb.getDevices()).find((device) => device.vendorId === BROTHER);
  if (known) return known;
  try {
    return await navigator.usb.requestDevice({ filters: [{ vendorId: BROTHER }] });
  } catch (error) {
    if (error && error.name === "NotFoundError") {
      throw new Error("No printer was chosen. Check the cable and that the printer is on, then tap Print again.");
    }
    throw error;
  }
}

async function open(device) {
  try {
    await device.open();
    if (!device.configuration) await device.selectConfiguration(1);
    const found = device.configuration.interfaces.find((item) => item.alternate.interfaceClass === PRINTER_CLASS);
    const bulk = found ? found.alternate.endpoints.filter((endpoint) => endpoint.type === "bulk") : [];
    const out = bulk.find((endpoint) => endpoint.direction === "out");
    const input = bulk.find((endpoint) => endpoint.direction === "in");
    if (!found || !out) throw new Error("This device is not a label printer.");
    await device.claimInterface(found.interfaceNumber);
    return { out, input };
  } catch (error) {
    await device.close().catch(() => {});
    if (error instanceof DOMException) {
      throw new Error("The phone could not open the printer. Close other printing apps, unplug the cable, plug it back in, and try again.");
    }
    throw error;
  }
}

/**
 * Sends a job and follows it. `say` gets short progress messages.
 * Returns "printed", or "sent" when the printer took the job but never said it finished.
 */
export async function print(job, copies, say) {
  const device = await findPrinter();
  say("Connecting to the printer…");
  const { out, input } = await open(device);

  // A read that is still waiting cannot be cancelled, so the next read reuses it.
  let pending = null;
  const read = (ms) => {
    if (!input) return wait(ms).then(() => null);
    pending ??= device
      .transferIn(input.endpointNumber, 64)
      .then((result) => (result.data ? new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength) : new Uint8Array()))
      .finally(() => {
        pending = null;
      });
    return Promise.race([pending, wait(ms).then(() => null)]);
  };
  const write = async (bytes) => {
    for (let start = 0; start < bytes.length; start += 16384) {
      const result = await device.transferOut(out.endpointNumber, bytes.subarray(start, start + 16384));
      if (result.status !== "ok") throw new Error("The printer stopped taking data. Unplug the cable, plug it back in, and try again.");
    }
  };
  const nextStatus = async (ms) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      const status = parseStatus(await read(Math.max(50, until - Date.now())).catch(() => null));
      if (status) return status;
      await wait(40);
    }
    return null;
  };

  try {
    await write(statusRequest());
    const before = await nextStatus(2500);
    if (before) {
      if (before.errors.length) throw new Error(before.errors.join(" "));
      if (before.widthMm !== 62) {
        throw new Error(
          before.widthMm
            ? `The printer has a ${before.widthMm} mm roll in it. Put in the 62 mm roll.`
            : "The printer does not see a label roll. Check the roll and close the cover.",
        );
      }
      if (!before.continuous) throw new Error("The roll in the printer has pre-cut labels. Put in the 62 mm continuous roll.");
    }

    say(copies > 1 ? `Printing ${copies} labels…` : "Printing…");
    await write(job);

    let printed = 0;
    const until = Date.now() + 15000 + copies * 8000;
    while (printed < copies && Date.now() < until) {
      const status = await nextStatus(until - Date.now());
      if (!status) break;
      if (status.errors.length) throw new Error(status.errors.join(" "));
      if (status.printed) printed++;
    }
    return printed >= copies ? "printed" : "sent";
  } finally {
    await device.close().catch(() => {});
  }
}
