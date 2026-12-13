// A report as a real PDF file, made on the phone.
//
// The print dialog is not enough: an app opened from the home screen on an
// iPhone cannot print at all, and many phones only offer "print" deep in a
// menu. So the report is drawn as the browser shows it (so Hindi, Tamil and
// every other script are shaped correctly), placed on A4 landscape pages, and
// handed to the share sheet (WhatsApp, Files, Drive) or downloaded.

const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN = 10;

/** Draw `el` into a landscape A4 PDF, splitting it across pages when it is long. */
export async function reportPdf(el: HTMLElement, fileName: string): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  await document.fonts?.ready;
  const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", logging: false });

  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const contentW = PAGE_W - 2 * MARGIN;
  const contentH = PAGE_H - 2 * MARGIN;
  // How many canvas pixels fit on one page at the page's width.
  const slicePx = Math.floor((canvas.width * contentH) / contentW);

  for (let top = 0, page = 0; top < canvas.height; top += slicePx, page++) {
    const h = Math.min(slicePx, canvas.height - top);
    const part = document.createElement("canvas");
    part.width = canvas.width;
    part.height = h;
    const ctx = part.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, part.width, part.height);
    ctx.drawImage(canvas, 0, top, canvas.width, h, 0, 0, canvas.width, h);
    if (page > 0) pdf.addPage();
    pdf.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", MARGIN, MARGIN, contentW, (h * contentW) / canvas.width);
  }

  return new File([pdf.output("blob")], fileName, { type: "application/pdf" });
}

export type Delivered = "shared" | "downloaded" | "cancelled" | "needs-tap";

/**
 * Give her the file: the share sheet on a phone, a download elsewhere.
 * "needs-tap" means the phone wants a fresh tap before it opens the share sheet.
 */
export async function deliverPdf(file: File): Promise<Delivered> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1;
  if (phone && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: file.name });
      return "shared";
    } catch (err) {
      const name = (err as { name?: string }).name;
      if (name === "AbortError") return "cancelled";
      if (name === "NotAllowedError") return "needs-tap";
      // Anything else: fall through to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}
