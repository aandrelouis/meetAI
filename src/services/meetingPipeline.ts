/**
 * Meeting Processing Pipeline
 *
 * Orchestrates the full flow: Audio → Whisper → Ollama → Meeting
 *
 * Flow:
 *   1. [Whisper] Transcribe audio file → TranscriptionResult
 *   2. [Ollama]  Summarize transcription → SummaryResult
 *   3. Return combined result
 *
 * Services are injected via constructor to avoid circular imports.
 */

import type {
    IMeetingPipeline,
    IWhisperService,
    IOllamaService,
    Settings,
    TranscriptionResult,
    SummaryResult,
    PipelineProgress,
} from '../types';

export class MeetingPipeline implements IMeetingPipeline {
    private whisper: IWhisperService;
    private ollama: IOllamaService;

    constructor(whisper: IWhisperService, ollama: IOllamaService) {
        this.whisper = whisper;
        this.ollama = ollama;
    }

    async process(
        audioPath: string,
        settings: Settings,
        onProgress: (progress: PipelineProgress) => void
    ): Promise<{ transcription: TranscriptionResult; summary: SummaryResult }> {
        // ── Stage 1: Transcription ─────────────────────────────
        onProgress({
            stage: 'transcribing',
            progress: 0,
            message: 'Iniciando transcrição…',
        });

        const transcription = await this.whisper.transcribe(
            audioPath,
            settings.whisper,
            onProgress
        );

        // ── Stage 2: Summarization ─────────────────────────────
        onProgress({
            stage: 'summarizing',
            progress: 0,
            message: 'Iniciando geração do resumo…',
        });

        const summary = await this.ollama.summarize(
            transcription.fullText,
            settings.ollama,
            onProgress
        );

        // ── Done ───────────────────────────────────────────────
        onProgress({
            stage: 'done',
            progress: 100,
            message: 'Processamento concluído!',
            detail: `${transcription.segments.length} segmentos transcritos | ${summary.keyPoints.length} pontos | ${summary.nextSteps.length} passos`,
        });

        return { transcription, summary };
    }
}
