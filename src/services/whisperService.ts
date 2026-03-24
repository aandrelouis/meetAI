/**
 * Mock Whisper Service
 *
 * Simulates whisper.cpp CLI transcription with realistic delays
 * and progress callbacks. When Tauri is available, replace this
 * with a real implementation that spawns the whisper CLI process.
 *
 * Real implementation will:
 *   1. Call Tauri command → spawn `whisper.cpp` subprocess
 *   2. Parse stdout for progress (segment timestamps)
 *   3. Stream segments back to frontend via Tauri events
 */

import type {
    IWhisperService,
    WhisperSettings,
    TranscriptionResult,
    PipelineProgress,
} from '../types';
import { MOCK_TRANSCRIPTION_SEGMENTS } from '../mockData';

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class MockWhisperService implements IWhisperService {
    async checkHealth(settings: WhisperSettings): Promise<{ ok: boolean; message: string }> {
        await delay(800 + Math.random() * 700);

        if (!settings.exePath) {
            return { ok: false, message: 'Caminho do executável whisper.cpp não configurado.' };
        }
        if (!settings.modelPath) {
            return { ok: false, message: 'Caminho do modelo Whisper não configurado.' };
        }

        // 70% chance of success when paths are set
        const success = Math.random() > 0.3;
        if (success) {
            return {
                ok: true,
                message: `Whisper OK — Engine: ${settings.engine}, Modelo carregado, ${settings.threads} threads.`,
            };
        }
        return {
            ok: false,
            message: 'Erro: não foi possível inicializar o modelo. Verifique se o arquivo existe e é compatível.',
        };
    }

    async transcribe(
        _audioPath: string,
        settings: WhisperSettings,
        onProgress: (progress: PipelineProgress) => void
    ): Promise<TranscriptionResult> {
        const idx = Math.floor(Math.random() * MOCK_TRANSCRIPTION_SEGMENTS.length);
        const segments = MOCK_TRANSCRIPTION_SEGMENTS[idx];
        const totalSegments = segments.length;

        // Simulate initial model loading
        onProgress({
            stage: 'transcribing',
            progress: 0,
            message: 'Carregando modelo Whisper…',
            detail: `Modelo: ${settings.modelPath || 'ggml-large-v3'} | ${settings.threads} threads`,
        });
        await delay(600 + Math.random() * 400);

        // Simulate processing each segment
        const processedSegments = [];
        for (let i = 0; i < totalSegments; i++) {
            const seg = segments[i];
            const pct = Math.round(((i + 1) / totalSegments) * 100);

            onProgress({
                stage: 'transcribing',
                progress: pct,
                message: `Transcrevendo… ${pct}%`,
                detail: `Segmento ${i + 1}/${totalSegments} — [${formatTime(seg.start)} → ${formatTime(seg.end)}]`,
            });

            processedSegments.push({
                start: seg.start,
                end: seg.end,
                text: seg.text,
            });

            // Simulate processing time per segment (150-350ms each)
            await delay(150 + Math.random() * 200);
        }

        const fullText = processedSegments.map((s) => s.text).join(' ');
        const lastSeg = processedSegments[processedSegments.length - 1];

        onProgress({
            stage: 'transcribing',
            progress: 100,
            message: 'Transcrição concluída',
            detail: `${totalSegments} segmentos | ${formatTime(lastSeg.end)} de áudio | Idioma: ${settings.language === 'auto' ? 'pt (detectado)' : settings.language}`,
        });

        return {
            segments: processedSegments,
            fullText,
            language: settings.language === 'auto' ? 'pt' : settings.language,
            duration: lastSeg.end,
        };
    }
}

function formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
}

// Singleton instance
export const whisperService: IWhisperService = new MockWhisperService();
