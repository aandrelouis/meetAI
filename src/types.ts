// ─── Pipeline & Transcription Types ─────────────────────────────

export interface TranscriptionSegment {
  start: number;   // seconds
  end: number;     // seconds
  text: string;
}

export interface TranscriptionResult {
  segments: TranscriptionSegment[];
  fullText: string;
  language: string;
  duration: number; // total audio duration in seconds
}

export interface SummaryResult {
  summary: string;
  keyPoints: string[];
  nextSteps: { text: string; done: boolean }[];
}

export type PipelineStage =
  | 'idle'
  | 'recording'
  | 'transcribing'
  | 'summarizing'
  | 'extracting'
  | 'done'
  | 'error';

export interface PipelineProgress {
  stage: PipelineStage;
  progress: number;      // 0–100
  message: string;
  detail?: string;       // extra info (e.g. "Segmento 3/12")
}

// ─── Meeting Types ──────────────────────────────────────────────

export interface NextStep {
  text: string;
  done: boolean;
}

export interface Meeting {
  id: string;
  title: string;
  createdAt: string;
  status: 'ready' | 'processing' | 'error';
  summary: string;
  keyPoints: string[];
  nextSteps: NextStep[];
  errorMessage?: string;
  // New fields for real integration
  audioPath?: string;
  transcription?: TranscriptionResult;
  pipelineStage?: PipelineStage;
}

// ─── Settings Types ─────────────────────────────────────────────

export type AIProvider = 'local' | 'openai';

export interface WhisperSettings {
  engine: string;
  exePath: string;
  modelPath: string;
  language: string;
  threads: number;
}

export interface OllamaSettings {
  baseUrl: string;
  model: string;
  temperature: number;
  systemPrompt: string;
}

export interface OpenAISettings {
  apiKey: string;
  gptModel: string;
  whisperModel: string;
  temperature: number;
  systemPrompt: string;
}

export interface StorageSettings {
  recordingsDir: string;
  recordingSource: 'microphone' | 'system' | 'both';
}

export interface Settings {
  aiProvider: AIProvider;
  whisper: WhisperSettings;
  ollama: OllamaSettings;
  openai: OpenAISettings;
  storage: StorageSettings;
}

// ─── Service Interfaces (contract for real & mock) ──────────────

/** Interface for the Whisper transcription service */
export interface IWhisperService {
  /** Check if whisper is available and configured */
  checkHealth(settings: WhisperSettings): Promise<{ ok: boolean; message: string }>;

  /** Transcribe an audio file */
  transcribe(
    audioPath: string,
    settings: WhisperSettings,
    onProgress: (progress: PipelineProgress) => void
  ): Promise<TranscriptionResult>;
}

/** Interface for the Ollama summarization service */
export interface IOllamaService {
  /** Check if Ollama is reachable */
  checkHealth(settings: OllamaSettings): Promise<{ ok: boolean; message: string }>;

  /** Generate a structured summary from a transcription */
  summarize(
    transcription: string,
    settings: OllamaSettings,
    onProgress: (progress: PipelineProgress) => void
  ): Promise<SummaryResult>;

  /** Test with a sample to validate JSON output */
  testSummary(settings: OllamaSettings): Promise<{ ok: boolean; message: string }>;
}

/** Interface for the full meeting processing pipeline */
export interface IMeetingPipeline {
  /** Process a new meeting from audio to final result */
  process(
    audioPath: string,
    settings: Settings,
    onProgress: (progress: PipelineProgress) => void
  ): Promise<{ transcription: TranscriptionResult; summary: SummaryResult }>;
}
