/**
 * OpenAI Service
 *
 * Implements IWhisperService and IOllamaService using the OpenAI API.
 * - Whisper API for transcription
 * - GPT API for summarization
 *
 * Works both in browser and Tauri (makes HTTP calls directly from frontend).
 */

import type {
    IWhisperService,
    IOllamaService,
    WhisperSettings,
    OllamaSettings,
    OpenAISettings,
    TranscriptionResult,
    SummaryResult,
    PipelineProgress,
} from '../types';

const OPENAI_BASE = 'https://api.openai.com/v1';

// ─── OpenAI Whisper Service ─────────────────────────────────────────

export class OpenAIWhisperService implements IWhisperService {
    private openaiSettings: OpenAISettings;

    constructor(openaiSettings: OpenAISettings) {
        this.openaiSettings = openaiSettings;
    }

    updateSettings(settings: OpenAISettings) {
        this.openaiSettings = settings;
    }

    async checkHealth(_settings: WhisperSettings): Promise<{ ok: boolean; message: string }> {
        const apiKey = this.openaiSettings.apiKey;
        if (!apiKey || apiKey.trim().length === 0) {
            return { ok: false, message: 'Chave da API OpenAI não configurada.' };
        }

        try {
            const resp = await fetch(`${OPENAI_BASE}/models`, {
                headers: { 'Authorization': `Bearer ${apiKey}` },
            });

            if (resp.status === 401) {
                return { ok: false, message: 'Chave da API inválida. Verifique sua OpenAI API Key.' };
            }

            if (!resp.ok) {
                return { ok: false, message: `Erro ao conectar: HTTP ${resp.status}` };
            }

            return {
                ok: true,
                message: `OpenAI API conectada. Modelo Whisper: ${this.openaiSettings.whisperModel}`,
            };
        } catch (err) {
            return { ok: false, message: `Erro de conexão: ${err}` };
        }
    }

    async transcribe(
        audioPath: string,
        _settings: WhisperSettings,
        onProgress: (progress: PipelineProgress) => void
    ): Promise<TranscriptionResult> {
        const apiKey = this.openaiSettings.apiKey;

        onProgress({
            stage: 'transcribing',
            progress: 0,
            message: '☁️ Enviando áudio para OpenAI Whisper…',
            detail: `Modelo: ${this.openaiSettings.whisperModel}`,
        });

        // Start timer
        const startTime = Date.now();
        let completed = false;

        const progressTimer = setInterval(() => {
            if (completed) return;
            const elapsed = (Date.now() - startTime) / 1000;
            const estimated = Math.min(90, 5 + 85 * (1 - Math.exp(-elapsed / 30)));
            const minutes = Math.floor(elapsed / 60);
            const seconds = Math.floor(elapsed % 60);
            const timeStr = minutes > 0 ? `${minutes}min ${seconds}s` : `${seconds}s`;

            onProgress({
                stage: 'transcribing',
                progress: Math.round(estimated),
                message: `☁️ Transcrevendo via OpenAI — ${Math.round(estimated)}%`,
                detail: `⏱️ ${timeStr} | ${this.openaiSettings.whisperModel}`,
            });
        }, 1000);

        try {
            const { invoke } = await import('@tauri-apps/api/core');
            const dataStr: string = await invoke('openai_transcribe', {
                audioPath,
                apiKey,
                model: this.openaiSettings.whisperModel,
            });

            completed = true;
            clearInterval(progressTimer);

            const data = JSON.parse(dataStr);
            const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

            // Parse segments from OpenAI response
            const segments = (data.segments || []).map((s: { start: number; end: number; text: string }) => ({
                start: s.start,
                end: s.end,
                text: s.text.trim(),
            }));

            onProgress({
                stage: 'transcribing',
                progress: 100,
                message: '✅ Transcrição concluída — 100%',
                detail: `${segments.length} segmentos | ⏱️ ${elapsed}s | OpenAI ${this.openaiSettings.whisperModel}`,
            });

            return {
                segments,
                fullText: data.text || segments.map((s: { text: string }) => s.text).join(' '),
                language: data.language || 'unknown',
                duration: data.duration || 0,
            };
        } catch (err: any) {
            completed = true;
            clearInterval(progressTimer);
            throw new Error(`Falha na transcrição OpenAI (Backend): ${err?.message || err}`);
        }
    }
}

// ─── OpenAI GPT Service (implements IOllamaService interface) ─────

export class OpenAIGPTService implements IOllamaService {
    private openaiSettings: OpenAISettings;

    constructor(openaiSettings: OpenAISettings) {
        this.openaiSettings = openaiSettings;
    }

    updateSettings(settings: OpenAISettings) {
        this.openaiSettings = settings;
    }

    async checkHealth(_settings: OllamaSettings): Promise<{ ok: boolean; message: string }> {
        const apiKey = this.openaiSettings.apiKey;
        if (!apiKey || apiKey.trim().length === 0) {
            return { ok: false, message: 'Chave da API OpenAI não configurada.' };
        }

        try {
            const resp = await fetch(`${OPENAI_BASE}/models`, {
                headers: { 'Authorization': `Bearer ${apiKey}` },
            });

            if (resp.status === 401) {
                return { ok: false, message: 'Chave da API inválida.' };
            }

            if (!resp.ok) {
                return { ok: false, message: `Erro ao conectar: HTTP ${resp.status}` };
            }

            return {
                ok: true,
                message: `OpenAI API conectada. Modelo GPT: ${this.openaiSettings.gptModel}`,
            };
        } catch (err) {
            return { ok: false, message: `Erro de conexão: ${err}` };
        }
    }

    async summarize(
        transcription: string,
        _settings: OllamaSettings,
        onProgress: (progress: PipelineProgress) => void
    ): Promise<SummaryResult> {
        const apiKey = this.openaiSettings.apiKey;

        onProgress({
            stage: 'summarizing',
            progress: 0,
            message: '☁️ Conectando ao OpenAI GPT…',
            detail: `Modelo: ${this.openaiSettings.gptModel} | Temp: ${this.openaiSettings.temperature}`,
        });

        const startTime = Date.now();
        let completed = false;
        const textLen = transcription.length;

        const progressTimer = setInterval(() => {
            if (completed) return;
            const elapsed = (Date.now() - startTime) / 1000;
            const estimated = Math.min(90, 5 + 85 * (1 - Math.exp(-elapsed / 30)));
            const minutes = Math.floor(elapsed / 60);
            const seconds = Math.floor(elapsed % 60);
            const timeStr = minutes > 0 ? `${minutes}min ${seconds}s` : `${seconds}s`;

            onProgress({
                stage: 'summarizing',
                progress: Math.round(estimated),
                message: `☁️ Gerando relatório com GPT — ${Math.round(estimated)}%`,
                detail: `⏱️ ${timeStr} | ${this.openaiSettings.gptModel} | ${(textLen / 1000).toFixed(1)}k caracteres`,
            });
        }, 1000);

        try {
            const systemPrompt = this.openaiSettings.systemPrompt ||
                'Você é um assistente especializado em gerar relatórios completos e detalhados de gravações de áudio (reuniões, conversas, aulas, podcasts, entrevistas) em português do Brasil.';

            const userPrompt = `Analise a transcrição da gravação abaixo e retorne APENAS um objeto JSON válido com exatamente esta estrutura:

{
  "summary": "Relatório completo e detalhado da gravação em 5+ parágrafos. Deve ser uma ata/relatório profissional, não um resumo curto.",
  "key_points": ["Ponto principal 1", "Ponto principal 2", ...],
  "next_steps": [{"text": "Próximo passo 1", "done": false}, ...]
}

Regras:
- Responda SOMENTE com o JSON, sem texto adicional
- "summary" deve ser um RELATÓRIO DETALHADO com 5+ parágrafos longos separados por \n\n
- Cada parágrafo deve ter no mínimo 3 frases completas
- Inclua: contexto geral, temas discutidos em detalhe, dados específicos, nomes, datas, números
- Preserve citações indiretas relevantes
- Se houver diarização (identificação de falantes), mencione quem disse o quê
- "key_points" deve ter 5–10 pontos-chave detalhados
- "next_steps" deve ter 2–7 ações concretas, todas com "done": false
- Use português brasileiro

Transcrição:
${transcription}`;

            const resp = await fetch(`${OPENAI_BASE}/chat/completions`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: this.openaiSettings.gptModel,
                    temperature: this.openaiSettings.temperature,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt },
                    ],
                    response_format: { type: 'json_object' },
                }),
            });

            completed = true;
            clearInterval(progressTimer);

            if (!resp.ok) {
                const errorBody = await resp.text();
                throw new Error(`OpenAI API erro ${resp.status}: ${errorBody}`);
            }

            const data = await resp.json();
            const content = data.choices?.[0]?.message?.content || '{}';

            const parsed = JSON.parse(content);
            const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

            const result: SummaryResult = {
                summary: parsed.summary || 'Relatório não disponível.',
                keyPoints: parsed.key_points || [],
                nextSteps: (parsed.next_steps || []).map((s: { text: string; done?: boolean }) => ({
                    text: s.text,
                    done: s.done || false,
                })),
            };

            onProgress({
                stage: 'summarizing',
                progress: 100,
                message: '✅ Relatório gerado — 100%',
                detail: `${result.keyPoints.length} pontos | ${result.nextSteps.length} passos | ⏱️ ${elapsed}s | ${this.openaiSettings.gptModel}`,
            });

            return result;
        } catch (err) {
            completed = true;
            clearInterval(progressTimer);
            throw new Error(`Falha ao gerar relatório via OpenAI: ${err}`);
        }
    }

    async testSummary(_settings: OllamaSettings): Promise<{ ok: boolean; message: string }> {
        const health = await this.checkHealth(_settings);
        if (!health.ok) return health;

        // Quick test: send a small request to verify model works
        try {
            const resp = await fetch(`${OPENAI_BASE}/chat/completions`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.openaiSettings.apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: this.openaiSettings.gptModel,
                    messages: [{ role: 'user', content: 'Responda com: OK' }],
                    max_tokens: 10,
                }),
            });

            if (!resp.ok) {
                const errorBody = await resp.text();
                return { ok: false, message: `Modelo "${this.openaiSettings.gptModel}" erro: ${errorBody}` };
            }

            return {
                ok: true,
                message: `OpenAI respondendo. Modelo "${this.openaiSettings.gptModel}" pronto para gerar relatórios.`,
            };
        } catch (err) {
            return { ok: false, message: `Erro ao testar modelo: ${err}` };
        }
    }
}
