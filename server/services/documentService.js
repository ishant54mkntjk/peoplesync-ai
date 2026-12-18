// Document extraction (separate from AI). Works on in-memory buffers (local disk or Vercel Blob).
// Produces [{ sourceType, sourceNumber, text }].
const JSZip = require("jszip");
const pdfParse = require("pdf-parse/lib/pdf-parse.js");
const { MAX_EXTRACTED_CHARS, MIN_EXTRACTED_CHARS } = require("../config/constants");
const { HttpError } = require("../middleware/errors");

// Detect real file type from magic bytes, not from the user-supplied extension.
function detectFileType(buffer, originalName) {
  const buf = buffer.subarray(0, 4);
  if (buf.length < 4) return null;
  const ext = (originalName.split(".").pop() || "").toLowerCase();
  if (buf.toString("latin1", 0, 4) === "%PDF" && ext === "pdf") return "pdf";
  if (buf[0] === 0x50 && buf[1] === 0x4b && ext === "pptx") return "pptx"; // ZIP container; verified again on parse
  return null;
}

const normalize = (s) =>
  s
    .replace(/\r/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

async function extractPdf(buffer) {
  const pages = [];
  await pdfParse(buffer, {
    // pdf-parse renders pages sequentially, so push order == page order
    pagerender: async (page) => {
      const tc = await page.getTextContent({ normalizeWhitespace: true });
      let lastY = null;
      let text = "";
      for (const item of tc.items) {
        const y = item.transform[5];
        text += lastY !== null && Math.abs(y - lastY) > 2 ? "\n" + item.str : (text && !text.endsWith(" ") ? " " : "") + item.str;
        lastY = y;
      }
      pages.push(text);
      return text;
    },
  });
  return pages.map((t, i) => ({ sourceType: "page", sourceNumber: i + 1, text: normalize(t) }));
}

const decodeXml = (s) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

async function extractPptx(buffer) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new HttpError(400, "The PPTX file could not be read");
  }
  const slideFiles = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));
  if (!slideFiles.length) throw new HttpError(400, "This file is not a valid PowerPoint presentation");
  const slides = [];
  for (const [i, name] of slideFiles.entries()) {
    const xml = await zip.file(name).async("string");
    const paragraphs = (xml.match(/<a:p[ >][\s\S]*?<\/a:p>/g) || [])
      .map((p) => (p.match(/<a:t>([^<]*)<\/a:t>/g) || []).map((t) => decodeXml(t.replace(/<\/?a:t>/g, ""))).join(""))
      .filter((t) => t.trim());
    slides.push({ sourceType: "slide", sourceNumber: i + 1, text: normalize(paragraphs.join("\n")) });
  }
  return slides; // speaker notes intentionally not included
}

async function extractDocument(buffer, fileType) {
  let content;
  try {
    content = fileType === "pdf" ? await extractPdf(buffer) : await extractPptx(buffer);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(422, `Could not read this ${fileType.toUpperCase()} file. It may be damaged, encrypted or in an unsupported format.`);
  }
  const total = content.reduce((n, c) => n + c.text.length, 0);
  if (total < MIN_EXTRACTED_CHARS) {
    throw new HttpError(422, "Almost no text could be extracted. The file may be scanned images; OCR or a text-based PDF/PPTX is required.");
  }
  if (total > MAX_EXTRACTED_CHARS) {
    throw new HttpError(422, `The document has ${total.toLocaleString()} characters of text, above the ${MAX_EXTRACTED_CHARS.toLocaleString()} limit for this prototype. Split it into smaller files.`);
  }
  return content;
}

module.exports = { detectFileType, extractDocument };
