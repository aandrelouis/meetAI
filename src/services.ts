/**
 * Persistence & State Services
 *
 * In Desktop mode (Tauri): uses SQLite via Tauri commands.
 * In Browser mode: uses localStorage as fallback.
 *
 * The async functions (with *Async suffix) handle both modes transparently.
 */

import type { Meeting, Settings, PipelineProgress } from './types';
import {
    MOCK_SUMMARIES,
    MOCK_KEY_POINTS,
    MOCK_NEXT_STEPS,
    MOCK_TITLES,
} from './mockData';
import { meetingPipeline, updateAIProvider } from './services/index';

const MEETINGS_KEY = 'meetai_meetings';
const SETTINGS_KEY = 'meetai_settings';
const SELECTED_KEY = 'meetai_selected';

// ─── Runtime detection ─────────────────────────────────────────────

function isTauri(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function tauriInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(command, args);
}

// ─── localStorage helpers (browser fallback) ───────────────────────

function loadFromStorage<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        if (raw) return JSON.parse(raw) as T;
    } catch {
        // ignore
    }
    return fallback;
}

function saveToStorage<T>(key: string, data: T): void {
    localStorage.setItem(key, JSON.stringify(data));
}

// ─── Default Settings ──────────────────────────────────────────────

function getDefaultSettings(): Settings {
    return {
        aiProvider: 'local',
        whisper: {
            engine: 'whisper.cpp (CLI)',
            exePath: '',
            modelPath: '',
            language: 'auto',
            threads: 4,
        },
        ollama: {
            baseUrl: 'http://localhost:11434',
            model: 'gemma3:4b',
            temperature: 0.2,
            systemPrompt: 'Você é um assistente que gera resumos concisos de reuniões em português.',
        },
        openai: {
            apiKey: '',
            gptModel: 'gpt-4o-mini',
            whisperModel: 'whisper-1',
            temperature: 0.2,
            systemPrompt: 'Você é um assistente que gera resumos concisos de reuniões em português.',
        },
        storage: {
            recordingsDir: '',
            recordingSource: 'both',
        },
    };
}

// ─── Initial Mock Data ─────────────────────────────────────────────

function generateMockMeetings(): Meeting[] {
    const now = new Date();
    return [
        {
            id: 'meeting-1',
            title: MOCK_TITLES[0],
            createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(),
            status: 'ready',
            summary: MOCK_SUMMARIES[0],
            keyPoints: MOCK_KEY_POINTS[0],
            nextSteps: MOCK_NEXT_STEPS[0],
        },
        {
            id: 'meeting-2',
            title: MOCK_TITLES[1],
            createdAt: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
            status: 'ready',
            summary: MOCK_SUMMARIES[1],
            keyPoints: MOCK_KEY_POINTS[1],
            nextSteps: MOCK_NEXT_STEPS[1],
        },
        {
            id: 'meeting-3',
            title: MOCK_TITLES[2],
            createdAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString(),
            status: 'ready',
            summary: MOCK_SUMMARIES[2],
            keyPoints: MOCK_KEY_POINTS[2],
            nextSteps: MOCK_NEXT_STEPS[2],
        },
    ];
}

// ─── Async Data Loading (DB in Tauri, localStorage in Browser) ─────

/**
 * Load all meetings. In Tauri mode, reads from SQLite.
 * If the DB is empty (first run), returns mock meetings.
 */
export async function loadMeetingsAsync(): Promise<Meeting[]> {
    if (isTauri()) {
        try {
            const meetings = await tauriInvoke<Meeting[]>('db_get_all_meetings');
            if (meetings.length > 0) {
                console.log(`[DB] Loaded ${meetings.length} meetings from SQLite`);
                return meetings;
            }
            // First run: seed with mock data
            console.log('[DB] Empty database, seeding with mock meetings');
            const mocks = generateMockMeetings();
            await tauriInvoke('db_save_all_meetings', { meetings: mocks });
            return mocks;
        } catch (e) {
            console.error('[DB] loadMeetings error, falling back to localStorage:', e);
        }
    }
    return loadFromStorage<Meeting[]>(MEETINGS_KEY, generateMockMeetings());
}

/**
 * Save all meetings. In Tauri mode, writes to SQLite.
 */
export async function saveMeetingsAsync(meetings: Meeting[]): Promise<void> {
    if (isTauri()) {
        try {
            await tauriInvoke('db_save_all_meetings', { meetings });
            return;
        } catch (e) {
            console.error('[DB] saveMeetings error:', e);
        }
    }
    saveToStorage(MEETINGS_KEY, meetings);
}

/**
 * Load the selected meeting ID.
 */
export async function loadSelectedIdAsync(): Promise<string | null> {
    if (isTauri()) {
        try {
            const id = await tauriInvoke<string | null>('db_get_selected_id');
            return id;
        } catch (e) {
            console.error('[DB] loadSelectedId error:', e);
        }
    }
    return localStorage.getItem(SELECTED_KEY);
}

/**
 * Save the selected meeting ID.
 */
export async function saveSelectedIdAsync(id: string | null): Promise<void> {
    if (isTauri()) {
        try {
            await tauriInvoke('db_save_selected_id', { id });
            return;
        } catch (e) {
            console.error('[DB] saveSelectedId error:', e);
        }
    }
    if (id) localStorage.setItem(SELECTED_KEY, id);
    else localStorage.removeItem(SELECTED_KEY);
}

/**
 * Load settings.
 */
export async function loadSettingsAsync(): Promise<Settings> {
    if (isTauri()) {
        try {
            const settings = await tauriInvoke<Settings | null>('db_get_settings');
            if (settings) {
                console.log('[DB] Loaded settings from SQLite');
                // Ensure new fields exist (backward compat)
                if (!settings.aiProvider) settings.aiProvider = 'local';
                if (!settings.openai) settings.openai = getDefaultSettings().openai;
                updateAIProvider(settings);
                return settings;
            }
            // First run: save defaults to DB
            const defaults = getDefaultSettings();
            await tauriInvoke('db_save_settings', { settings: defaults });
            updateAIProvider(defaults);
            return defaults;
        } catch (e) {
            console.error('[DB] loadSettings error:', e);
        }
    }
    const settings = loadFromStorage<Settings>(SETTINGS_KEY, getDefaultSettings());
    // Ensure new fields exist (backward compat)
    if (!settings.aiProvider) settings.aiProvider = 'local';
    if (!settings.openai) settings.openai = getDefaultSettings().openai;
    updateAIProvider(settings);
    return settings;
}

/**
 * Save settings.
 */
export async function saveSettingsAsync(settings: Settings): Promise<void> {
    // Hot-swap AI provider when saving
    updateAIProvider(settings);
    if (isTauri()) {
        try {
            await tauriInvoke('db_save_settings', { settings });
            return;
        } catch (e) {
            console.error('[DB] saveSettings error:', e);
        }
    }
    saveToStorage(SETTINGS_KEY, settings);
}

// ─── Synchronous helpers (kept for backward compat in browser) ─────

export function loadMeetings(): Meeting[] {
    return loadFromStorage<Meeting[]>(MEETINGS_KEY, generateMockMeetings());
}

export function saveMeetings(meetings: Meeting[]): void {
    saveToStorage(MEETINGS_KEY, meetings);
}

export function loadSelectedId(): string | null {
    return localStorage.getItem(SELECTED_KEY);
}

export function saveSelectedId(id: string | null): void {
    if (id) localStorage.setItem(SELECTED_KEY, id);
    else localStorage.removeItem(SELECTED_KEY);
}

export function loadSettings(): Settings {
    return loadFromStorage<Settings>(SETTINGS_KEY, getDefaultSettings());
}

export function saveSettings(settings: Settings): void {
    saveToStorage(SETTINGS_KEY, settings);
}

// ─── Meeting Management ────────────────────────────────────────────

export function deleteMeeting(meetings: Meeting[], id: string): Meeting[] {
    const updated = meetings.filter((m) => m.id !== id);
    // Also delete from DB (fire and forget)
    if (isTauri()) {
        tauriInvoke('db_delete_meeting', { id }).catch((e) =>
            console.error('[DB] deleteMeeting error:', e)
        );
    }
    return updated;
}

let meetingCounter = 100;

/**
 * Create a new meeting using mock pipeline (for testing).
 */
export async function createMockMeeting(
    settings: Settings,
    onUpdate: (meeting: Meeting) => void,
    onProgress: (progress: PipelineProgress) => void,
    simulateError = false
): Promise<Meeting> {
    meetingCounter++;
    const id = `meeting-${Date.now()}-${meetingCounter}`;

    const meeting: Meeting = {
        id,
        title: `Reunião ${new Date().toLocaleDateString('pt-BR')} #${meetingCounter}`,
        createdAt: new Date().toISOString(),
        status: 'processing',
        summary: '',
        keyPoints: [],
        nextSteps: [],
        pipelineStage: 'transcribing',
        audioPath: `C:\\Recordings\\meeting-${meetingCounter}.wav`,
    };

    onUpdate({ ...meeting });

    if (simulateError) {
        onProgress({
            stage: 'transcribing',
            progress: 0,
            message: 'Carregando modelo Whisper…',
        });
        await delay(800);
        onProgress({
            stage: 'transcribing',
            progress: 30,
            message: 'Transcrevendo…',
        });
        await delay(700);

        const errorMeeting: Meeting = {
            ...meeting,
            status: 'error',
            pipelineStage: 'error',
            errorMessage: 'Erro ao conectar com Whisper. Verifique as configurações e tente novamente.',
        };
        onUpdate({ ...errorMeeting });
        return errorMeeting;
    }

    try {
        const result = await meetingPipeline.process(
            meeting.audioPath!,
            settings,
            (progress) => {
                onUpdate({
                    ...meeting,
                    pipelineStage: progress.stage === 'done' ? 'done' : progress.stage,
                });
                onProgress(progress);
            }
        );

        const readyMeeting: Meeting = {
            ...meeting,
            status: 'ready',
            pipelineStage: 'done',
            summary: result.summary.summary,
            keyPoints: result.summary.keyPoints,
            nextSteps: result.summary.nextSteps,
            transcription: result.transcription,
        };

        onUpdate({ ...readyMeeting });
        return readyMeeting;
    } catch {
        const errorMeeting: Meeting = {
            ...meeting,
            status: 'error',
            pipelineStage: 'error',
            errorMessage: 'Erro inesperado no pipeline de processamento.',
        };
        onUpdate({ ...errorMeeting });
        return errorMeeting;
    }
}

/**
 * Retry a failed meeting through the pipeline again.
 * If we already have a transcription, skip Whisper and only re-summarize.
 */
export async function retryMeeting(
    meeting: Meeting,
    settings: Settings,
    onUpdate: (meeting: Meeting) => void,
    onProgress: (progress: PipelineProgress) => void
): Promise<Meeting> {
    const hasTranscription = meeting.transcription && meeting.transcription.fullText && meeting.transcription.fullText.length > 0;

    const processing: Meeting = {
        ...meeting,
        status: 'processing',
        pipelineStage: hasTranscription ? 'summarizing' : 'transcribing',
        errorMessage: undefined,
    };
    onUpdate({ ...processing });

    try {
        let transcription = meeting.transcription;
        let summary;

        if (hasTranscription) {
            // We already have transcription — skip Whisper, just re-summarize
            console.log('[Retry] Transcrição existente encontrada, pulando Whisper — apenas re-sumarizando');
            onProgress({
                stage: 'summarizing',
                progress: 0,
                message: '🤖 Re-gerando resumo com a transcrição existente…',
            });

            const { ollamaService } = await import('./services/index');
            summary = await ollamaService.summarize(
                transcription!.fullText,
                settings.ollama,
                onProgress
            );
        } else {
            // No existing transcription — run full pipeline
            console.log('[Retry] Sem transcrição existente, executando pipeline completo');
            const result = await meetingPipeline.process(
                meeting.audioPath || 'mock-audio.wav',
                settings,
                (progress) => {
                    onUpdate({
                        ...processing,
                        pipelineStage: progress.stage === 'done' ? 'done' : progress.stage,
                    });
                    onProgress(progress);
                }
            );
            transcription = result.transcription;
            summary = result.summary;
        }

        onProgress({
            stage: 'done',
            progress: 100,
            message: 'Reprocessamento concluído!',
        });

        const ready: Meeting = {
            ...processing,
            status: 'ready',
            pipelineStage: 'done',
            summary: summary.summary,
            keyPoints: summary.keyPoints,
            nextSteps: summary.nextSteps,
            transcription: transcription,
        };
        onUpdate({ ...ready });
        return ready;
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        console.error('[Retry] Erro:', errorMessage);
        const errorMeeting: Meeting = {
            ...processing,
            status: 'error',
            pipelineStage: 'error',
            errorMessage: `Erro ao reprocessar: ${errorMessage}`,
        };
        onUpdate({ ...errorMeeting });
        return errorMeeting;
    }
}

// ─── Create Meeting from Real Audio ─────────────────────────────────

/**
 * Create a new meeting from a real audio file path (from recording or import).
 * Runs the full pipeline: Whisper transcription → Ollama summarization.
 */
export async function createMeetingFromAudio(
    audioPath: string,
    settings: Settings,
    onUpdate: (meeting: Meeting) => void,
    onProgress: (progress: PipelineProgress) => void,
    customTitle?: string
): Promise<Meeting> {
    meetingCounter++;
    const id = `meeting-${Date.now()}-${meetingCounter}`;

    const fileName = audioPath.split(/[/\\]/).pop() || 'audio';
    const baseName = fileName.replace(/\.[^.]+$/, '');
    const title = customTitle || baseName;

    const meeting: Meeting = {
        id,
        title,
        createdAt: new Date().toISOString(),
        status: 'processing',
        summary: '',
        keyPoints: [],
        nextSteps: [],
        pipelineStage: 'transcribing',
        audioPath,
    };

    onUpdate({ ...meeting });

    try {
        // Break pipeline into two stages to preserve transcription on failure

        // Stage 1: Transcription
        onProgress({
            stage: 'transcribing',
            progress: 0,
            message: 'Iniciando transcrição…',
        });

        const { whisperService, ollamaService } = await import('./services/index');
        const transcription = await whisperService.transcribe(
            audioPath,
            settings.whisper,
            onProgress
        );

        // Save transcription immediately to the meeting state
        // so it's preserved even if summarization fails
        const withTranscription: Meeting = {
            ...meeting,
            status: 'processing',
            pipelineStage: 'summarizing',
            transcription,
        };
        onUpdate({ ...withTranscription });

        // Stage 2: Summarization
        onProgress({
            stage: 'summarizing',
            progress: 0,
            message: 'Iniciando geração do resumo…',
        });

        const summary = await ollamaService.summarize(
            transcription.fullText,
            settings.ollama,
            onProgress
        );

        onProgress({
            stage: 'done',
            progress: 100,
            message: 'Processamento concluído!',
            detail: `${transcription.segments.length} segmentos | ${summary.keyPoints.length} pontos | ${summary.nextSteps.length} passos`,
        });

        const readyMeeting: Meeting = {
            ...meeting,
            status: 'ready',
            pipelineStage: 'done',
            summary: summary.summary,
            keyPoints: summary.keyPoints,
            nextSteps: summary.nextSteps,
            transcription,
        };

        onUpdate({ ...readyMeeting });
        return readyMeeting;
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Erro inesperado no pipeline.';
        const errorMeeting: Meeting = {
            ...meeting,
            status: 'error',
            pipelineStage: 'error',
            errorMessage,
        };
        onUpdate({ ...errorMeeting });
        return errorMeeting;
    }
}

// ─── Settings Service (sync wrappers for backward compat) ──────────

// saveSettings is also exported above (sync version)
// Use saveSettingsAsync for Tauri mode

// ─── Helpers ───────────────────────────────────────────────────────

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
