/**
 * Real Ollama Service (Tauri)
 *
 * Calls Rust backend commands to communicate with the Ollama API.
 * Shows estimated progress with a timer while waiting.
 */

import { invoke } from '@tauri-apps/api/core';
import type {
    IOllamaService,
    OllamaSettings,
    SummaryResult,
    PipelineProgress,
} from '../types';

interface TauriSummaryResult {
    summary: string;
    key_points: string[];
    next_steps: { text: string; done: boolean }[];
}

export class TauriOllamaService implements IOllamaService {
    async checkHealth(settings: OllamaSettings): Promise<{ ok: boolean; message: string }> {
        try {
            const result = await invoke<{ ok: boolean; message: string }>('ollama_check_health', {
                baseUrl: settings.baseUrl,
                model: settings.model,
            });
            return result;
        } catch (err) {
            return { ok: false, message: `Erro: ${err}` };
        }
    }

    async summarize(
        transcription: string,
        settings: OllamaSettings,
        onProgress: (progress: PipelineProgress) => void
    ): Promise<SummaryResult> {
        onProgress({
            stage: 'summarizing',
            progress: 0,
            message: '🤖 Conectando ao Ollama…',
            detail: `Modelo: ${settings.model} | Temp: ${settings.temperature}`,
        });

        // Start a progress timer
        const startTime = Date.now();
        let completed = false;
        const textLen = transcription.length;

        const progressTimer = setInterval(() => {
            if (completed) return;
            const elapsed = (Date.now() - startTime) / 1000;
            // Logarithmic progress: approaches 90%
            // Ollama is typically faster than whisper: ~30-60s
            const estimated = Math.min(90, 5 + 85 * (1 - Math.exp(-elapsed / 45)));
            const minutes = Math.floor(elapsed / 60);
            const seconds = Math.floor(elapsed % 60);
            const timeStr = minutes > 0
                ? `${minutes}min ${seconds}s`
                : `${seconds}s`;

            onProgress({
                stage: 'summarizing',
                progress: Math.round(estimated),
                message: `🤖 Gerando resumo com IA — ${Math.round(estimated)}%`,
                detail: `⏱️ ${timeStr} | ${settings.model} | ${(textLen / 1000).toFixed(1)}k caracteres`,
            });
        }, 1000);

        try {
            const result = await invoke<TauriSummaryResult>('ollama_summarize', {
                baseUrl: settings.baseUrl,
                model: settings.model,
                temperature: settings.temperature,
                systemPrompt: settings.systemPrompt,
                transcription,
            });

            completed = true;
            clearInterval(progressTimer);

            const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

            onProgress({
                stage: 'summarizing',
                progress: 100,
                message: '✅ Resumo gerado — 100%',
                detail: `${result.key_points.length} pontos | ${result.next_steps.length} passos | ⏱️ ${elapsed}s`,
            });

            return {
                summary: result.summary,
                keyPoints: result.key_points,
                nextSteps: result.next_steps.map((s) => ({ text: s.text, done: s.done })),
            };
        } catch (err) {
            completed = true;
            clearInterval(progressTimer);
            throw new Error(`Falha ao gerar resumo: ${err}`);
        }
    }

    async testSummary(settings: OllamaSettings): Promise<{ ok: boolean; message: string }> {
        const health = await this.checkHealth(settings);
        if (!health.ok) return health;

        return {
            ok: true,
            message: `Ollama respondendo. Modelo "${settings.model}" pronto para gerar resumos.`,
        };
    }
}

export const tauriOllamaService: IOllamaService = new TauriOllamaService();
