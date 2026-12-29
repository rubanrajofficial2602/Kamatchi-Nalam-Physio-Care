export type CarePlusSourceType = 'file' | 'manual' | 'qa';

export type CarePlusSourceStatus = 'trained' | 'processing' | 'error';

export interface CarePlusSource {
  id: string;
  name: string;
  sourceType: CarePlusSourceType;
  mimeType: string;
  fileExt: string;
  fileSize: number;
  chunkCount: number;
  wordCount: number;
  extractionMethod: string;
  status: CarePlusSourceStatus;
  summary: string;
  tags: string[];
  errorMessage?: string;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CarePlusChunk {
  id: string;
  sourceId: string;
  sourceName: string;
  index: number;
  content: string;
  tokenEstimate: number;
  createdAt: string;
}

export interface CarePlusSettings {
  botName: string;
  welcomeMessage: string;
  strictMode: boolean;
  notFoundMessage: string;
  maxContextChunks: number;
  lastTrainedAt: string;
  updatedAt: string;
}

export interface CarePlusCitation {
  sourceId: string;
  sourceName: string;
  snippet: string;
  score: number;
}

export interface CarePlusChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations: CarePlusCitation[];
  grounded: boolean;
  createdAt: string;
}

export interface CarePlusStats {
  totalSources: number;
  fileSources: number;
  manualSources: number;
  totalChunks: number;
  totalWords: number;
  totalBytes: number;
  lastTrainedAt: string;
}

export interface CarePlusStatePayload {
  settings: CarePlusSettings;
  sources: CarePlusSource[];
  stats: CarePlusStats;
}

export const DEFAULT_CARE_PLUS_SETTINGS: CarePlusSettings = {
  botName: 'Care+ AI Bot',
  welcomeMessage:
    'Ask me anything from your uploaded clinic documents, protocols, PDFs, notes, and trained Q&A items. I answer strictly from your trained knowledge base.',
  strictMode: true,
  notFoundMessage:
    'I could not find this information in your trained Care+ files or knowledge items. Please upload a document or add a training item covering this topic and click Train Model.',
  maxContextChunks: 8,
  lastTrainedAt: '',
  updatedAt: new Date(0).toISOString(),
};
