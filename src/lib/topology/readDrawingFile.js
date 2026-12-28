/** Turn a GA drawing file into one picture per page, ready to name and upload. */

/** Sharp enough to read room numbers on an A1 sheet, small enough for a phone or tablet to open. */
const MAX_SIDE = 6500;
const MAX_PIXELS = 16_000_000;
const THUMB_SIDE = 260;

async function loadPdfjs() {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    // Bundled locally so PDF import works without internet on board.
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

async function renderPage(page, scale) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
  return canvas;
}

const toBlob = (canvas) =>
  new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("This page is too large for the browser to convert"))), "image/png");
  });

const baseName = (fileName) => fileName.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim() || "Drawing";

async function readPdf(file) {
  const pdfjs = await loadPdfjs();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    const thumb = await renderPage(page, THUMB_SIDE / Math.max(width, height));
    pages.push({
      key: `page-${n}`,
      name: pdf.numPages > 1 ? `${baseName(file.name)} - page ${n}` : baseName(file.name),
      thumb: thumb.toDataURL("image/png"),
      async render() {
        const scale = Math.min(MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
        const canvas = await renderPage(page, scale);
        const result = { blob: await toBlob(canvas), width: canvas.width, height: canvas.height, sourceName: file.name };
        canvas.width = canvas.height = 0; // free the memory before the next page
        return result;
      },
    });
  }
  return { pages, close: () => pdf.destroy() };
}

async function readImage(file) {
  const url = URL.createObjectURL(file);
  const img = new window.Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("The browser can't open this picture. Save it as PDF, PNG or JPG and try again.");
  }
  // An SVG without a fixed size reports none in some browsers.
  const width = img.naturalWidth || 1600;
  const height = img.naturalHeight || 1000;
  const render = async () => ({ blob: file, width, height, sourceName: file.name });
  return { pages: [{ key: "image", name: baseName(file.name), thumb: url, render }], close: () => URL.revokeObjectURL(url) };
}

/** @returns {Promise<{pages: {key, name, thumb, render}[], close: () => void}>} */
export async function readDrawingFile(file) {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return readPdf(file);
  if (/\.(dwg|dxf)$/i.test(file.name)) throw new Error("AutoCAD files can't be opened here. Plot the drawing to PDF and upload that.");
  if (file.type.startsWith("image/")) return readImage(file);
  throw new Error("Unsupported file. Use a PDF, PNG, JPG or SVG.");
}
