import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { GoogleGenAI } from '@google/genai';
import express, { type Express, type RequestHandler, type Response } from 'express';
import {
  DEFAULT_CARE_PLUS_SETTINGS,
  type CarePlusChunk,
  type CarePlusCitation,
  type CarePlusSettings,
  type CarePlusSource,
  type CarePlusStats,
} from './src/types/carePlus.ts';

const AI_MODEL = 'gemini-helium';
const MAX_INLINE_MULTIMODAL_BYTES = 18 * 1024 * 1024; // 18 MB safe inline multimodal cap
const CHUNK_TARGET_CHARS = 1200;
const CHUNK_OVERLAP_CHARS = 180;
const MAX_CHUNKS_PER_SOURCE = 600; // supports massive books/files cleanly while keeping memory safe

interface CarePlusStore {
  settings: CarePlusSettings;
  sources: CarePlusSource[];
  chunks: CarePlusChunk[];
}

interface UploadSession {
  uploadId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  totalChunks: number;
  receivedChunks: number;
  partPath: string;
  tags: string[];
  uploadedBy: string;
  createdAt: number;
}

const activeUploads = new Map<string, UploadSession>();

let cachedAi: GoogleGenAI | null = null;
let cachedAiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedAi || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function safeFileName(raw: string): string {
  const base = path.basename(String(raw || 'uploaded-file'));
  return base.replace(/[\r\n\t\0<>:"/\\|?*]+/g, '_').trim().slice(0, 180) || 'uploaded-file';
}

function getFileExt(name: string): string {
  const ext = path.extname(name).toLowerCase().replace(/^\./, '');
  return ext.slice(0, 16) || 'bin';
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function computeStats(sources: CarePlusSource[], chunks: CarePlusChunk[], settings: CarePlusSettings): CarePlusStats {
  let fileSources = 0;
  let manualSources = 0;
  let totalWords = 0;
  let totalBytes = 0;
  for (const s of sources) {
    if (s.sourceType === 'file') fileSources += 1;
    else manualSources += 1;
    totalWords += Number(s.wordCount) || 0;
    totalBytes += Number(s.fileSize) || 0;
  }
  return {
    totalSources: sources.length,
    fileSources,
    manualSources,
    totalChunks: chunks.length,
    totalWords,
    totalBytes,
    lastTrainedAt: settings.lastTrainedAt || '',
  };
}

function stripHtmlLike(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function stripRtf(input: string): string {
  return input
    .replace(/\\par[d]?/g, '\n')
    .replace(/\{\\[^{}]*\}/g, ' ')
    .replace(/\\[a-z]+-?\d*\s?/gi, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Pure-Node ZIP central directory text extractor for .docx, .xlsx, .pptx, .odt, .epub
function extractTextFromZipOfficeFile(buffer: Buffer, ext: string): string {
  const eocdSig = 0x06054b50;
  let eocdOffset = -1;
  const searchStart = Math.max(0, buffer.length - 65558);
  for (let i = buffer.length - 22; i >= searchStart; i -= 1) {
    if (buffer.readUInt32LE(i) === eocdSig) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return '';

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const texts: string[] = [];

  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= buffer.length; idx += 1) {
    if (buffer.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(ptr + 10);
    const compSize = buffer.readUInt32LE(ptr + 20);
    const fileNameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = buffer.readUInt32LE(ptr + 42);
    const entryName = buffer
      .subarray(ptr + 46, ptr + 46 + fileNameLen)
      .toString('utf8');
    ptr += 46 + fileNameLen + extraLen + commentLen;

    const lower = entryName.toLowerCase();
    const isTarget =
      (ext === 'docx' && (lower === 'word/document.xml' || lower.startsWith('word/header') || lower.startsWith('word/footer') || lower.startsWith('word/footnotes'))) ||
      (ext === 'xlsx' && (lower === 'xl/sharedstrings.xml' || lower.startsWith('xl/worksheets/sheet'))) ||
      (ext === 'pptx' && (lower.startsWith('ppt/slides/slide') || lower.startsWith('ppt/notesslides/'))) ||
      (ext === 'odt' && lower === 'content.xml') ||
      (ext === 'epub' && (lower.endsWith('.xhtml') || lower.endsWith('.html') || lower.endsWith('.htm'))) ||
      (!['docx', 'xlsx', 'pptx', 'odt', 'epub'].includes(ext) && (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv') || lower.endsWith('.xml') || lower.endsWith('.json') || lower.endsWith('.html')));

    if (!isTarget) continue;
    if (localHeaderOffset + 30 > buffer.length) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const lhNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    if (dataStart + compSize > buffer.length) continue;

    try {
      const compSlice = buffer.subarray(dataStart, dataStart + compSize);
      const rawData =
        method === 0
          ? compSlice
          : method === 8
            ? zlib.inflateRawSync(compSlice)
            : null;
      if (!rawData) continue;
      const xmlStr = rawData.toString('utf8');
      const withBreaks = xmlStr
        .replace(/<\/(?:w:p|p|tr|div|h[1-6]|li|a:p|text:p|si)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n');
      const cleaned = stripHtmlLike(withBreaks);
      if (cleaned.length > 0) {
        texts.push(cleaned);
      }
    } catch {
      // skip corrupt zip entry gracefully
    }
  }

  return texts.join('\n\n').trim();
}

// Safe printable text scan fallback for unknown/huge binary files
function extractPrintableStrings(buffer: Buffer, maxChars = 180_000): string {
  const step = Math.min(buffer.length, 4 * 1024 * 1024); // inspect up to first 4 MB
  const view = buffer.subarray(0, step);
  const runs: string[] = [];
  let cur = '';
  let total = 0;

  for (let i = 0; i < view.length; i += 1) {
    const b = view[i];
    if ((b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13) {
      cur += String.fromCharCode(b);
    } else {
      if (cur.length >= 16) {
        const cleaned = cur.replace(/\s+/g, ' ').trim();
        if (cleaned.length >= 16 && /[a-zA-Z]{3,}/.test(cleaned)) {
          runs.push(cleaned);
          total += cleaned.length;
          if (total >= maxChars) break;
        }
      }
      cur = '';
    }
  }
  if (cur.length >= 16 && total < maxChars) {
    const cleaned = cur.replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 16 && /[a-zA-Z]{3,}/.test(cleaned)) {
      runs.push(cleaned);
    }
  }
  return runs.join('\n').slice(0, maxChars).trim();
}

function splitIntoChunks(
  sourceId: string,
  sourceName: string,
  fullText: string,
  createdAt: string
): CarePlusChunk[] {
  const normalized = fullText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!normalized) return [];

  const chunks: CarePlusChunk[] = [];
  let cursor = 0;
  let index = 0;

  while (cursor < normalized.length && index < MAX_CHUNKS_PER_SOURCE) {
    let end = Math.min(normalized.length, cursor + CHUNK_TARGET_CHARS);
    if (end < normalized.length) {
      const paragraphBreak = normalized.lastIndexOf('\n\n', end);
      const sentenceBreak = normalized.lastIndexOf('. ', end);
      const spaceBreak = normalized.lastIndexOf(' ', end);
      if (paragraphBreak > cursor + 400) end = paragraphBreak + 2;
      else if (sentenceBreak > cursor + 450) end = sentenceBreak + 2;
      else if (spaceBreak > cursor + 400) end = spaceBreak + 1;
    }

    const slice = normalized.slice(cursor, end).trim();
    if (slice.length > 0) {
      chunks.push({
        id: `${sourceId}-c${String(index).padStart(4, '0')}`,
        sourceId,
        sourceName,
        index,
        content: slice,
        tokenEstimate: Math.ceil(slice.length / 4),
        createdAt,
      });
      index += 1;
    }
    if (end >= normalized.length) break;
    cursor = Math.max(cursor + 1, end - CHUNK_OVERLAP_CHARS);
  }

  return chunks;
}

const STOPWORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'for',
  'with', 'by', 'as', 'be', 'are', 'was', 'were', 'it', 'that', 'this', 'from', 'have',
  'has', 'had', 'do', 'does', 'did', 'can', 'could', 'will', 'would', 'should', 'what',
  'where', 'when', 'who', 'why', 'how', 'please', 'tell', 'me', 'about', 'give', 'my',
  'your', 'our', 'we', 'i', 'you', 'they', 'their', 'into', 'than', 'then', 'also', 'more',
  'any', 'some', 'not', 'no', 'if', 'so', 'up', 'out', 'all', 'just', 'like', 'does',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function rankChunksForQuery(
  query: string,
  chunks: CarePlusChunk[],
  limitCount: number
): CarePlusCitation[] {
  if (chunks.length === 0) return [];
  const qLower = query.toLowerCase().trim();
  const qTokens = Array.from(new Set(tokenize(query)));
  const rawTokens =
    qTokens.length > 0
      ? qTokens
      : qLower.split(/\s+/).filter((w) => w.length >= 1);

  if (rawTokens.length === 0) return [];

  // Document frequency for BM25-like IDF weighting
  const df = new Map<string, number>();
  const tokenizedDocs = chunks.map((c) => {
    const hay = `${c.sourceName} ${c.content}`.toLowerCase();
    const seen = new Set<string>();
    for (const t of rawTokens) {
      if (hay.includes(t)) seen.add(t);
    }
    seen.forEach((t) => df.set(t, (df.get(t) || 0) + 1));
    return hay;
  });

  const N = chunks.length;
  const scored: { chunk: CarePlusChunk; score: number }[] = [];

  for (let i = 0; i < chunks.length; i += 1) {
    const hay = tokenizedDocs[i];
    let score = 0;
    let matchedTerms = 0;

    for (const term of rawTokens) {
      const idx = hay.indexOf(term);
      if (idx === -1) continue;
      matchedTerms += 1;
      const docFreq = df.get(term) || 1;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      // Count occurrences capped at 8
      let tf = 0;
      let pos = 0;
      while (tf < 8) {
        const hit = hay.indexOf(term, pos);
        if (hit === -1) break;
        tf += 1;
        pos = hit + term.length;
      }
      const tfWeight = 1 + Math.log(tf);
      score += idf * tfWeight;
      // Bonus if term is inside source title/filename
      if (chunks[i].sourceName.toLowerCase().includes(term)) {
        score += 1.4;
      }
    }

    // Exact phrase bonus
    if (qLower.length >= 5 && hay.includes(qLower)) {
      score += 5.5;
    } else if (rawTokens.length >= 2) {
      for (let j = 0; j < rawTokens.length - 1; j += 1) {
        const bigram = `${rawTokens[j]} ${rawTokens[j + 1]}`;
        if (hay.includes(bigram)) score += 2.2;
      }
    }

    // Coverage boost
    if (matchedTerms > 1) {
      score *= 1 + (matchedTerms / rawTokens.length) * 0.45;
    }

    if (score > 0) {
      scored.push({ chunk: chunks[i], score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limitCount).map(({ chunk, score }) => ({
    sourceId: chunk.sourceId,
    sourceName: chunk.sourceName,
    snippet: chunk.content,
    score: Math.round(score * 100) / 100,
  }));
}

async function extractMultimodalWithGemini(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Gemini API key is not configured for multimodal file extraction.');
  }
  const blockType: 'document' | 'image' | 'audio' | 'video' = mimeType.startsWith('image/')
    ? 'image'
    : mimeType.startsWith('audio/')
      ? 'audio'
      : mimeType.startsWith('video/')
        ? 'video'
        : 'document';

  const prompt = `Extract ALL readable text, structured tables, headings, clinical protocols, exercise instructions, rules, numbers, dates, prices, FAQs, and key factual details verbatim from this uploaded file ("${fileName}") so it can be indexed into a clinic knowledge base.
Rules:
- Be thorough and preserve exact terms, numbers, dosages, steps, and bullet points.
- If it is an image/scan/chart, transcribe all visible text AND concisely describe any meaningful visual diagrams or values.
- If it is audio or video, transcribe all spoken content verbatim and note key visual on-screen text.
- Output clean plain text with logical headings and line breaks. Do NOT invent anything not present in the file.`;

  const interaction = await ai.interactions.create({
    model: AI_MODEL,
    input: [
      {
        type: blockType,
        mime_type: mimeType,
        data: buffer.toString('base64'),
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  return (interaction.output_text || '').trim();
}

async function buildSummary(text: string, fallbackName: string): Promise<string> {
  const snippet = text.replace(/\s+/g, ' ').trim();
  if (!snippet) return `Uploaded source: ${fallbackName}`;
  const fallback = snippet.slice(0, 220) + (snippet.length > 220 ? '…' : '');
  const ai = getGeminiClient();
  if (!ai || snippet.length < 180) return fallback;

  try {
    const interaction = await ai.interactions.create({
      model: AI_MODEL,
      input: `Summarize the core topics of this uploaded document ("${fallbackName}") in 1–2 concise sentences (max 240 characters). Plain text only:\n\n${snippet.slice(0, 4500)}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const out = (interaction.output_text || '').trim().slice(0, 260);
    return out || fallback;
  } catch {
    return fallback;
  }
}

export function registerCarePlusRoutes(
  app: Express,
  opts: {
    dataDir: string;
    requireAdminToken: RequestHandler;
  }
): void {
  const { dataDir, requireAdminToken } = opts;
  const storeFile = path.join(dataDir, 'care-plus-store.json');
  const uploadTempDir = path.join(dataDir, 'care-plus-uploads');

  function ensureDirs() {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(uploadTempDir)) fs.mkdirSync(uploadTempDir, { recursive: true });
  }

  function readStore(): CarePlusStore {
    ensureDirs();
    try {
      if (!fs.existsSync(storeFile)) {
        return {
          settings: { ...DEFAULT_CARE_PLUS_SETTINGS },
          sources: [],
          chunks: [],
        };
      }
      const raw = fs.readFileSync(storeFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CarePlusStore>;
      return {
        settings: {
          ...DEFAULT_CARE_PLUS_SETTINGS,
          ...(parsed.settings || {}),
        },
        sources: Array.isArray(parsed.sources) ? parsed.sources : [],
        chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
      };
    } catch {
      return {
        settings: { ...DEFAULT_CARE_PLUS_SETTINGS },
        sources: [],
        chunks: [],
      };
    }
  }

  function writeStore(store: CarePlusStore): void {
    ensureDirs();
    const tmpPath = `${storeFile}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store), 'utf8');
    fs.renameSync(tmpPath, storeFile);
  }

  function sendErr(res: Response, err: unknown, fallback: string): void {
    const raw = err instanceof Error ? err.message : String(err || '');
    const lower = raw.toLowerCase();
    if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
      res.status(503).json({
        error: 'Care+ AI requires a configured Gemini API key in Settings > Secrets.',
      });
      return;
    }
    if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
      res.status(429).json({
        error: 'AI quota/rate limit reached briefly. Please wait a moment and try again.',
      });
      return;
    }
    res.status(500).json({ error: fallback });
  }

  // 1. State Overview (metadata + stats, fast)
  app.get('/api/admin/care-plus/state', requireAdminToken, (_req, res) => {
    const store = readStore();
    res.json({
      settings: store.settings,
      sources: store.sources,
      stats: computeStats(store.sources, store.chunks, store.settings),
    });
  });

  // 2. Get full chunks for a single source (for preview & cloud backup verification)
  app.get('/api/admin/care-plus/sources/:id/content', requireAdminToken, (req, res) => {
    const store = readStore();
    const source = store.sources.find((s) => s.id === req.params.id);
    if (!source) {
      res.status(404).json({ error: 'Trained source not found.' });
      return;
    }
    const chunks = store.chunks
      .filter((c) => c.sourceId === source.id)
      .sort((a, b) => a.index - b.index);
    res.json({ source, chunks, text: chunks.map((c) => c.content).join('\n\n') });
  });

  // 3. Hydrate server store from Firestore cloud backup (zero data loss after fresh publish!)
  app.post('/api/admin/care-plus/hydrate', requireAdminToken, express.json({ limit: '40mb' }), (req, res) => {
    const body = (req.body || {}) as {
      settings?: Partial<CarePlusSettings>;
      sources?: CarePlusSource[];
      chunks?: CarePlusChunk[];
    };
    const store = readStore();

    // Merge settings preferring newer updatedAt
    if (body.settings && typeof body.settings === 'object') {
      const incomingTs = Date.parse(body.settings.updatedAt || '') || 0;
      const currentTs = Date.parse(store.settings.updatedAt || '') || 0;
      if (incomingTs >= currentTs) {
        store.settings = {
          ...DEFAULT_CARE_PLUS_SETTINGS,
          ...store.settings,
          ...body.settings,
        };
      }
    }

    // Merge sources by id preferring newer updatedAt
    const sourceMap = new Map<string, CarePlusSource>();
    for (const s of store.sources) sourceMap.set(s.id, s);
    for (const s of Array.isArray(body.sources) ? body.sources : []) {
      if (!s?.id) continue;
      const prev = sourceMap.get(s.id);
      if (!prev || (Date.parse(s.updatedAt || '') || 0) >= (Date.parse(prev.updatedAt || '') || 0)) {
        sourceMap.set(s.id, s);
      }
    }

    // Merge chunks by id
    const chunkMap = new Map<string, CarePlusChunk>();
    for (const c of store.chunks) chunkMap.set(c.id, c);
    for (const c of Array.isArray(body.chunks) ? body.chunks : []) {
      if (!c?.id || !c.sourceId || typeof c.content !== 'string') continue;
      chunkMap.set(c.id, c);
    }

    store.sources = Array.from(sourceMap.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    store.chunks = Array.from(chunkMap.values()).filter((c) => sourceMap.has(c.sourceId));
    writeStore(store);

    res.json({
      settings: store.settings,
      sources: store.sources,
      stats: computeStats(store.sources, store.chunks, store.settings),
    });
  });

  // 4. Chunked Unlimited-Size File Upload: Init
  app.post('/api/admin/care-plus/upload-init', requireAdminToken, (req, res) => {
    ensureDirs();
    const body = (req.body || {}) as {
      fileName?: unknown;
      mimeType?: unknown;
      fileSize?: unknown;
      totalChunks?: unknown;
      tags?: unknown;
    };
    const fileName = safeFileName(String(body.fileName || 'file'));
    const mimeType = cleanStr(body.mimeType, 120) || 'application/octet-stream';
    const fileSize = Math.max(0, Number(body.fileSize) || 0);
    const totalChunks = Math.max(1, Math.round(Number(body.totalChunks) || 1));
    const tags = Array.isArray(body.tags)
      ? body.tags
          .slice(0, 12)
          .map((t) => cleanStr(t, 40))
          .filter(Boolean)
      : [];

    const uploadId = crypto.randomUUID();
    const partPath = path.join(uploadTempDir, `${uploadId}.part`);
    fs.writeFileSync(partPath, Buffer.alloc(0));

    const authed = req as unknown as { adminSession?: { sub?: string } };
    activeUploads.set(uploadId, {
      uploadId,
      fileName,
      mimeType,
      fileSize,
      totalChunks,
      receivedChunks: 0,
      partPath,
      tags,
      uploadedBy: authed.adminSession?.sub || 'Admin',
      createdAt: Date.now(),
    });

    // Clean stale upload sessions older than 2 hours
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const [id, sess] of activeUploads.entries()) {
      if (sess.createdAt < cutoff) {
        try {
          if (fs.existsSync(sess.partPath)) fs.unlinkSync(sess.partPath);
        } catch {
          // ignore
        }
        activeUploads.delete(id);
      }
    }

    res.json({ uploadId });
  });

  // 5. Chunked Upload: Append Chunk (base64 up to ~3 MB payload per 1.5 MB raw chunk)
  app.post(
    '/api/admin/care-plus/upload-chunk',
    requireAdminToken,
    express.json({ limit: '10mb' }),
    (req, res) => {
      const body = (req.body || {}) as {
        uploadId?: unknown;
        chunkBase64?: unknown;
      };
      const uploadId = cleanStr(body.uploadId, 80);
      const session = activeUploads.get(uploadId);
      if (!session) {
        res.status(404).json({ error: 'Upload session not found or expired.' });
        return;
      }
      const chunkBase64 = typeof body.chunkBase64 === 'string' ? body.chunkBase64 : '';
      if (!chunkBase64) {
        res.status(400).json({ error: 'Empty upload chunk.' });
        return;
      }
      try {
        const buf = Buffer.from(chunkBase64, 'base64');
        fs.appendFileSync(session.partPath, buf);
        session.receivedChunks += 1;
        res.json({ receivedChunks: session.receivedChunks, totalChunks: session.totalChunks });
      } catch (err) {
        sendErr(res, err, 'Failed while saving file chunk.');
      }
    }
  );

  // 6. Chunked Upload: Complete, Extract Any Format, Chunk & Index
  app.post('/api/admin/care-plus/upload-complete', requireAdminToken, async (req, res) => {
    const body = (req.body || {}) as { uploadId?: unknown };
    const uploadId = cleanStr(body.uploadId, 80);
    const session = activeUploads.get(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session not found or expired.' });
      return;
    }
    activeUploads.delete(uploadId);

    try {
      const ext = getFileExt(session.fileName);
      const stat = fs.existsSync(session.partPath) ? fs.statSync(session.partPath) : null;
      const actualSize = stat?.size ?? session.fileSize;
      const fileBuffer = fs.existsSync(session.partPath)
        ? fs.readFileSync(session.partPath)
        : Buffer.alloc(0);

      // Remove temp assembled binary promptly once extracted into knowledge chunks
      try {
        if (fs.existsSync(session.partPath)) fs.unlinkSync(session.partPath);
      } catch {
        // ignore
      }

      const lowerMime = session.mimeType.toLowerCase();
      let extractedText = '';
      let extractionMethod = 'Text Parser';

      const textExts = new Set([
        'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'jsonl', 'xml', 'yaml', 'yml',
        'html', 'htm', 'css', 'js', 'ts', 'tsx', 'jsx', 'py', 'java', 'c', 'cpp', 'cs',
        'sql', 'log', 'ini', 'conf', 'cfg', 'env', 'rtf', 'tex', 'rst', 'svg', 'vtt', 'srt',
      ]);
      const officeZipExts = new Set(['docx', 'xlsx', 'pptx', 'odt', 'epub']);
      const isGeminiMultimodal =
        lowerMime === 'application/pdf' ||
        ext === 'pdf' ||
        lowerMime.startsWith('image/') ||
        lowerMime.startsWith('audio/') ||
        lowerMime.startsWith('video/');

      if (textExts.has(ext) || lowerMime.startsWith('text/') || lowerMime === 'application/json' || lowerMime === 'application/xml') {
        const rawText = fileBuffer.toString('utf8');
        if (ext === 'html' || ext === 'htm' || ext === 'xml' || ext === 'svg') {
          extractedText = stripHtmlLike(rawText);
          extractionMethod = 'HTML/XML Text Parser';
        } else if (ext === 'rtf') {
          extractedText = stripRtf(rawText);
          extractionMethod = 'RTF Text Parser';
        } else {
          extractedText = rawText.trim();
          extractionMethod = 'Full UTF-8 Text Index';
        }
      } else if (officeZipExts.has(ext)) {
        extractedText = extractTextFromZipOfficeFile(fileBuffer, ext);
        extractionMethod = `Office (${ext.toUpperCase()}) XML Extractor`;
        if (!extractedText) {
          extractedText = extractPrintableStrings(fileBuffer);
          extractionMethod = `Office (${ext.toUpperCase()}) Text Scan`;
        }
      } else if (isGeminiMultimodal && actualSize > 0 && actualSize <= MAX_INLINE_MULTIMODAL_BYTES) {
        const effectiveMime =
          ext === 'pdf' && lowerMime === 'application/octet-stream'
            ? 'application/pdf'
            : session.mimeType;
        try {
          extractedText = await extractMultimodalWithGemini(
            fileBuffer,
            effectiveMime,
            session.fileName
          );
          extractionMethod = `Gemini Multimodal (${ext.toUpperCase()}) Extractor`;
        } catch {
          extractedText = extractPrintableStrings(fileBuffer);
          extractionMethod = `Binary Text Scan (${ext.toUpperCase()})`;
        }
      } else {
        extractedText = extractPrintableStrings(fileBuffer);
        extractionMethod =
          actualSize > MAX_INLINE_MULTIMODAL_BYTES
            ? `Large File Stream Scan (${ext.toUpperCase()})`
            : `Universal Text Scan (${ext.toUpperCase()})`;
      }

      if (!extractedText) {
        extractedText = `Uploaded file metadata:\nFile Name: ${session.fileName}\nFormat: ${ext.toUpperCase()} (${session.mimeType})\nSize: ${actualSize} bytes\nNote: This binary file did not contain directly readable plain text (or exceeded inline multimodal OCR size). Upload a companion TXT/PDF/notes summary to train detailed facts from it.`;
        extractionMethod = 'Metadata Indexed';
      }

      const now = new Date().toISOString();
      const sourceId = `cp-${crypto.randomUUID()}`;
      const chunks = splitIntoChunks(sourceId, session.fileName, extractedText, now);
      const summary = await buildSummary(extractedText, session.fileName);

      const source: CarePlusSource = {
        id: sourceId,
        name: session.fileName,
        sourceType: 'file',
        mimeType: session.mimeType,
        fileExt: ext,
        fileSize: actualSize,
        chunkCount: chunks.length,
        wordCount: countWords(extractedText),
        extractionMethod,
        status: 'trained',
        summary,
        tags: session.tags,
        uploadedBy: session.uploadedBy,
        createdAt: now,
        updatedAt: now,
      };

      const store = readStore();
      store.sources = [source, ...store.sources];
      store.chunks = [...store.chunks, ...chunks];
      store.settings = {
        ...store.settings,
        lastTrainedAt: now,
        updatedAt: now,
      };
      writeStore(store);

      res.status(201).json({
        source,
        chunks,
        stats: computeStats(store.sources, store.chunks, store.settings),
      });
    } catch (err) {
      try {
        if (fs.existsSync(session.partPath)) fs.unlinkSync(session.partPath);
      } catch {
        // ignore
      }
      sendErr(res, err, 'Failed to process and train uploaded file.');
    }
  });

  // 7. Add Manual Knowledge Item or Q&A Pair
  app.post('/api/admin/care-plus/manual', requireAdminToken, async (req, res) => {
    const body = (req.body || {}) as {
      title?: unknown;
      content?: unknown;
      question?: unknown;
      answer?: unknown;
      sourceType?: unknown;
      tags?: unknown;
    };
    const isQa = body.sourceType === 'qa';
    const title = isQa
      ? cleanStr(body.question, 220) || cleanStr(body.title, 220)
      : cleanStr(body.title, 180);
    const content = isQa
      ? `Question: ${cleanStr(body.question, 1000)}\nAnswer: ${cleanStr(body.answer, 20000)}`
      : cleanStr(body.content, 200000);

    if (title.length < 2 || content.length < 5) {
      res.status(400).json({ error: 'Please provide a title/question and detailed training content.' });
      return;
    }

    const tags = Array.isArray(body.tags)
      ? body.tags
          .slice(0, 12)
          .map((t) => cleanStr(t, 40))
          .filter(Boolean)
      : [];

    const now = new Date().toISOString();
    const sourceId = `cp-${crypto.randomUUID()}`;
    const chunks = splitIntoChunks(sourceId, title, content, now);
    const summary = await buildSummary(content, title);
    const authed = req as unknown as { adminSession?: { sub?: string } };

    const source: CarePlusSource = {
      id: sourceId,
      name: title,
      sourceType: isQa ? 'qa' : 'manual',
      mimeType: 'text/plain',
      fileExt: isQa ? 'qa' : 'note',
      fileSize: Buffer.byteLength(content, 'utf8'),
      chunkCount: chunks.length,
      wordCount: countWords(content),
      extractionMethod: isQa ? 'Trained Q&A Pair' : 'Manual Knowledge Note',
      status: 'trained',
      summary,
      tags,
      uploadedBy: authed.adminSession?.sub || 'Admin',
      createdAt: now,
      updatedAt: now,
    };

    const store = readStore();
    store.sources = [source, ...store.sources];
    store.chunks = [...store.chunks, ...chunks];
    store.settings = {
      ...store.settings,
      lastTrainedAt: now,
      updatedAt: now,
    };
    writeStore(store);

    res.status(201).json({
      source,
      chunks,
      stats: computeStats(store.sources, store.chunks, store.settings),
    });
  });

  // 8. Update Source Title / Tags / Content (re-chunks cleanly)
  app.put('/api/admin/care-plus/sources/:id', requireAdminToken, async (req, res) => {
    const store = readStore();
    const idx = store.sources.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Trained source not found.' });
      return;
    }
    const existing = store.sources[idx];
    const body = (req.body || {}) as {
      name?: unknown;
      tags?: unknown;
      content?: unknown;
    };
    const now = new Date().toISOString();
    const nextName = cleanStr(body.name, 180) || existing.name;
    const nextTags = Array.isArray(body.tags)
      ? body.tags
          .slice(0, 12)
          .map((t) => cleanStr(t, 40))
          .filter(Boolean)
      : existing.tags;

    let updatedChunks = store.chunks
      .filter((c) => c.sourceId === existing.id)
      .map((c) => ({ ...c, sourceName: nextName }));
    let wordCount = existing.wordCount;
    let fileSize = existing.fileSize;
    let summary = existing.summary;

    if (typeof body.content === 'string' && body.content.trim().length >= 5) {
      const nextContent = body.content.trim().slice(0, 200000);
      updatedChunks = splitIntoChunks(existing.id, nextName, nextContent, now);
      wordCount = countWords(nextContent);
      fileSize = Buffer.byteLength(nextContent, 'utf8');
      summary = await buildSummary(nextContent, nextName);
    }

    const updated: CarePlusSource = {
      ...existing,
      name: nextName,
      tags: nextTags,
      chunkCount: updatedChunks.length,
      wordCount,
      fileSize,
      summary,
      updatedAt: now,
    };

    store.sources[idx] = updated;
    store.chunks = [
      ...store.chunks.filter((c) => c.sourceId !== existing.id),
      ...updatedChunks,
    ];
    store.settings = { ...store.settings, lastTrainedAt: now, updatedAt: now };
    writeStore(store);

    res.json({
      source: updated,
      chunks: updatedChunks,
      stats: computeStats(store.sources, store.chunks, store.settings),
    });
  });

  // 9. Delete Source & All Its Chunks
  app.delete('/api/admin/care-plus/sources/:id', requireAdminToken, (req, res) => {
    const store = readStore();
    store.sources = store.sources.filter((s) => s.id !== req.params.id);
    store.chunks = store.chunks.filter((c) => c.sourceId !== req.params.id);
    store.settings = { ...store.settings, updatedAt: new Date().toISOString() };
    writeStore(store);
    res.json({
      deleted: true,
      stats: computeStats(store.sources, store.chunks, store.settings),
    });
  });

  // 10. Update Bot Settings
  app.put('/api/admin/care-plus/settings', requireAdminToken, (req, res) => {
    const body = (req.body || {}) as Partial<CarePlusSettings>;
    const store = readStore();
    const now = new Date().toISOString();
    const updated: CarePlusSettings = {
      ...store.settings,
      botName: cleanStr(body.botName, 80) || DEFAULT_CARE_PLUS_SETTINGS.botName,
      welcomeMessage:
        cleanStr(body.welcomeMessage, 600) || DEFAULT_CARE_PLUS_SETTINGS.welcomeMessage,
      strictMode: body.strictMode !== false,
      notFoundMessage:
        cleanStr(body.notFoundMessage, 600) || DEFAULT_CARE_PLUS_SETTINGS.notFoundMessage,
      maxContextChunks: Math.min(20, Math.max(3, Math.round(Number(body.maxContextChunks) || 8))),
      updatedAt: now,
    };
    store.settings = updated;
    writeStore(store);
    res.json({ settings: updated });
  });

  // 11. Train / Rebuild Model Index
  app.post('/api/admin/care-plus/train', requireAdminToken, (_req, res) => {
    const store = readStore();
    const now = new Date().toISOString();
    const validSourceIds = new Set(store.sources.map((s) => s.id));
    store.chunks = store.chunks.filter((c) => validSourceIds.has(c.sourceId));

    const counts = new Map<string, number>();
    for (const c of store.chunks) {
      counts.set(c.sourceId, (counts.get(c.sourceId) || 0) + 1);
    }
    store.sources = store.sources.map((s) => ({
      ...s,
      chunkCount: counts.get(s.id) || 0,
      status: 'trained',
      updatedAt: now,
    }));
    store.settings = {
      ...store.settings,
      lastTrainedAt: now,
      updatedAt: now,
    };
    writeStore(store);
    res.json({
      settings: store.settings,
      sources: store.sources,
      stats: computeStats(store.sources, store.chunks, store.settings),
    });
  });

  // 12. Ask Care+ AI Bot (STRICTLY Grounded ONLY in Trained Files & Items)
  app.post(
    '/api/admin/care-plus/ask',
    requireAdminToken,
    express.json({ limit: '25mb' }),
    async (req, res) => {
      const body = (req.body || {}) as {
        question?: unknown;
        history?: { role?: string; text?: string }[];
        fallbackChunks?: CarePlusChunk[];
        fallbackSettings?: Partial<CarePlusSettings>;
      };
      const question = cleanStr(body.question, 2000);
      if (question.length < 2) {
        res.status(400).json({ error: 'Please type a question to analyze.' });
        return;
      }

      const store = readStore();
      const settings: CarePlusSettings = {
        ...store.settings,
        ...(body.fallbackSettings && store.sources.length === 0 ? body.fallbackSettings : {}),
      };
      const corpus =
        store.chunks.length > 0
          ? store.chunks
          : Array.isArray(body.fallbackChunks)
            ? body.fallbackChunks.filter(
                (c) => c && typeof c.content === 'string' && typeof c.sourceName === 'string'
              )
            : [];

      if (corpus.length === 0) {
        res.json({
          answer:
            'No files or training items are trained yet. Please upload your documents or add manual notes under "Upload & Train", then click Train Model.',
          grounded: false,
          citations: [],
        });
        return;
      }

      const maxK = Math.min(20, Math.max(3, settings.maxContextChunks || 8));
      const ranked = rankChunksForQuery(question, corpus, maxK);

      if (ranked.length === 0) {
        res.json({
          answer: settings.notFoundMessage,
          grounded: false,
          citations: [],
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        // Offline extractive fallback directly from matched chunks
        const topSnippets = ranked
          .slice(0, 3)
          .map((r, i) => `${i + 1}. [${r.sourceName}]: ${r.snippet.slice(0, 360)}`)
          .join('\n\n');
        res.json({
          answer: `Relevant excerpts found in your trained files:\n\n${topSnippets}`,
          grounded: true,
          citations: ranked.slice(0, 5),
        });
        return;
      }

      const contextBlock = ranked
        .map(
          (item, i) =>
            `--- EXCERPT ${i + 1} | Source: "${item.sourceName}" ---\n${item.snippet}`
        )
        .join('\n\n');

      const recentHistory = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .map((m) =>
              m?.text
                ? `${m.role === 'assistant' ? 'Bot' : 'Admin'}: ${cleanStr(m.text, 500)}`
                : ''
            )
            .filter(Boolean)
            .join('\n')
        : '';

      const systemInstruction = `You are "${settings.botName}", a strict closed-domain AI knowledge assistant.
CRITICAL RULES (MUST FOLLOW 100%):
1. Answer the user's question USING ONLY the facts explicitly stated inside the TRAINED EXCERPTS provided below.
2. NEVER use outside knowledge, internet assumptions, guesses, or general training data to fill gaps.
3. If the answer (or any specific part of it) is NOT supported by the trained excerpts below, respond clearly with:
   "${settings.notFoundMessage}"
4. Whenever you answer from the excerpts, cite the exact source filename/title in brackets like [filename.pdf] or [Note Title].
5. Be clear, well-structured, accurate, and directly helpful. Respond in the same language the user asked in (English, Tamil, or Hindi).`;

      const prompt = `${recentHistory ? `Recent Conversation:\n${recentHistory}\n\n` : ''}TRAINED EXCERPTS (YOUR ONLY ALLOWED SOURCE OF TRUTH):\n${contextBlock}\n\nUSER QUESTION:\n${question}`;

      try {
        const interaction = await ai.interactions.create({
          model: AI_MODEL,
          input: prompt,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
        });
        const answer = (interaction.output_text || '').trim() || settings.notFoundMessage;
        const notFoundMarker = settings.notFoundMessage.slice(0, 32).toLowerCase();
        const isNotFound =
          answer.toLowerCase().includes(notFoundMarker) ||
          answer.toLowerCase().includes('could not find this information in your trained');

        res.json({
          answer,
          grounded: !isNotFound,
          citations: isNotFound ? [] : ranked.slice(0, 5),
        });
      } catch (err) {
        sendErr(res, err, 'Unable to analyze your trained files right now.');
      }
    }
  );
}
