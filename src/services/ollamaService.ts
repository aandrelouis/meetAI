/**
 * Mock Ollama Service
 *
 * Simulates Ollama LLM summarization with realistic delays.
 * When Tauri is available, replace this with HTTP calls to
 * the local Ollama API (http://localhost:11434/api/generate).
 *
 * Real implementation will:
 *   1. POST to Ollama /api/generate with system prompt + transcription
 *   2. Parse streamed JSON response
 *   3. Extract structured summary, key_points, next_steps
 */

import type {
    IOllamaService,
    OllamaSettings,
    SummaryResult,
    PipelineProgress,
} from '../types';
import { MOCK_SUMMARIES, MOCK_KEY_POINTS, MOCK_NEXT_STEPS } from '../mockData';

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class MockOllamaService implements IOllamaService {
    async checkHealth(settings: OllamaSettings): Promise<{ ok: boolean; message: string }> {
        await delay(800 + Math.random() * 700);

        if (!settings.baseUrl) {
            return { ok: false, message: 'URL do Ollama não configurada.' };
        }

        // 80% chance of success when URL is set
        const success = Math.random() > 0.2;
        if (success) {
            return {
                ok: true,
                message: `Ollama conectado em ${settings.baseUrl}. Modelo "${settings.model}" disponível.`,
            };
        }
        return {
            ok: false,
            message: `Erro: Ollama não está respondendo em ${settings.baseUrl}. Verifique se o serviço está rodando.`,
        };
    }

    async summarize(
        _transcription: string,
        settings: OllamaSettings,
        onProgress: (progress: PipelineProgress) => void
    ): Promise<SummaryResult> {
        const idx = Math.floor(Math.random() * MOCK_SUMMARIES.length);

        // Stage 1: Generating summary
        onProgress({
            stage: 'summarizing',
            progress: 0,
            message: 'Conectando ao Ollama…',
            detail: `Modelo: ${settings.model} | Temperatura: ${settings.temperature}`,
        });
        await delay(400 + Math.random() * 300);

        onProgress({
            stage: 'summarizing',
            progress: 20,
            message: 'Gerando resumo…',
            detail: 'Processando transcrição com LLM local',
        });
        await delay(800 + Math.random() * 400);

        onProgress({
            stage: 'summarizing',
            progress: 50,
            message: 'Gerando resumo…',
            detail: 'Analisando contexto e extraindo informações',
        });
        await delay(600 + Math.random() * 400);

        // Stage 2: Extracting key points
        onProgress({
            stage: 'extracting',
            progress: 70,
            message: 'Extraindo pontos principais…',
        });
        await delay(500 + Math.random() * 300);

        // Stage 3: Extracting next steps
        onProgress({
            stage: 'extracting',
            progress: 85,
            message: 'Identificando próximos passos…',
        });
        await delay(400 + Math.random() * 300);

        onProgress({
            stage: 'extracting',
            progress: 100,
            message: 'Processamento concluído',
            detail: `Resumo gerado com ${settings.model}`,
        });

        return {
            summary: MOCK_SUMMARIES[idx],
            keyPoints: [...MOCK_KEY_POINTS[idx]],
            nextSteps: MOCK_NEXT_STEPS[idx].map((s) => ({ ...s })),
        };
    }

    async testSummary(settings: OllamaSettings): Promise<{ ok: boolean; message: string }> {
        await delay(1000 + Math.random() * 500);

        if (!settings.baseUrl) {
            return { ok: false, message: 'URL do Ollama não configurada.' };
        }

        return {
            ok: true,
            message: `Teste OK — Modelo "${settings.model}" gerou JSON válido com summary, key_points e next_steps.`,
        };
    }
}

// Singleton instance
export const ollamaService: IOllamaService = new MockOllamaService();
