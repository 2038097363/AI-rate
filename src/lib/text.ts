export function splitTextForRewrite(text: string, maxChars = 3200) {
  const normalized = normalizeText(text);

  if (normalized.length <= maxChars) {
    return [normalized];
  }

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current: string[] = [];
  let currentLength = 0;

  const flushCurrent = () => {
    if (!current.length) {
      return;
    }

    chunks.push(current.join("\n\n"));
    current = [];
    currentLength = 0;
  };

  for (const paragraph of paragraphs) {
    if (paragraph.length > maxChars) {
      flushCurrent();
      chunks.push(...splitLongParagraph(paragraph, maxChars));
      continue;
    }

    const nextLength =
      currentLength === 0
        ? paragraph.length
        : currentLength + 2 + paragraph.length;

    if (nextLength > maxChars && current.length) {
      flushCurrent();
    }

    current.push(paragraph);
    currentLength =
      currentLength === 0 ? paragraph.length : currentLength + 2 + paragraph.length;
  }

  flushCurrent();

  return chunks.length ? chunks : [normalized];
}

function splitLongParagraph(text: string, maxChars: number) {
  const pieces: string[] = [];

  for (let index = 0; index < text.length; index += maxChars) {
    pieces.push(text.slice(index, index + maxChars));
  }

  return pieces;
}

function normalizeText(text: string) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}
