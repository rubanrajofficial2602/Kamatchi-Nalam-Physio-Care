import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Edit3,
  Eye,
  FileText,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { canSyncWithFirestore } from '../lib/clinicFirestoreSync';
import {
  cloudDeleteCarePlusSource,
  cloudLoadCarePlusData,
  cloudSaveCarePlusSettings,
  cloudSaveCarePlusSource,
  readCarePlusLocalBackup,
  writeCarePlusLocalBackup,
} from '../lib/carePlusFirestoreSync';
import {
  DEFAULT_CARE_PLUS_SETTINGS,
  type CarePlusChatMessage,
  type CarePlusChunk,
  type CarePlusSettings,
  type CarePlusSource,
  type CarePlusStats,
} from '../types/carePlus';

interface AdminCarePlusTabProps {
  adminToken: string;
}

type SubTab = 'chat' | 'train' | 'library' | 'settings';

interface UploadQueueItem {
  localId: string;
  name: string;
  size: number;
  progress: number;
  stage: 'uploading' | 'processing' | 'syncing' | 'done' | 'error';
  message?: string;
}

const UPLOAD_CHUNK_BYTES = 1024 * 1024; // 1 MB raw slices => unlimited file size over standard HTTP

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function AdminCarePlusTab({ adminToken }: AdminCarePlusTabProps) {
  const { isAdmin, user } = useFirebase();
  const cloudReady = canSyncWithFirestore(isAdmin);

  const [subTab, setSubTab] = useState<SubTab>('chat');
  const [settings, setSettings] = useState<CarePlusSettings>(DEFAULT_CARE_PLUS_SETTINGS);
  const [sources, setSources] = useState<CarePlusSource[]>([]);
  const [cachedChunks, setCachedChunks] = useState<CarePlusChunk[]>([]);
  const [stats, setStats] = useState<CarePlusStats>({
    totalSources: 0,
    fileSources: 0,
    manualSources: 0,
    totalChunks: 0,
    totalWords: 0,
    totalBytes: 0,
    lastTrainedAt: '',
  });
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Upload queue
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [uploadTags, setUploadTags] = useState('');

  // Manual training item / Q&A
  const [manualMode, setManualMode] = useState<'manual' | 'qa'>('manual');
  const [manualTitle, setManualTitle] = useState('');
  const [manualContent, setManualContent] = useState('');
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaAnswer, setQaAnswer] = useState('');
  const [manualTags, setManualTags] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  // Library state
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryType, setLibraryType] = useState<'all' | 'file' | 'manual' | 'qa'>('all');
  const [previewItem, setPreviewItem] = useState<{ source: CarePlusSource; text: string } | null>(
    null
  );
  const [editingSource, setEditingSource] = useState<{
    source: CarePlusSource;
    name: string;
    tags: string;
    content: string;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<CarePlusSource | null>(null);

  // Chat state
  const [messages, setMessages] = useState<CarePlusChatMessage[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [asking, setAsking] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Settings draft
  const [settingsDraft, setSettingsDraft] = useState<CarePlusSettings>(DEFAULT_CARE_PLUS_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const syncAll = useCallback(async () => {
    setLoading(true);
    try {
      const local = readCarePlusLocalBackup();
      let cloudData = local;

      if (cloudReady) {
        try {
          cloudData = await cloudLoadCarePlusData();
        } catch {
          cloudData = local;
        }
      }

      if (cloudData && (cloudData.sources.length > 0 || cloudData.chunks.length > 0)) {
        setCachedChunks(cloudData.chunks);
        writeCarePlusLocalBackup(cloudData);
        // Hydrate server store so fresh publishes recover 100% of trained data immediately
        const hydRes = await fetch('/api/admin/care-plus/hydrate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify(cloudData),
        });
        if (hydRes.ok) {
          const data = (await hydRes.json()) as {
            settings: CarePlusSettings;
            sources: CarePlusSource[];
            stats: CarePlusStats;
          };
          setSettings(data.settings);
          setSettingsDraft(data.settings);
          setSources(data.sources);
          setStats(data.stats);
          return;
        }
      }

      const res = await fetch('/api/admin/care-plus/state', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          settings: CarePlusSettings;
          sources: CarePlusSource[];
          stats: CarePlusStats;
        };
        setSettings(data.settings);
        setSettingsDraft(data.settings);
        setSources(data.sources);
        setStats(data.stats);
      }
    } catch {
      notify('err', 'Could not load Care+ AI Bot workspace.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, cloudReady, notify]);

  useEffect(() => {
    void syncAll();
  }, [syncAll]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, asking]);

  const parseTags = (raw: string): string[] =>
    raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);

  const persistLocalMirror = useCallback(
    (nextSettings: CarePlusSettings, nextSources: CarePlusSource[], nextChunks: CarePlusChunk[]) => {
      writeCarePlusLocalBackup({
        settings: nextSettings,
        sources: nextSources,
        chunks: nextChunks,
      });
    },
    []
  );

  // Unlimited-size multi-file chunked upload handler
  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const tags = parseTags(uploadTags);
    const queued: UploadQueueItem[] = files.map((file) => ({
      localId: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      size: file.size,
      progress: 0,
      stage: 'uploading',
    }));
    setUploadQueue((prev) => [...queued, ...prev].slice(0, 40));

    let trainedCount = 0;

    for (let idx = 0; idx < files.length; idx += 1) {
      const file = files[idx];
      const item = queued[idx];
      const patchItem = (patch: Partial<UploadQueueItem>) => {
        setUploadQueue((prev) =>
          prev.map((q) => (q.localId === item.localId ? { ...q, ...patch } : q))
        );
      };

      try {
        const totalChunks = Math.max(1, Math.ceil(file.size / UPLOAD_CHUNK_BYTES));
        const initRes = await fetch('/api/admin/care-plus/upload-init', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            fileSize: file.size,
            totalChunks,
            tags,
          }),
        });
        const initData = (await initRes.json()) as { uploadId?: string; error?: string };
        if (!initRes.ok || !initData.uploadId) {
          throw new Error(initData.error || 'Could not start upload.');
        }

        const uploadId = initData.uploadId;
        if (file.size === 0) {
          patchItem({ progress: 70 });
        } else {
          for (let c = 0; c < totalChunks; c += 1) {
            const start = c * UPLOAD_CHUNK_BYTES;
            const end = Math.min(file.size, start + UPLOAD_CHUNK_BYTES);
            const sliceBuf = await file.slice(start, end).arrayBuffer();
            const chunkBase64 = arrayBufferToBase64(sliceBuf);
            const chunkRes = await fetch('/api/admin/care-plus/upload-chunk', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ uploadId, chunkBase64 }),
            });
            if (!chunkRes.ok) {
              const errData = (await chunkRes.json().catch(() => ({}))) as { error?: string };
              throw new Error(errData.error || `Failed on chunk ${c + 1}/${totalChunks}`);
            }
            patchItem({ progress: Math.round(((c + 1) / totalChunks) * 75) });
          }
        }

        patchItem({ stage: 'processing', progress: 85 });
        const doneRes = await fetch('/api/admin/care-plus/upload-complete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ uploadId }),
        });
        const doneData = (await doneRes.json()) as {
          source?: CarePlusSource;
          chunks?: CarePlusChunk[];
          stats?: CarePlusStats;
          error?: string;
        };
        if (!doneRes.ok || !doneData.source) {
          throw new Error(doneData.error || 'Failed to extract & train file.');
        }

        const newSource = doneData.source;
        const newChunks = doneData.chunks || [];

        patchItem({ stage: 'syncing', progress: 94 });
        if (cloudReady) {
          await cloudSaveCarePlusSource(newSource, newChunks).catch(() => undefined);
        }

        setSources((prev) => {
          const next = [newSource, ...prev];
          setCachedChunks((prevChunks) => {
            const mergedChunks = [...prevChunks, ...newChunks];
            persistLocalMirror(settings, next, mergedChunks);
            return mergedChunks;
          });
          return next;
        });
        if (doneData.stats) setStats(doneData.stats);

        trainedCount += 1;
        patchItem({
          stage: 'done',
          progress: 100,
          message: `${newSource.chunkCount} chunks · ${newSource.wordCount.toLocaleString()} words (${newSource.extractionMethod})`,
        });
      } catch (err) {
        patchItem({
          stage: 'error',
          progress: 100,
          message: err instanceof Error ? err.message : 'Upload failed.',
        });
      }
    }

    if (trainedCount > 0) {
      if (cloudReady) {
        const nextSettings = {
          ...settings,
          lastTrainedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        setSettings(nextSettings);
        setSettingsDraft(nextSettings);
        void cloudSaveCarePlusSettings(nextSettings).catch(() => undefined);
      }
      notify(
        'ok',
        `Trained ${trainedCount} file(s) into Care+ AI Bot${cloudReady ? ' & mirrored to Cloud Firestore' : ''}.`
      );
    }
  };

  const handleAddManualItem = async (e: FormEvent) => {
    e.preventDefault();
    setSavingManual(true);
    try {
      const payload =
        manualMode === 'qa'
          ? {
              sourceType: 'qa',
              question: qaQuestion,
              answer: qaAnswer,
              tags: parseTags(manualTags),
            }
          : {
              sourceType: 'manual',
              title: manualTitle,
              content: manualContent,
              tags: parseTags(manualTags),
            };
      const res = await fetch('/api/admin/care-plus/manual', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        source?: CarePlusSource;
        chunks?: CarePlusChunk[];
        stats?: CarePlusStats;
        error?: string;
      };
      if (!res.ok || !data.source) {
        notify('err', data.error || 'Could not save training item.');
        return;
      }

      const newSource = data.source;
      const newChunks = data.chunks || [];
      if (cloudReady) {
        await cloudSaveCarePlusSource(newSource, newChunks).catch(() => undefined);
      }

      setSources((prev) => {
        const next = [newSource, ...prev];
        setCachedChunks((prevChunks) => {
          const mergedChunks = [...prevChunks, ...newChunks];
          persistLocalMirror(settings, next, mergedChunks);
          return mergedChunks;
        });
        return next;
      });
      if (data.stats) setStats(data.stats);
      setManualTitle('');
      setManualContent('');
      setQaQuestion('');
      setQaAnswer('');
      setManualTags('');
      notify('ok', `Trained "${newSource.name}" (${newSource.chunkCount} chunk(s)).`);
    } catch {
      notify('err', 'Network error saving training item.');
    } finally {
      setSavingManual(false);
    }
  };

  const handleTrainRebuild = async () => {
    setTraining(true);
    try {
      const res = await fetch('/api/admin/care-plus/train', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        settings?: CarePlusSettings;
        sources?: CarePlusSource[];
        stats?: CarePlusStats;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        notify('err', data.error || 'Training rebuild failed.');
        return;
      }
      setSettings(data.settings);
      setSettingsDraft(data.settings);
      if (data.sources) setSources(data.sources);
      if (data.stats) setStats(data.stats);

      if (cloudReady) {
        await cloudSaveCarePlusSettings(data.settings).catch(() => undefined);
      }
      persistLocalMirror(data.settings, data.sources || sources, cachedChunks);
      notify(
        'ok',
        `Care+ Model re-trained across ${data.stats?.totalSources || sources.length} sources & ${data.stats?.totalChunks || stats.totalChunks} chunks.`
      );
    } catch {
      notify('err', 'Network error rebuilding model.');
    } finally {
      setTraining(false);
    }
  };

  const handlePreviewSource = async (source: CarePlusSource) => {
    try {
      const res = await fetch(`/api/admin/care-plus/sources/${source.id}/content`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        setPreviewItem({ source, text: data.text || '(No extracted text)' });
        return;
      }
    } catch {
      // fall back to cached chunks
    }
    const localText = cachedChunks
      .filter((c) => c.sourceId === source.id)
      .sort((a, b) => a.index - b.index)
      .map((c) => c.content)
      .join('\n\n');
    setPreviewItem({ source, text: localText || source.summary });
  };

  const handleOpenEdit = async (source: CarePlusSource) => {
    let text = '';
    try {
      const res = await fetch(`/api/admin/care-plus/sources/${source.id}/content`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        text = data.text || '';
      }
    } catch {
      text = cachedChunks
        .filter((c) => c.sourceId === source.id)
        .sort((a, b) => a.index - b.index)
        .map((c) => c.content)
        .join('\n\n');
    }
    setEditingSource({
      source,
      name: source.name,
      tags: (source.tags || []).join(', '),
      content: text,
    });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSource) return;
    try {
      const res = await fetch(`/api/admin/care-plus/sources/${editingSource.source.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: editingSource.name,
          tags: parseTags(editingSource.tags),
          content: editingSource.content,
        }),
      });
      const data = (await res.json()) as {
        source?: CarePlusSource;
        chunks?: CarePlusChunk[];
        stats?: CarePlusStats;
        error?: string;
      };
      if (!res.ok || !data.source) {
        notify('err', data.error || 'Could not update source.');
        return;
      }
      const updated = data.source;
      const newChunks = data.chunks || [];
      if (cloudReady) {
        await cloudSaveCarePlusSource(updated, newChunks).catch(() => undefined);
      }
      setSources((prev) => {
        const next = prev.map((s) => (s.id === updated.id ? updated : s));
        setCachedChunks((prevChunks) => {
          const merged = [
            ...prevChunks.filter((c) => c.sourceId !== updated.id),
            ...newChunks,
          ];
          persistLocalMirror(settings, next, merged);
          return merged;
        });
        return next;
      });
      if (data.stats) setStats(data.stats);
      setEditingSource(null);
      notify('ok', `Updated and re-trained "${updated.name}".`);
    } catch {
      notify('err', 'Network error updating source.');
    }
  };

  const handleDeleteSource = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    try {
      const res = await fetch(`/api/admin/care-plus/sources/${target.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        notify('err', 'Could not delete source.');
        return;
      }
      const data = (await res.json()) as { stats?: CarePlusStats };
      if (cloudReady) {
        await cloudDeleteCarePlusSource(target.id).catch(() => undefined);
      }
      setSources((prev) => {
        const next = prev.filter((s) => s.id !== target.id);
        setCachedChunks((prevChunks) => {
          const nextChunks = prevChunks.filter((c) => c.sourceId !== target.id);
          persistLocalMirror(settings, next, nextChunks);
          return nextChunks;
        });
        return next;
      });
      if (data.stats) setStats(data.stats);
      setConfirmDelete(null);
      notify('ok', `Removed "${target.name}" from Care+ trained library.`);
    } catch {
      notify('err', 'Network error deleting source.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/care-plus/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(settingsDraft),
      });
      const data = (await res.json()) as { settings?: CarePlusSettings; error?: string };
      if (!res.ok || !data.settings) {
        notify('err', data.error || 'Could not save Care+ settings.');
        return;
      }
      setSettings(data.settings);
      setSettingsDraft(data.settings);
      if (cloudReady) {
        await cloudSaveCarePlusSettings(data.settings).catch(() => undefined);
      }
      persistLocalMirror(data.settings, sources, cachedChunks);
      notify('ok', 'Care+ AI Bot settings saved.');
    } catch {
      notify('err', 'Network error saving settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAsk = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? questionInput).trim();
    if (q.length < 2 || asking) return;
    setQuestionInput('');
    const userMsg: CarePlusChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
      citations: [],
      grounded: true,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setAsking(true);

    try {
      const res = await fetch('/api/admin/care-plus/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          question: q,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          fallbackChunks: cachedChunks.length <= 1200 ? cachedChunks : cachedChunks.slice(0, 1200),
          fallbackSettings: settings,
        }),
      });
      const data = (await res.json()) as {
        answer?: string;
        grounded?: boolean;
        citations?: CarePlusChatMessage['citations'];
        error?: string;
      };
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.error || 'Unable to reach Care+ AI Bot right now.',
            citations: [],
            grounded: false,
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer || settings.notFoundMessage,
          citations: data.citations || [],
          grounded: Boolean(data.grounded),
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: 'Network error analyzing your trained files. Please try again.',
          citations: [],
          grounded: false,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const filteredSources = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return sources.filter((s) => {
      if (libraryType !== 'all' && s.sourceType !== libraryType) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.fileExt.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        (s.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [sources, libraryQuery, libraryType]);

  const starterPrompts = useMemo(() => {
    if (sources.length === 0) return [];
    const sample = sources.slice(0, 3);
    return sample.map((s) => `Summarize the key facts from "${s.name}"`);
  }, [sources]);

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 border text-xs font-medium flex items-center gap-2 ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-9 h-9 rounded-xl bg-[#23084E] text-white flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#23084E]">
                {settings.botName} · Custom Training Studio
              </h2>
              <p className="text-xs text-[#4D3F68]">
                Upload unlimited files of any format &amp; size to train your bot. Answers are strictly restricted to your trained files and items.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void syncAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#5B21B6] ${loading ? 'animate-spin' : ''}`} />
            Sync Cloud
          </button>
          <button
            type="button"
            onClick={() => void handleTrainRebuild()}
            disabled={training || sources.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-50 text-white text-xs font-semibold"
          >
            <Sparkles className={`w-3.5 h-3.5 ${training ? 'animate-pulse' : ''}`} />
            {training ? 'Training Model...' : 'Train / Rebuild Model'}
          </button>
        </div>
      </div>

      {/* Cloud Persistence Notice */}
      <div
        className={`rounded-xl px-4 py-2.5 border text-xs flex flex-wrap items-center justify-between gap-2 ${
          cloudReady
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
            : 'bg-amber-50 border-amber-200 text-amber-900'
        }`}
      >
        <div className="flex items-center gap-2">
          <Cloud className="w-4 h-4 shrink-0" />
          <span>
            {cloudReady
              ? `Connected to Cloud Firestore (${user?.email || 'Admin'}) — all trained files, notes, and Q&A items persist automatically across publishes with zero data loss.`
              : 'Local session only right now. Connect your Admin Google Account in the top bar so all Care+ trained data syncs permanently to Cloud Firestore before publishing.'}
          </span>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="text-[11px] font-medium text-[#4D3F68]">Trained Sources</div>
          <div className="font-mono text-2xl font-bold text-[#23084E] mt-1 tabular-nums">
            {stats.totalSources}
          </div>
          <div className="text-[11px] text-[#6B5A87] mt-0.5">
            {stats.fileSources} files · {stats.manualSources} notes/Q&amp;A
          </div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="text-[11px] font-medium text-[#4D3F68]">Indexed Knowledge Chunks</div>
          <div className="font-mono text-2xl font-bold text-[#5B21B6] mt-1 tabular-nums">
            {stats.totalChunks.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#6B5A87] mt-0.5">Searchable BM25 index</div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="text-[11px] font-medium text-[#4D3F68]">Trained Words</div>
          <div className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {stats.totalWords.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#6B5A87] mt-0.5">{formatBytes(stats.totalBytes)} processed</div>
        </div>

        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="text-[11px] font-medium text-[#4D3F68]">Answer Mode</div>
          <div className="font-display text-lg font-bold text-[#23084E] mt-1">
            Trained Only
          </div>
          <div className="text-[11px] text-[#6B5A87] mt-0.5 truncate">
            {stats.lastTrainedAt
              ? `Trained ${new Date(stats.lastTrainedAt).toLocaleDateString('en-IN')}`
              : 'Ready to train'}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-2xl p-1.5">
        {(
          [
            ['chat', 'Ask Care+ Bot', MessageSquare],
            ['train', 'Upload & Train', Upload],
            ['library', `Trained Library (${sources.length})`, Database],
            ['settings', 'Bot Settings', Settings2],
          ] as [SubTab, string, typeof MessageSquare][]
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
              subTab === id
                ? 'bg-[#23084E] text-white'
                : 'text-[#4D3F68] hover:text-[#23084E]'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: Ask Care+ Bot (Strictly Grounded Q&A) */}
      {subTab === 'chat' && (
        <div className="bg-white border border-[#E5DDF5] rounded-2xl overflow-hidden flex flex-col min-h-[540px]">
          <div className="px-5 py-3.5 bg-[#FAF8FF] border-b border-[#E5DDF5] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Strict Grounded Mode
              </span>
              <span className="text-[#4D3F68]">
                Analyzes only your {stats.totalSources} trained source(s) &amp; {stats.totalChunks} chunk(s)
              </span>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                className="text-xs font-semibold text-[#5B21B6] hover:underline"
              >
                Clear Chat
              </button>
            )}
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[520px]">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-[#F3EEFC] text-[#5B21B6] flex items-center justify-center">
                  <Bot className="w-7 h-7" />
                </div>
                <div className="max-w-md space-y-1.5">
                  <h3 className="font-display text-base font-bold text-[#23084E]">
                    Ask {settings.botName}
                  </h3>
                  <p className="text-xs text-[#4D3F68] leading-relaxed">
                    {settings.welcomeMessage}
                  </p>
                </div>

                {sources.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setSubTab('train')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                  >
                    <Upload className="w-4 h-4" />
                    Upload Files to Train Care+
                  </button>
                ) : (
                  <div className="flex flex-wrap justify-center gap-2 max-w-xl">
                    {starterPrompts.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => void handleAsk(p)}
                        className="px-3 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-medium text-[#23084E]"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed space-y-2.5 ${
                      msg.role === 'user'
                        ? 'bg-[#23084E] text-white'
                        : msg.grounded
                          ? 'bg-[#FAF8FF] border border-[#E5DDF5] text-[#170F26]'
                          : 'bg-amber-50 border border-amber-200 text-amber-950'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{msg.text}</div>

                    {msg.role === 'assistant' && (
                      <div className="pt-2 border-t border-[#E5DDF5]/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {msg.grounded && msg.citations.length > 0 ? (
                            <>
                              <span className="text-[10px] font-bold text-[#5B21B6] uppercase tracking-wide">
                                Sources:
                              </span>
                              {Array.from(
                                new Map(msg.citations.map((c) => [c.sourceId, c])).values()
                              ).map((c) => (
                                <button
                                  key={c.sourceId}
                                  type="button"
                                  onClick={() => {
                                    const found = sources.find((s) => s.id === c.sourceId);
                                    if (found) void handlePreviewSource(found);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] font-semibold text-[#23084E]"
                                >
                                  <FileText className="w-3 h-3 text-[#5B21B6]" />
                                  {c.sourceName}
                                </button>
                              ))}
                            </>
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-800">
                              Not found in trained files — zero outside guessing applied.
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(msg.text);
                            notify('ok', 'Answer copied.');
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#5B21B6] hover:underline"
                        >
                          <Copy className="w-3 h-3" />
                          Copy
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {asking && (
              <div className="flex justify-start">
                <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-2xl px-4 py-3 text-xs text-[#5B21B6] font-medium flex items-center gap-2">
                  <Sparkles className="w-4 h-4 animate-pulse" />
                  <span>Analyzing trained files &amp; verifying citations...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk();
            }}
            className="p-4 border-t border-[#E5DDF5] bg-white flex gap-2"
          >
            <input
              type="text"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              placeholder="Ask any question or doubt from your uploaded files & trained items..."
              className="flex-1 px-4 py-2.5 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
            />
            <button
              type="submit"
              disabled={asking || questionInput.trim().length < 2}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-50 text-white text-xs font-semibold"
            >
              <Send className="w-4 h-4" />
              Ask
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: Upload Unlimited Files & Add Manual Training Items */}
      {subTab === 'train' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Multi-file Unlimited Uploader */}
          <div className="xl:col-span-7 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Upload Any Files (Unlimited Count &amp; Chunked Any Size)
              </h3>
              <p className="text-xs text-[#4D3F68] mt-0.5">
                Supports PDF, DOCX, XLSX, PPTX, TXT, MD, CSV, JSON, XML, HTML, RTF, images (PNG/JPG/WEBP), audio, video, code, and any other format via automatic chunked upload &amp; extraction.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Optional Tags for Uploaded Batch (comma-separated)
              </label>
              <input
                type="text"
                value={uploadTags}
                onChange={(e) => setUploadTags(e.target.value)}
                placeholder="e.g. Protocols, Fees, Spine Rehab, SOP"
                className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer.files?.length) {
                  void handleFilesSelected(e.dataTransfer.files);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-colors ${
                dragging
                  ? 'border-[#5B21B6] bg-[#F3EEFC]'
                  : 'border-[#D4C5EE] bg-[#FAF8FF] hover:border-[#5B21B6]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="*/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <Upload className="w-9 h-9 text-[#5B21B6] mx-auto mb-3" />
              <div className="font-display text-sm font-bold text-[#23084E]">
                Drop multiple files here or click to browse
              </div>
              <div className="text-[11px] text-[#4D3F68] mt-1">
                No file count limit · Chunked streaming upload handles any file size · Auto-extracts &amp; trains immediately
              </div>
            </div>

            {uploadQueue.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#23084E]">
                  <span>Upload &amp; Training Progress ({uploadQueue.length})</span>
                  <button
                    type="button"
                    onClick={() => setUploadQueue([])}
                    className="text-[11px] text-[#5B21B6] hover:underline"
                  >
                    Clear List
                  </button>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {uploadQueue.map((item) => (
                    <div
                      key={item.localId}
                      className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#23084E] truncate">{item.name}</span>
                        <span className="font-mono text-[10px] text-[#4D3F68] whitespace-nowrap">
                          {formatBytes(item.size)} ·{' '}
                          <span
                            className={
                              item.stage === 'done'
                                ? 'text-emerald-700 font-bold'
                                : item.stage === 'error'
                                  ? 'text-red-700 font-bold'
                                  : 'text-[#5B21B6] font-bold'
                            }
                          >
                            {item.stage.toUpperCase()}
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 bg-[#E5DDF5] rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            item.stage === 'done'
                              ? 'bg-emerald-600'
                              : item.stage === 'error'
                                ? 'bg-red-600'
                                : 'bg-[#5B21B6]'
                          }`}
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                      {item.message && (
                        <div
                          className={`text-[11px] ${
                            item.stage === 'error' ? 'text-red-700' : 'text-[#4D3F68]'
                          }`}
                        >
                          {item.message}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Manual Knowledge Note / Q&A Pair Form */}
          <form
            onSubmit={(e) => void handleAddManualItem(e)}
            className="xl:col-span-5 bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-3.5 text-xs"
          >
            <div>
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Add Direct Training Item
              </h3>
              <p className="text-[11px] text-[#4D3F68] mt-0.5">
                Train Care+ directly with clinic SOPs, protocols, notes, or exact Q&amp;A pairs.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl">
              <button
                type="button"
                onClick={() => setManualMode('manual')}
                className={`py-2 rounded-lg font-semibold ${
                  manualMode === 'manual' ? 'bg-[#5B21B6] text-white' : 'text-[#4D3F68]'
                }`}
              >
                Knowledge Note
              </button>
              <button
                type="button"
                onClick={() => setManualMode('qa')}
                className={`py-2 rounded-lg font-semibold ${
                  manualMode === 'qa' ? 'bg-[#5B21B6] text-white' : 'text-[#4D3F68]'
                }`}
              >
                Exact Q&amp;A Pair
              </button>
            </div>

            {manualMode === 'manual' ? (
              <>
                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">Title *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={180}
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="e.g. Post-Fracture Protocol & Timings"
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">
                    Training Content *
                  </label>
                  <textarea
                    required
                    minLength={5}
                    rows={7}
                    value={manualContent}
                    onChange={(e) => setManualContent(e.target.value)}
                    placeholder="Paste guidelines, policies, treatments, fees, exercises, or any reference text..."
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">Question *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={220}
                    value={qaQuestion}
                    onChange={(e) => setQaQuestion(e.target.value)}
                    placeholder="e.g. What are the fees for home visit physiotherapy?"
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">
                    Trained Answer *
                  </label>
                  <textarea
                    required
                    minLength={5}
                    rows={6}
                    value={qaAnswer}
                    onChange={(e) => setQaAnswer(e.target.value)}
                    placeholder="Enter the exact official answer Care+ should return..."
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block font-semibold text-[#23084E] mb-1">Tags (optional)</label>
              <input
                type="text"
                value={manualTags}
                onChange={(e) => setManualTags(e.target.value)}
                placeholder="e.g. Billing, Guidelines, FAQ"
                className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={savingManual}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#23084E] hover:bg-[#5B21B6] disabled:opacity-60 text-white font-semibold"
            >
              <Plus className="w-4 h-4" />
              {savingManual ? 'Training Item...' : 'Add & Train Item'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: Trained Library */}
      {subTab === 'library' && (
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={libraryQuery}
                onChange={(e) => setLibraryQuery(e.target.value)}
                placeholder="Search trained files, extensions, tags, or summaries..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div className="flex gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['file', 'Files'],
                  ['manual', 'Notes'],
                  ['qa', 'Q&A'],
                ] as ['all' | 'file' | 'manual' | 'qa', string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLibraryType(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    libraryType === id
                      ? 'bg-[#23084E] text-white'
                      : 'bg-[#FAF8FF] border border-[#E5DDF5] text-[#4D3F68]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="border border-[#E5DDF5] rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-[#FAF8FF] border-b border-[#E5DDF5] text-[#4D3F68]">
                  <th className="py-2.5 px-3 font-semibold">Source</th>
                  <th className="py-2.5 px-3 font-semibold">Format / Method</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Size</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Chunks</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Words</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EEFC]">
                {filteredSources.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#4D3F68]">
                      No trained sources yet. Upload files or add notes under &quot;Upload &amp; Train&quot;.
                    </td>
                  </tr>
                ) : (
                  filteredSources.map((src) => (
                    <tr key={src.id} className="hover:bg-[#FAF8FF]/70">
                      <td className="py-2.5 px-3 max-w-sm">
                        <div className="font-semibold text-[#170F26] flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-[#5B21B6] shrink-0" />
                          <span className="truncate">{src.name}</span>
                        </div>
                        <div className="text-[11px] text-[#6B5A87] line-clamp-1 mt-0.5">
                          {src.summary}
                        </div>
                        {src.tags && src.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {src.tags.map((t) => (
                              <span
                                key={t}
                                className="px-1.5 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6] text-[10px] font-semibold"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded bg-[#FAF8FF] border border-[#E5DDF5] font-mono text-[10px] uppercase font-bold text-[#23084E]">
                          {src.fileExt}
                        </span>
                        <div className="text-[10px] text-[#6B5A87] mt-0.5">
                          {src.extractionMethod}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#4D3F68] whitespace-nowrap">
                        {formatBytes(src.fileSize)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#5B21B6]">
                        {src.chunkCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#23084E]">
                        {src.wordCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => void handlePreviewSource(src)}
                            title="Preview extracted text"
                            className="p-1.5 rounded-lg border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOpenEdit(src)}
                            title="Edit & re-train"
                            className="p-1.5 rounded-lg border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(src)}
                            title="Delete source"
                            className="p-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Bot Settings */}
      {subTab === 'settings' && (
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="bg-white border border-[#E5DDF5] rounded-2xl p-6 max-w-2xl space-y-4 text-xs"
        >
          <h3 className="font-display text-base font-bold text-[#23084E]">
            Care+ AI Bot Behavior Settings
          </h3>
          <div>
            <label className="block font-semibold text-[#23084E] mb-1">Bot Display Name</label>
            <input
              type="text"
              required
              maxLength={80}
              value={settingsDraft.botName}
              onChange={(e) => setSettingsDraft((p) => ({ ...p, botName: e.target.value }))}
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#23084E] mb-1">Welcome Message</label>
            <textarea
              rows={3}
              maxLength={600}
              value={settingsDraft.welcomeMessage}
              onChange={(e) =>
                setSettingsDraft((p) => ({ ...p, welcomeMessage: e.target.value }))
              }
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#23084E] mb-1">
              Strict &quot;Not Found in Trained Files&quot; Reply
            </label>
            <textarea
              rows={3}
              maxLength={600}
              value={settingsDraft.notFoundMessage}
              onChange={(e) =>
                setSettingsDraft((p) => ({ ...p, notFoundMessage: e.target.value }))
              }
              className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#23084E] mb-1">
              Max Excerpts Analyzed Per Question: {settingsDraft.maxContextChunks}
            </label>
            <input
              type="range"
              min={3}
              max={20}
              value={settingsDraft.maxContextChunks}
              onChange={(e) =>
                setSettingsDraft((p) => ({
                  ...p,
                  maxContextChunks: Number(e.target.value) || 8,
                }))
              }
              className="w-full accent-[#5B21B6]"
            />
          </div>
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
            <input
              type="checkbox"
              checked={settingsDraft.strictMode}
              onChange={(e) =>
                setSettingsDraft((p) => ({ ...p, strictMode: e.target.checked }))
              }
              className="mt-0.5 accent-[#5B21B6]"
            />
            <span className="text-[11px] leading-snug text-[#23084E]">
              <strong>Strict Trained-Data-Only Lock</strong> — never allow answers outside your uploaded files and trained items.
            </span>
          </label>
          <button
            type="submit"
            disabled={savingSettings}
            className="px-5 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-60 text-white font-semibold"
          >
            {savingSettings ? 'Saving...' : 'Save Bot Settings'}
          </button>
        </form>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#E5DDF5] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  {previewItem.source.name}
                </h3>
                <p className="text-[11px] text-[#4D3F68]">
                  {previewItem.source.extractionMethod} · {previewItem.source.chunkCount} chunks ·{' '}
                  {previewItem.source.wordCount.toLocaleString()} words
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto text-xs whitespace-pre-wrap leading-relaxed text-[#170F26] bg-[#FAF8FF]">
              {previewItem.text}
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingSource && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="bg-white border border-[#E5DDF5] rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Edit &amp; Re-Train Source
              </h3>
              <button
                type="button"
                onClick={() => setEditingSource(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EEFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Source Title</label>
              <input
                type="text"
                required
                value={editingSource.name}
                onChange={(e) =>
                  setEditingSource((p) => (p ? { ...p, name: e.target.value } : p))
                }
                className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Tags</label>
              <input
                type="text"
                value={editingSource.tags}
                onChange={(e) =>
                  setEditingSource((p) => (p ? { ...p, tags: e.target.value } : p))
                }
                className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            <div className="flex-1 min-h-0 flex flex-col">
              <label className="block font-semibold mb-1">Extracted / Trained Text</label>
              <textarea
                rows={12}
                value={editingSource.content}
                onChange={(e) =>
                  setEditingSource((p) => (p ? { ...p, content: e.target.value } : p))
                }
                className="w-full flex-1 px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl font-mono text-[11px]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSource(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#5B21B6] text-white font-semibold"
              >
                Save &amp; Re-Train
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Remove Trained Source?
            </h3>
            <p className="text-xs text-[#4D3F68]">
              Delete <strong>{confirmDelete.name}</strong> and all {confirmDelete.chunkCount} indexed chunk(s) from Care+ AI Bot and Cloud Firestore?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DDF5] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteSource()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
