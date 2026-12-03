import { translateBilingual } from '../i18n/LanguageContext';

export function isDocxFile(file: File): boolean {
  return (
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    /\.docx$/i.test(file.name)
  );
}

/**
 * Extracts readable paragraphs from a .docx (Word) file 100% locally in the browser/Node
 * using standard ZIP central-directory parsing + DecompressionStream('deflate-raw').
 */
export async function extractDocxText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(
      translateBilingual(
        'לא ניתן לקרוא את קובץ ה-Word (.docx). ודאו שהוא קובץ תקין.',
        'Unable to read this Word (.docx) file. Please ensure it is valid.',
      ),
    );
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  let xmlBytes: Uint8Array | null = null;
  for (let entry = 0; entry < cdEntries && cdOffset + 46 <= buf.length; entry += 1) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(buf.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name !== 'word/document.xml') continue;
    if (localHeaderOffset + 30 > buf.length) break;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = buf.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      xmlBytes = rawSlice;
    } else if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      const writePromise = writer
        .write(new Uint8Array(rawSlice))
        .then(() => writer.close());
      const outBuf = await new Response(ds.readable).arrayBuffer();
      await writePromise;
      xmlBytes = new Uint8Array(outBuf);
    }
    break;
  }

  if (!xmlBytes) {
    throw new Error(
      translateBilingual(
        'לא נמצא תוכן טקסטואלי בתוך קובץ ה-Word (.docx).',
        'No readable text content was found inside this Word (.docx) file.',
      ),
    );
  }

  const xmlText = decoder.decode(xmlBytes);
  const paragraphs: string[] = [];
  const pMatches = xmlText.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];
  for (const pXml of pMatches) {
    const runs = Array.from(pXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g))
      .map((m) =>
        m[1]
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'"),
      )
      .join('');
    const clean = runs.replace(/\s+/g, ' ').trim();
    if (clean) paragraphs.push(clean);
  }

  return paragraphs.join('\n');
}
