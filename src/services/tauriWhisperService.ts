/**
 * Real Whisper Service (Tauri)
 *
 * Calls Rust backend commands to run whisper.cpp subprocess.
 * Shows estimated progress with a timer while waiting.
 */

import { invoke } from '@tauri-apps/api/core';
import type {
    IWhisperService,
    WhisperSettings,
    TranscriptionResult,
    TranscriptionSegment,
    PipelineProgress,
} from '../types';

interface TauriTranscriptionResult {
    segments: { start: number; end: number; text: string }[];
    full_text: string;
    language: string;
    duration: number;
}

export class TauriWhisperService implements IWhisperService {
    async checkHealth(settings: WhisperSettings): Promise<{ ok: boolean; message: string }> {
        try {
            const result = await invoke<{ ok: boolean; message: string }>('whisper_check_health', {
                exePath: settings.exePath,
                modelPath: settings.modelPath,
            });
            return result;
        } catch (err) {
            return { ok: false, message: `Erro: ${err}` };
        }
    }

    async transcribe(
        audioPath: string,
        settings: WhisperSettings,
        onProgress: (progress: PipelineProgress) => void
    ): Promise<TranscriptionResult> {
        onProgress({
            stage: 'transcribing',
            progress: 0,
            message: 'Convertendo áudio para WAV 16kHz…',
            detail: 'Preparando para o Whisper',
        });

        // Start a progress timer: estimate ~60-120s for medium model
        const startTime = Date.now();
        let completed = false;

        const progressTimer = setInterval(() => {
            if (completed) return;
            const elapsed = (Date.now() - startTime) / 1000;
            // Slow logarithmic progress: approaches 90% but never reaches it
            // At 10s → ~25%, 30s → ~45%, 60s → ~60%, 120s → ~72%, 300s → ~82%
            const estimated = Math.min(90, 5 + 85 * (1 - Math.exp(-elapsed / 90)));
            const minutes = Math.floor(elapsed / 60);
            const seconds = Math.floor(elapsed % 60);
            const timeStr = minutes > 0
                ? `${minutes}min ${seconds}s`
                : `${seconds}s`;

            onProgress({
                stage: 'transcribing',
                progress: Math.round(estimated),
                message: `🎙️ Transcrevendo áudio — ${Math.round(estimated)}%`,
                detail: `⏱️ ${timeStr} | Modelo: ${getModelName(settings.modelPath)} | ${settings.threads} threads`,
            });
        }, 1000);

        try {
            const result = await invoke<TauriTranscriptionResult>('whisper_transcribe', {
                exePath: settings.exePath,
                modelPath: settings.modelPath,
                audioPath,
                language: settings.language,
                threads: settings.threads,
            });

            completed = true;
            clearInterval(progressTimer);

            const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
            const segments: TranscriptionSegment[] = result.segments.map((s) => ({
                start: s.start,
                end: s.end,
                text: s.text,
            }));

            onProgress({
                stage: 'transcribing',
                progress: 100,
                message: '✅ Transcrição concluída — 100%',
                detail: `${segments.length} segmentos | ${formatDuration(result.duration)} de áudio | ⏱️ ${elapsed}s`,
            });

            return {
                segments,
                fullText: result.full_text,
                language: result.language,
                duration: result.duration,
            };
        } catch (err) {
            completed = true;
            clearInterval(progressTimer);
            throw new Error(`Falha na transcrição: ${err}`);
        }
    }
}

function formatDuration(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
}

function getModelName(path: string): string {
    if (!path) return '?';
    const name = path.split(/[/\\]/).pop() || path;
    return name.replace('ggml-', '').replace('.bin', '');
}

export const tauriWhisperService: IWhisperService = new TauriWhisperService();
