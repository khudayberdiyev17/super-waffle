/**
 * Upload screening for task and answer attachments.
 *
 * A file is accepted only when all of these hold:
 *  - its extension is on the allow-list below (nothing that a browser or Windows would run: no HTML,
 *    SVG, scripts, executables, installers, shortcuts or macro-enabled Office formats);
 *  - its first bytes match the format the extension claims (a renamed .exe is refused);
 *  - text formats are valid UTF-8 (or UTF-16 with a BOM) with no NUL bytes;
 *  - Office files carry no VBA macros, PDFs carry no JavaScript, launch actions or embedded files;
 *  - archives (ZIP and the ZIP-based Office/OpenDocument formats) are not zip bombs, hold no
 *    path-traversal names and, for plain .zip, contain no executable or script inside.
 * RAR and 7z cannot be inspected without native tools, so only their signature is checked.
 *
 * Files are always served back as downloads (Content-Disposition: attachment, nosniff, sandbox CSP),
 * never rendered inline, so even a file that slipped through cannot run in the school's origin.
 */
export const MAX_FILE = 30 * 1024 * 1024;

type Kind = "pdf" | "png" | "jpeg" | "gif" | "webp" | "bmp" | "heic" | "ole" | "zip" | "office" | "odf" | "epub" | "rar" | "7z" | "mp3" | "wav" | "ogg" | "flac" | "mp4" | "webm" | "djvu" | "rtf" | "text";

/** extension → [MIME type served back, format family checked against the bytes] */
const TYPES: Record<string, [string, Kind]> = {
  // Documents
  pdf: ["application/pdf", "pdf"],
  doc: ["application/msword", "ole"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "office"],
  xls: ["application/vnd.ms-excel", "ole"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "office"],
  ppt: ["application/vnd.ms-powerpoint", "ole"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "office"],
  odt: ["application/vnd.oasis.opendocument.text", "odf"],
  ods: ["application/vnd.oasis.opendocument.spreadsheet", "odf"],
  odp: ["application/vnd.oasis.opendocument.presentation", "odf"],
  rtf: ["application/rtf", "rtf"],
  epub: ["application/epub+zip", "epub"],
  djvu: ["image/vnd.djvu", "djvu"],
  // Plain text, data and source code (informatics, maths, physics); served as text/plain downloads.
  txt: ["text/plain", "text"],
  md: ["text/plain", "text"],
  csv: ["text/csv", "text"],
  tsv: ["text/plain", "text"],
  json: ["text/plain", "text"],
  xml: ["text/plain", "text"],
  py: ["text/plain", "text"],
  ipynb: ["text/plain", "text"],
  java: ["text/plain", "text"],
  c: ["text/plain", "text"],
  h: ["text/plain", "text"],
  cpp: ["text/plain", "text"],
  hpp: ["text/plain", "text"],
  cs: ["text/plain", "text"],
  pas: ["text/plain", "text"],
  kt: ["text/plain", "text"],
  go: ["text/plain", "text"],
  rs: ["text/plain", "text"],
  sql: ["text/plain", "text"],
  tex: ["text/plain", "text"],
  // Images
  png: ["image/png", "png"],
  jpg: ["image/jpeg", "jpeg"],
  jpeg: ["image/jpeg", "jpeg"],
  gif: ["image/gif", "gif"],
  webp: ["image/webp", "webp"],
  bmp: ["image/bmp", "bmp"],
  heic: ["image/heic", "heic"],
  heif: ["image/heif", "heic"],
  // Archives
  zip: ["application/zip", "zip"],
  rar: ["application/vnd.rar", "rar"],
  "7z": ["application/x-7z-compressed", "7z"],
  // GeoGebra and Scratch projects are ZIP containers
  ggb: ["application/zip", "zip"],
  sb3: ["application/zip", "zip"],
  // Audio and video (languages, music)
  mp3: ["audio/mpeg", "mp3"],
  m4a: ["audio/mp4", "mp4"],
  wav: ["audio/wav", "wav"],
  ogg: ["audio/ogg", "ogg"],
  flac: ["audio/flac", "flac"],
  mp4: ["video/mp4", "mp4"],
  mov: ["video/quicktime", "mp4"],
  webm: ["video/webm", "webm"],
};

/** The allow-list as an `accept` attribute value, for the web file picker. */
export const ACCEPT = Object.keys(TYPES)
  .map((e) => "." + e)
  .join(",");

/** Names inside a plain ZIP that could run when the pupil or teacher double-clicks them. */
const RISKY_INSIDE = /\.(exe|com|scr|pif|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|msi|msp|dll|cpl|jar|apk|sh|lnk|url|reg|iso|img|vhd|vhdx|docm|xlsm|pptm|dotm|xltm|html?|svg|chm)$/i;

export class FileRejected extends Error {}

const starts = (b: Buffer, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Buffer, s: string, at = 0) => b.length >= at + s.length && b.toString("latin1", at, at + s.length) === s;

function signatureOk(b: Buffer, kind: Kind): boolean {
  switch (kind) {
    case "pdf":
      return b.subarray(0, 1024).toString("latin1").includes("%PDF-");
    case "png":
      return starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpeg":
      return starts(b, [0xff, 0xd8, 0xff]);
    case "gif":
      return ascii(b, "GIF87a") || ascii(b, "GIF89a");
    case "webp":
      return ascii(b, "RIFF") && ascii(b, "WEBP", 8);
    case "bmp":
      return ascii(b, "BM");
    case "heic":
      return ascii(b, "ftyp", 4) && /^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(b.toString("latin1", 8, 12));
    case "ole":
      return starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    case "zip":
    case "office":
    case "odf":
    case "epub":
      return starts(b, [0x50, 0x4b, 0x03, 0x04]) || (kind === "zip" && starts(b, [0x50, 0x4b, 0x05, 0x06]));
    case "rar":
      return ascii(b, "Rar!\x1a\x07");
    case "7z":
      return starts(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]);
    case "mp3":
      return ascii(b, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
    case "wav":
      return ascii(b, "RIFF") && ascii(b, "WAVE", 8);
    case "ogg":
      return ascii(b, "OggS");
    case "flac":
      return ascii(b, "fLaC");
    case "mp4":
      return ascii(b, "ftyp", 4);
    case "webm":
      return starts(b, [0x1a, 0x45, 0xdf, 0xa3]);
    case "djvu":
      return ascii(b, "AT&TFORM");
    case "rtf":
      return ascii(b, "{\\rtf");
    case "text":
      return true;
  }
}

/** Text must decode cleanly: binary renamed to .txt/.py (or a NUL-padded payload) is refused. */
function textOk(b: Buffer): boolean {
  if (starts(b, [0xff, 0xfe]) || starts(b, [0xfe, 0xff])) return true; // UTF-16 with BOM (Windows Notepad)
  if (b.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
}

type Entry = { name: string; size: number; packed: number };

/** Reads a ZIP's central directory without inflating anything. Returns null if it is malformed. */
function zipEntries(b: Buffer): Entry[] | null {
  // End-of-central-directory record: within the last 64 KB + 22 bytes.
  const from = Math.max(0, b.length - 0xffff - 22);
  let eocd = -1;
  for (let i = b.length - 22; i >= from; i--)
    if (b.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) return null;
  const count = b.readUInt16LE(eocd + 10);
  let p = b.readUInt32LE(eocd + 16);
  if (count === 0xffff || p === 0xffffffff) return null; // ZIP64: not expected in school files
  const out: Entry[] = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) return null;
    const packed = b.readUInt32LE(p + 20),
      size = b.readUInt32LE(p + 24),
      nameLen = b.readUInt16LE(p + 28),
      extraLen = b.readUInt16LE(p + 30),
      commentLen = b.readUInt16LE(p + 32);
    if (p + 46 + nameLen > b.length) return null;
    out.push({ name: b.toString("utf8", p + 46, p + 46 + nameLen), size, packed });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function checkZip(b: Buffer, kind: Kind) {
  const entries = zipEntries(b);
  if (!entries) throw new FileRejected("Arxiv buzilgan yoki o‘qib bo‘lmaydi");
  if (entries.length > 5000) throw new FileRejected("Arxivda fayllar juda ko‘p (5000 tadan oshmasin)");
  let total = 0;
  for (const e of entries) {
    total += e.size;
    const name = e.name.replace(/\\/g, "/");
    if (name.startsWith("/") || /^[a-z]:/i.test(name) || name.split("/").includes("..")) throw new FileRejected("Arxivda xavfli fayl yo‘li bor");
    // A tiny compressed entry that inflates enormously is the signature of a zip bomb.
    if (e.size > 50 * 1024 * 1024 && e.packed > 0 && e.size / e.packed > 200) throw new FileRejected("Arxiv xavfli (zip-bomba belgilari)");
    if (kind === "zip" && RISKY_INSIDE.test(name)) throw new FileRejected(`Arxiv ichida ruxsat etilmagan fayl bor: ${name.split("/").pop()}`);
    if ((kind === "office" || kind === "odf") && /(^|\/)vbaProject\.bin$|^Basic\//i.test(name)) throw new FileRejected("Makrosli hujjatlar qabul qilinmaydi. Makrossiz nusxasini saqlab yuklang.");
  }
  if (total > 1024 * 1024 * 1024) throw new FileRejected("Arxiv ochilganda juda katta (1 GB dan oshadi)");
  if (kind === "office" && !entries.some((e) => e.name === "[Content_Types].xml")) throw new FileRejected("Fayl Office hujjati emas");
  if ((kind === "odf" || kind === "epub") && !entries.some((e) => e.name === "mimetype")) throw new FileRejected("Fayl formati noto‘g‘ri");
}

/**
 * Validates an upload and returns the sanitised file name and the MIME type to store.
 * Throws FileRejected with a message that can be shown to the user.
 */
export function screenUpload(rawName: string, data: Buffer): { name: string; mime: string } {
  if (!data.length) throw new FileRejected("Fayl bo‘sh");
  if (data.length > MAX_FILE) throw new FileRejected("Fayl 30 MB dan oshmasin");
  // Strip path parts, control characters and bidi overrides (used to disguise "cod.exe" as "exe.doc").
  const name = rawName
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, "_")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(-120);
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const type = TYPES[ext];
  if (!name || !type) throw new FileRejected("Bu turdagi fayl qabul qilinmaydi. Ruxsat etilgan: hujjatlar (PDF, Word, Excel, PowerPoint, TXT), rasmlar, arxivlar (ZIP, RAR, 7z), audio/video va dastur kodlari.");
  const [mime, kind] = type;
  if (!signatureOk(data, kind)) throw new FileRejected(`Fayl ichidagi ma’lumot .${ext} formatiga mos emas`);
  if (kind === "text" && !textOk(data)) throw new FileRejected("Matnli fayl buzilgan yoki matn emas");
  if (kind === "ole" && data.includes(Buffer.from("_VBA_PROJECT", "utf16le"))) throw new FileRejected("Makrosli hujjatlar qabul qilinmaydi. Makrossiz nusxasini saqlab yuklang.");
  if (kind === "pdf" && /\/(JavaScript|Launch|EmbeddedFile|RichMedia)\b/.test(data.toString("latin1"))) throw new FileRejected("PDF ichida skript yoki biriktirilgan fayl bor. Oddiy PDF sifatida qayta saqlang.");
  if (kind === "zip" || kind === "office" || kind === "odf" || kind === "epub") checkZip(data, kind);
  return { name, mime };
}
