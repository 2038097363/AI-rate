import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export type ParsedDocument = {
  title: string;
  text: string;
  fileName: string;
  fileType: string;
};

type WordExtractorDocument = {
  getBody: () => string;
  getFootnotes?: () => string;
  getEndnotes?: () => string;
};

type WordExtractorConstructor = new () => {
  extract: (input: Buffer) => Promise<WordExtractorDocument>;
};

type MammothModule = {
  extractRawText: (input: { buffer: Buffer }) => Promise<{ value: string }>;
};

const SUPPORTED_EXTENSIONS = new Set([".pdf", ".docx", ".doc", ".txt", ".md"]);

export async function parseDocumentFile(file: File): Promise<ParsedDocument> {
  const fileName = file.name || "未命名文档";
  const extension = getExtension(fileName);

  if (!SUPPORTED_EXTENSIONS.has(extension)) {
    throw new Error("暂时只支持 PDF、DOCX、DOC、TXT 和 Markdown 文件。");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const text = normalizeText(await extractText(buffer, extension));

  if (!text) {
    throw new Error("没有从文件中提取到可用文本，可能是扫描版 PDF 或文件内容为空。");
  }

  return {
    title: makeTitle(fileName),
    text,
    fileName,
    fileType: extension.slice(1).toUpperCase(),
  };
}

async function extractText(buffer: Buffer, extension: string) {
  if (extension === ".pdf") {
    return extractPdfText(buffer);
  }

  if (extension === ".docx") {
    return extractDocxText(buffer);
  }

  if (extension === ".doc") {
    return extractDocText(buffer);
  }

  return new TextDecoder("utf-8").decode(buffer);
}

async function extractPdfText(buffer: Buffer) {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: buffer });

  try {
    const result = await parser.getText({ pageJoiner: "\n\n" });
    return result.text;
  } finally {
    await parser.destroy();
  }
}

async function extractDocxText(buffer: Buffer) {
  const mammoth = require("mammoth") as MammothModule;
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

async function extractDocText(buffer: Buffer) {
  const WordExtractor = require("word-extractor") as WordExtractorConstructor;
  const extractor = new WordExtractor();
  const document = await extractor.extract(buffer);

  return [
    document.getBody(),
    document.getFootnotes?.(),
    document.getEndnotes?.(),
  ]
    .filter(Boolean)
    .join("\n\n");
}

function getExtension(fileName: string) {
  const lower = fileName.toLowerCase();
  const index = lower.lastIndexOf(".");
  return index >= 0 ? lower.slice(index) : "";
}

function makeTitle(fileName: string) {
  return fileName.replace(/\.[^.]+$/, "").trim() || "未命名文档";
}

function normalizeText(text: string) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}
