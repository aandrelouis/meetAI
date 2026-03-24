/**
 * Services barrel export — auto-switches between mock and real
 *
 * Supports three modes:
 * 1. Browser (npm run dev): uses mock services
 * 2. Tauri + Local: uses real Whisper CLI + Ollama
 * 3. Tauri/Browser + OpenAI: uses OpenAI APIs for both transcription and summarization
 *
 * The AI provider mode ('local' | 'openai') is controlled by Settings.aiProvider.
 * Call `updateAIProvider()` after settings change to hot-swap the services.
 */

import { MockWhisperService } from './whisperService';
import { MockOllamaService } from './ollamaService';
import { MockAudioService } from './mockAudioService';
import { TauriWhisperService } from './tauriWhisperService';
import { TauriOllamaService } from './tauriOllamaService';
import { TauriAudioService } from './tauriAudioService';
import { OpenAIWhisperService, OpenAIGPTService } from './openaiService';
import { MeetingPipeline } from './meetingPipeline';
import type { IWhisperService, IOllamaService, IMeetingPipeline, Settings, OpenAISettings } from '../types';
import type { IAudioService } from './tauriAudioService';

/** Detect if running inside Tauri desktop shell */
function isTauri(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

// Default OpenAI settings for initial service creation
const defaultOpenAISettings: OpenAISettings = {
    apiKey: '',
    gptModel: 'gpt-4o-mini',
    whisperModel: 'whisper-1',
    temperature: 0.2,
    systemPrompt: 'Você é um assistente que gera resumos concisos de reuniões em português.',
};

// ─── Service instances (mutable, can be swapped) ──────────────────

// OpenAI service instances (kept alive so we can update settings)
const openaiWhisper = new OpenAIWhisperService(defaultOpenAISettings);
const openaiGPT = new OpenAIGPTService(defaultOpenAISettings);

// Local service instances
const localWhisper: IWhisperService = isTauri()
    ? new TauriWhisperService()
    : new MockWhisperService();

const localOllama: IOllamaService = isTauri()
    ? new TauriOllamaService()
    : new MockOllamaService();

// Current active services (start with local)
export let whisperService: IWhisperService = localWhisper;
export let ollamaService: IOllamaService = localOllama;

export const audioService: IAudioService = isTauri()
    ? new TauriAudioService()
    : new MockAudioService();

// Pipeline uses the current active services
export let meetingPipeline: IMeetingPipeline = new MeetingPipeline(whisperService, ollamaService);

/**
 * Update the AI provider based on settings.
 * Call this after settings change to hot-swap the services.
 */
export function updateAIProvider(settings: Settings): void {
    if (settings.aiProvider === 'openai') {
        // Update OpenAI settings
        openaiWhisper.updateSettings(settings.openai);
        openaiGPT.updateSettings(settings.openai);

        // Switch to OpenAI services
        whisperService = openaiWhisper;
        ollamaService = openaiGPT;

        console.log(`[MeetAI] Switched to OpenAI | GPT: ${settings.openai.gptModel} | Whisper: ${settings.openai.whisperModel}`);
    } else {
        // Switch back to local services
        whisperService = localWhisper;
        ollamaService = localOllama;

        console.log(`[MeetAI] Switched to Local | Whisper: CLI | Ollama: ${settings.ollama.model}`);
    }

    // Rebuild pipeline with the new services
    meetingPipeline = new MeetingPipeline(whisperService, ollamaService);
}

// Export for debugging
export const RUNTIME_MODE = isTauri() ? 'tauri' : 'browser';

console.log(`[MeetAI] Runtime: ${RUNTIME_MODE} | Initial: Local mode | Whisper: ${isTauri() ? 'Tauri CLI' : 'Mock'} | Ollama: ${isTauri() ? 'Tauri HTTP' : 'Mock'} | Audio: ${isTauri() ? 'Tauri cpal' : 'Mock'}`);
