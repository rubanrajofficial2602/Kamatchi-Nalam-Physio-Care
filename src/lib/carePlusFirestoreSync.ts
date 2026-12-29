import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_CARE_PLUS_SETTINGS,
  type CarePlusChunk,
  type CarePlusSettings,
  type CarePlusSource,
} from '../types/carePlus';

const LOCAL_CARE_PLUS_KEY = 'kn_care_plus_backup_v1';
const CHUNK_BATCH_MAX_BYTES = 240_000; // safely below Firestore 1 MB document limit

export interface CarePlusLocalBackup {
  settings: CarePlusSettings;
  sources: CarePlusSource[];
  chunks: CarePlusChunk[];
}

export function readCarePlusLocalBackup(): CarePlusLocalBackup | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_CARE_PLUS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CarePlusLocalBackup>;
    return {
      settings: {
        ...DEFAULT_CARE_PLUS_SETTINGS,
        ...(parsed.settings || {}),
      },
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
    };
  } catch {
    return null;
  }
}

export function writeCarePlusLocalBackup(data: CarePlusLocalBackup): void {
  if (typeof window === 'undefined') return;
  try {
    // Store metadata + up to ~2.5 MB of chunks locally so localStorage never crashes
    const serialized = JSON.stringify(data);
    if (serialized.length < 3_500_000) {
      window.localStorage.setItem(LOCAL_CARE_PLUS_KEY, serialized);
    } else {
      window.localStorage.setItem(
        LOCAL_CARE_PLUS_KEY,
        JSON.stringify({ settings: data.settings, sources: data.sources, chunks: [] })
      );
    }
  } catch {
    // ignore storage quota errors
  }
}

function splitChunksIntoFirestoreBatches(sourceId: string, chunks: CarePlusChunk[]) {
  const batches: { batchId: string; batchIndex: number; sourceId: string; payload: string; count: number }[] = [];
  let current: CarePlusChunk[] = [];
  let currentSize = 0;
  let batchIndex = 0;

  for (const chunk of chunks) {
    const approxSize = JSON.stringify(chunk).length + 4;
    if (current.length > 0 && currentSize + approxSize > CHUNK_BATCH_MAX_BYTES) {
      batches.push({
        batchId: `${sourceId}__b${String(batchIndex).padStart(3, '0')}`,
        batchIndex,
        sourceId,
        payload: JSON.stringify(current),
        count: current.length,
      });
      batchIndex += 1;
      current = [];
      currentSize = 0;
    }
    current.push(chunk);
    currentSize += approxSize;
  }

  if (current.length > 0) {
    batches.push({
      batchId: `${sourceId}__b${String(batchIndex).padStart(3, '0')}`,
      batchIndex,
      sourceId,
      payload: JSON.stringify(current),
      count: current.length,
    });
  }
  return batches;
}

export async function cloudLoadCarePlusData(): Promise<CarePlusLocalBackup> {
  let settings: CarePlusSettings = { ...DEFAULT_CARE_PLUS_SETTINGS };
  try {
    const sSnap = await getDoc(doc(db, 'carePlusSettings', 'main'));
    if (sSnap.exists()) {
      const d = sSnap.data() as Record<string, unknown>;
      settings = {
        botName: String(d.botName || DEFAULT_CARE_PLUS_SETTINGS.botName),
        welcomeMessage: String(d.welcomeMessage || DEFAULT_CARE_PLUS_SETTINGS.welcomeMessage),
        strictMode: d.strictMode !== false,
        notFoundMessage: String(d.notFoundMessage || DEFAULT_CARE_PLUS_SETTINGS.notFoundMessage),
        maxContextChunks: Number(d.maxContextChunks) || 8,
        lastTrainedAt: String(d.lastTrainedAt || ''),
        updatedAt: String(d.recordUpdatedAt || DEFAULT_CARE_PLUS_SETTINGS.updatedAt),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'carePlusSettings/main');
  }

  const sources: CarePlusSource[] = [];
  try {
    const srcSnap = await getDocs(query(collection(db, 'carePlusSources'), limit(500)));
    for (const d of srcSnap.docs) {
      const x = d.data() as Record<string, unknown>;
      sources.push({
        id: String(x.id || d.id),
        name: String(x.name || 'Untitled'),
        sourceType:
          x.sourceType === 'manual' || x.sourceType === 'qa' ? x.sourceType : 'file',
        mimeType: String(x.mimeType || 'application/octet-stream'),
        fileExt: String(x.fileExt || 'bin'),
        fileSize: Number(x.fileSize) || 0,
        chunkCount: Number(x.chunkCount) || 0,
        wordCount: Number(x.wordCount) || 0,
        extractionMethod: String(x.extractionMethod || ''),
        status: x.status === 'error' || x.status === 'processing' ? x.status : 'trained',
        summary: String(x.summary || ''),
        tags: Array.isArray(x.tags) ? x.tags.map((t) => String(t)) : [],
        uploadedBy: String(x.uploadedBy || 'Admin'),
        createdAt: String(x.recordCreatedAt || ''),
        updatedAt: String(x.recordUpdatedAt || ''),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'carePlusSources');
  }

  const chunks: CarePlusChunk[] = [];
  try {
    const cSnap = await getDocs(query(collection(db, 'carePlusChunks'), limit(1000)));
    for (const d of cSnap.docs) {
      const x = d.data() as Record<string, unknown>;
      if (typeof x.chunksJson === 'string') {
        try {
          const parsed = JSON.parse(x.chunksJson) as CarePlusChunk[];
          if (Array.isArray(parsed)) chunks.push(...parsed);
        } catch {
          // skip corrupt batch
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'carePlusChunks');
  }

  return { settings, sources, chunks };
}

export async function cloudSaveCarePlusSettings(settings: CarePlusSettings): Promise<void> {
  const ref = doc(db, 'carePlusSettings', 'main');
  const payload = {
    botName: String(settings.botName || 'Care+ AI Bot').slice(0, 80),
    welcomeMessage: String(settings.welcomeMessage || '').slice(0, 600),
    strictMode: settings.strictMode !== false,
    notFoundMessage: String(settings.notFoundMessage || '').slice(0, 600),
    maxContextChunks: Math.min(20, Math.max(3, Number(settings.maxContextChunks) || 8)),
    lastTrainedAt: String(settings.lastTrainedAt || '').slice(0, 64),
    recordUpdatedAt: String(settings.updatedAt || new Date().toISOString()).slice(0, 64),
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'carePlusSettings/main');
  }
}

export async function cloudSaveCarePlusSource(
  source: CarePlusSource,
  chunks: CarePlusChunk[]
): Promise<void> {
  const srcRef = doc(db, 'carePlusSources', source.id);
  const srcPayload = {
    id: source.id,
    name: String(source.name || 'Untitled').slice(0, 180),
    sourceType: source.sourceType,
    mimeType: String(source.mimeType || 'application/octet-stream').slice(0, 120),
    fileExt: String(source.fileExt || 'bin').slice(0, 16),
    fileSize: Math.max(0, Number(source.fileSize) || 0),
    chunkCount: Math.max(0, Number(source.chunkCount) || chunks.length),
    wordCount: Math.max(0, Number(source.wordCount) || 0),
    extractionMethod: String(source.extractionMethod || '').slice(0, 100),
    status: source.status,
    summary: String(source.summary || '').slice(0, 400),
    tags: (source.tags || []).slice(0, 12).map((t) => String(t).slice(0, 40)),
    uploadedBy: String(source.uploadedBy || 'Admin').slice(0, 100),
    recordCreatedAt: String(source.createdAt || new Date().toISOString()).slice(0, 64),
    recordUpdatedAt: String(source.updatedAt || new Date().toISOString()).slice(0, 64),
  };

  try {
    const snap = await getDoc(srcRef);
    if (snap.exists()) {
      await updateDoc(srcRef, { ...srcPayload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(srcRef, {
        ...srcPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `carePlusSources/${source.id}`);
  }

  // Replace existing chunk batches cleanly so edited sources never leave orphan chunks
  try {
    const existingBatches = await getDocs(
      query(collection(db, 'carePlusChunks'), where('sourceId', '==', source.id))
    );
    const nextBatches = splitChunksIntoFirestoreBatches(source.id, chunks);
    const nextIds = new Set(nextBatches.map((b) => b.batchId));

    for (const d of existingBatches.docs) {
      if (!nextIds.has(d.id)) {
        await deleteDoc(d.ref).catch(() => undefined);
      }
    }

    for (const batch of nextBatches) {
      const bRef = doc(db, 'carePlusChunks', batch.batchId);
      const bPayload = {
        id: batch.batchId,
        sourceId: batch.sourceId,
        batchIndex: batch.batchIndex,
        chunkCount: batch.count,
        chunksJson: batch.payload,
        recordUpdatedAt: String(source.updatedAt || new Date().toISOString()).slice(0, 64),
      };
      const existing = await getDoc(bRef);
      if (existing.exists()) {
        await updateDoc(bRef, { ...bPayload, updatedAt: serverTimestamp() });
      } else {
        await setDoc(bRef, {
          ...bPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `carePlusChunks/${source.id}`);
  }
}

export async function cloudDeleteCarePlusSource(sourceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'carePlusSources', sourceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `carePlusSources/${sourceId}`);
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'carePlusChunks'), where('sourceId', '==', sourceId))
    );
    for (const d of snap.docs) {
      await deleteDoc(d.ref).catch(() => undefined);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `carePlusChunks/${sourceId}`);
  }
}
