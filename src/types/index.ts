// Flow Bot — Shared TypeScript Types

export interface ImageData {
  name: string;
  data: string; // base64 DataURL
  type: string;
}

export type LogType = 'info' | 'success' | 'warning' | 'error';

export interface ConsoleLogEntry {
  id: string;
  text: string;
  type: LogType;
  timestamp: string;
}

export interface ProgressState {
  current: number;
  total: number;
}

export interface GenerationConfig {
  mode: 'IMAGE' | 'VIDEO';
  folderName: string;
  // Image-only
  ratio?: string;
  count?: number;
  aiModel?: string;
  quality?: string;
  // Video-only
  subject?: string;
}

export interface PromptTemplate {
  id: string;
  name: string;
  prompts: string[];
}

export type ToastType = 'success' | 'error' | 'warning' | 'info';
