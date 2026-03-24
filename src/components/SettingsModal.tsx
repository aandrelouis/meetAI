import { useState } from 'react';
import toast from 'react-hot-toast';
import type { Settings, AIProvider } from '../types';
import { saveSettingsAsync } from '../services';
import { whisperService, ollamaService, RUNTIME_MODE } from '../services/index';

interface SettingsModalProps {
    settings: Settings;
    onSave: (settings: Settings) => void;
    onClose: () => void;
}

type Tab = 'provider' | 'whisper' | 'ollama' | 'openai' | 'storage';

interface TestResult {
    ok: boolean;
    message: string;
}

const GPT_MODELS = [
    { value: 'gpt-4.1', label: 'GPT-4.1 — Mais capaz, ideal para atas detalhadas' },
    { value: 'gpt-4.1-mini', label: 'GPT-4.1 Mini — Rápido e econômico' },
    { value: 'gpt-4.1-nano', label: 'GPT-4.1 Nano — Ultra rápido, custo mínimo' },
    { value: 'gpt-4o', label: 'GPT-4o — Multimodal, alta qualidade' },
    { value: 'gpt-4o-mini', label: 'GPT-4o Mini — Equilibrado' },
    { value: 'o4-mini', label: 'O4 Mini — Raciocínio avançado, mais rápido' },
    { value: 'o3-mini', label: 'O3 Mini — Raciocínio avançado (legado)' },
];

const WHISPER_MODELS = [
    { value: 'gpt-4o-transcribe-diarize', label: 'GPT-4o Transcribe Diarize — Melhor qualidade, identifica falantes' },
    { value: 'gpt-4o-transcribe', label: 'GPT-4o Transcribe — Alta qualidade' },
    { value: 'gpt-4o-mini-transcribe', label: 'GPT-4o Mini Transcribe — Rápido e econômico' },
    { value: 'whisper-1', label: 'Whisper-1 — Modelo legado' },
];

export default function SettingsModal({ settings: initialSettings, onSave, onClose }: SettingsModalProps) {
    const [tab, setTab] = useState<Tab>('provider');
    const [settings, setSettings] = useState<Settings>(() => {
        // Ensure defaults for new fields
        return {
            ...initialSettings,
            aiProvider: initialSettings.aiProvider || 'local',
            openai: initialSettings.openai || {
                apiKey: '',
                gptModel: 'gpt-4.1',
                whisperModel: 'gpt-4o-transcribe-diarize',
                temperature: 0.2,
                systemPrompt: 'Você é um assistente que gera relatórios detalhados de reuniões em português.',
            },
        };
    });
    const [testing, setTesting] = useState<string | null>(null);
    const [testResult, setTestResult] = useState<Record<string, TestResult>>({});
    const [showApiKey, setShowApiKey] = useState(false);

    function updateWhisper<K extends keyof Settings['whisper']>(key: K, val: Settings['whisper'][K]) {
        setSettings((s) => ({ ...s, whisper: { ...s.whisper, [key]: val } }));
    }

    function updateOllama<K extends keyof Settings['ollama']>(key: K, val: Settings['ollama'][K]) {
        setSettings((s) => ({ ...s, ollama: { ...s.ollama, [key]: val } }));
    }

    function updateOpenAI<K extends keyof Settings['openai']>(key: K, val: Settings['openai'][K]) {
        setSettings((s) => ({ ...s, openai: { ...s.openai, [key]: val } }));
    }

    function updateStorage<K extends keyof Settings['storage']>(key: K, val: Settings['storage'][K]) {
        setSettings((s) => ({ ...s, storage: { ...s.storage, [key]: val } }));
    }

    function setProvider(provider: AIProvider) {
        setSettings((s) => ({ ...s, aiProvider: provider }));
    }

    async function runTest(name: string, fn: () => Promise<TestResult>) {
        setTesting(name);
        setTestResult((prev) => {
            const next = { ...prev };
            delete next[name];
            return next;
        });
        try {
            const result = await fn();
            setTestResult((prev) => ({ ...prev, [name]: result }));
        } catch {
            setTestResult((prev) => ({ ...prev, [name]: { ok: false, message: 'Erro inesperado.' } }));
        }
        setTesting(null);
    }

    function handleSave() {
        saveSettingsAsync(settings);
        onSave(settings);
        toast.success('Configurações salvas');
        onClose();
    }

    async function selectFile(field: 'exePath' | 'modelPath' | 'recordingsDir') {
        if (RUNTIME_MODE === 'tauri') {
            try {
                const { open } = await import('@tauri-apps/plugin-dialog');
                if (field === 'recordingsDir') {
                    const selected = await open({ directory: true, title: 'Selecionar pasta de gravações' });
                    if (selected) {
                        updateStorage('recordingsDir', selected as string);
                        toast.success('Pasta selecionada');
                    }
                } else {
                    const filters = field === 'exePath'
                        ? [{ name: 'Executável', extensions: ['exe'] }]
                        : [{ name: 'Modelo Whisper', extensions: ['bin', 'gguf'] }];
                    const selected = await open({
                        title: field === 'exePath' ? 'Selecionar executável whisper.cpp' : 'Selecionar modelo Whisper',
                        filters,
                    });
                    if (selected) {
                        updateWhisper(field, selected as string);
                        toast.success('Arquivo selecionado');
                    }
                }
            } catch (err) {
                toast.error(`Erro ao abrir seletor: ${err}`);
            }
        } else {
            // Browser fallback (mock)
            const fakePaths: Record<string, string> = {
                exePath: 'C:\\whisper\\main.exe',
                modelPath: 'C:\\whisper\\models\\ggml-large-v3.bin',
                recordingsDir: 'C:\\Users\\Meetings\\Recordings',
            };
            if (field === 'recordingsDir') {
                updateStorage(field, fakePaths[field]);
            } else {
                updateWhisper(field, fakePaths[field]);
            }
            toast.success('Caminho selecionado (mock)');
        }
    }

    // Test OpenAI connection directly from the form (not using the service instances since they may not have the latest key yet)
    async function testOpenAIConnection() {
        const apiKey = settings.openai.apiKey;
        if (!apiKey || apiKey.trim().length === 0) {
            return { ok: false, message: 'Insira a chave da API OpenAI.' };
        }
        try {
            const resp = await fetch('https://api.openai.com/v1/models', {
                headers: { 'Authorization': `Bearer ${apiKey}` },
            });
            if (resp.status === 401) {
                return { ok: false, message: 'Chave inválida. Verifique sua OpenAI API Key.' };
            }
            if (!resp.ok) {
                return { ok: false, message: `Erro HTTP ${resp.status}` };
            }
            return { ok: true, message: `Conexão OK! Modelos: ${settings.openai.gptModel} (GPT) + ${settings.openai.whisperModel} (Whisper)` };
        } catch (err) {
            return { ok: false, message: `Erro de conexão: ${err}` };
        }
    }

    const isOpenAI = settings.aiProvider === 'openai';

    return (
        <div className="modal-overlay" onClick={onClose} id="settings-modal">
            <div className="modal modal--wide" onClick={(e) => e.stopPropagation()}>
                <div className="modal__header">
                    <h2 className="modal__title">⚙️ Configurações</h2>
                    <button className="modal__close" onClick={onClose}>✕</button>
                </div>

                <div className="modal__tabs">
                    <button className={`modal__tab${tab === 'provider' ? ' modal__tab--active' : ''}`} onClick={() => setTab('provider')}>
                        🔌 Provedor IA
                    </button>
                    {!isOpenAI && (
                        <>
                            <button className={`modal__tab${tab === 'whisper' ? ' modal__tab--active' : ''}`} onClick={() => setTab('whisper')}>
                                🎙️ Whisper
                            </button>
                            <button className={`modal__tab${tab === 'ollama' ? ' modal__tab--active' : ''}`} onClick={() => setTab('ollama')}>
                                🤖 Ollama
                            </button>
                        </>
                    )}
                    {isOpenAI && (
                        <button className={`modal__tab${tab === 'openai' ? ' modal__tab--active' : ''}`} onClick={() => setTab('openai')}>
                            ✨ OpenAI
                        </button>
                    )}
                    <button className={`modal__tab${tab === 'storage' ? ' modal__tab--active' : ''}`} onClick={() => setTab('storage')}>
                        📁 Armazenamento
                    </button>
                </div>

                <div className="modal__body">
                    {tab === 'provider' && (
                        <>
                            <div className="provider-section">
                                <h3 className="provider-section__title">Modo de IA</h3>
                                <p className="provider-section__desc">
                                    Escolha entre modelos locais (Whisper + Ollama) ou APIs online da OpenAI.
                                </p>

                                <div className="provider-cards">
                                    <button
                                        className={`provider-card${!isOpenAI ? ' provider-card--active' : ''}`}
                                        onClick={() => setProvider('local')}
                                    >
                                        <div className="provider-card__icon">🖥️</div>
                                        <div className="provider-card__content">
                                            <div className="provider-card__name">Modelos Locais</div>
                                            <div className="provider-card__desc">
                                                Whisper.cpp para transcrição + Ollama para relatórios.
                                                Tudo roda localmente, sem custo de API.
                                            </div>
                                            <div className="provider-card__tags">
                                                <span className="provider-tag provider-tag--green">Gratuito</span>
                                                <span className="provider-tag provider-tag--blue">Privado</span>
                                                <span className="provider-tag provider-tag--gray">Requer GPU</span>
                                            </div>
                                        </div>
                                        {!isOpenAI && <div className="provider-card__check">✓</div>}
                                    </button>

                                    <button
                                        className={`provider-card${isOpenAI ? ' provider-card--active' : ''}`}
                                        onClick={() => { setProvider('openai'); setTab('openai'); }}
                                    >
                                        <div className="provider-card__icon">☁️</div>
                                        <div className="provider-card__content">
                                            <div className="provider-card__name">OpenAI (API Online)</div>
                                            <div className="provider-card__desc">
                                                Whisper API para transcrição + GPT para relatórios.
                                                Rápido e preciso, requer chave de API.
                                            </div>
                                            <div className="provider-card__tags">
                                                <span className="provider-tag provider-tag--yellow">Pago por uso</span>
                                                <span className="provider-tag provider-tag--purple">Mais rápido</span>
                                                <span className="provider-tag provider-tag--blue">Sem GPU</span>
                                            </div>
                                        </div>
                                        {isOpenAI && <div className="provider-card__check">✓</div>}
                                    </button>
                                </div>
                            </div>

                            <div className="provider-status">
                                <div className="provider-status__indicator">
                                    <span className={`provider-status__dot provider-status__dot--${isOpenAI ? 'openai' : 'local'}`}></span>
                                    <span className="provider-status__text">
                                        Modo ativo: <strong>{isOpenAI ? 'OpenAI (API Online)' : 'Modelos Locais'}</strong>
                                    </span>
                                </div>
                            </div>
                        </>
                    )}

                    {tab === 'whisper' && (
                        <>
                            <div className="form-group">
                                <label>Engine</label>
                                <select className="form-select" value={settings.whisper.engine} onChange={(e) => updateWhisper('engine', e.target.value)}>
                                    <option value="whisper.cpp (CLI)">whisper.cpp (CLI)</option>
                                </select>
                            </div>

                            <div className="form-group">
                                <label>Caminho do Executável</label>
                                <div className="form-row">
                                    <div className="form-group">
                                        <input className="form-input" value={settings.whisper.exePath} onChange={(e) => updateWhisper('exePath', e.target.value)} placeholder="C:\whisper\main.exe" />
                                    </div>
                                    <button className="btn-select-file" onClick={() => selectFile('exePath')}>Selecionar…</button>
                                </div>
                            </div>

                            <div className="form-group">
                                <label>Caminho do Modelo</label>
                                <div className="form-row">
                                    <div className="form-group">
                                        <input className="form-input" value={settings.whisper.modelPath} onChange={(e) => updateWhisper('modelPath', e.target.value)} placeholder="C:\whisper\models\ggml-large.bin" />
                                    </div>
                                    <button className="btn-select-file" onClick={() => selectFile('modelPath')}>Selecionar…</button>
                                </div>
                            </div>

                            <div className="form-group">
                                <label>Idioma</label>
                                <select className="form-select" value={settings.whisper.language} onChange={(e) => updateWhisper('language', e.target.value)}>
                                    <option value="auto">Auto-detectar</option>
                                    <option value="pt">Português</option>
                                    <option value="en">English</option>
                                </select>
                            </div>

                            <div className="form-group">
                                <label>Threads</label>
                                <input className="form-input" type="number" min={1} max={32} value={settings.whisper.threads} onChange={(e) => updateWhisper('threads', parseInt(e.target.value) || 1)} />
                            </div>

                            <div className="form-actions">
                                <button className="btn-test" disabled={testing !== null} onClick={() => runTest('whisper', () => whisperService.checkHealth(settings.whisper))}>
                                    {testing === 'whisper' ? '⏳ Testando…' : '▶ Testar Whisper'}
                                </button>
                            </div>

                            {testResult.whisper && (
                                <div className={`test-result test-result--${testResult.whisper.ok ? 'ok' : 'error'}`}>
                                    <span className="test-result__icon">{testResult.whisper.ok ? '✅' : '❌'}</span>
                                    <span>{testResult.whisper.message}</span>
                                </div>
                            )}
                        </>
                    )}

                    {tab === 'ollama' && (
                        <>
                            <div className="form-group">
                                <label>Ollama URL</label>
                                <input className="form-input" value={settings.ollama.baseUrl} onChange={(e) => updateOllama('baseUrl', e.target.value)} placeholder="http://localhost:11434" />
                            </div>

                            <div className="form-group">
                                <label>Modelo</label>
                                <input className="form-input" value={settings.ollama.model} onChange={(e) => updateOllama('model', e.target.value)} placeholder="gemma3:4b" />
                            </div>

                            <div className="form-group">
                                <label>Temperatura: {settings.ollama.temperature.toFixed(1)}</label>
                                <div className="form-slider-wrap">
                                    <input
                                        type="range"
                                        className="form-slider"
                                        min={0}
                                        max={2}
                                        step={0.1}
                                        value={settings.ollama.temperature}
                                        onChange={(e) => updateOllama('temperature', parseFloat(e.target.value))}
                                    />
                                    <span className="form-slider__value">{settings.ollama.temperature.toFixed(1)}</span>
                                </div>
                            </div>

                            <div className="form-group">
                                <label>System Prompt</label>
                                <textarea
                                    className="form-input form-input--textarea"
                                    value={settings.ollama.systemPrompt}
                                    onChange={(e) => updateOllama('systemPrompt', e.target.value)}
                                    placeholder="Prompt do sistema…"
                                />
                            </div>

                            <div className="form-actions">
                                <button className="btn-test" disabled={testing !== null} onClick={() => runTest('ollama', () => ollamaService.checkHealth(settings.ollama))}>
                                    {testing === 'ollama' ? '⏳ Verificando…' : '▶ Verificar Ollama'}
                                </button>
                                <button className="btn-test" disabled={testing !== null} onClick={() => runTest('ollamaSummary', () => ollamaService.testSummary(settings.ollama))}>
                                    {testing === 'ollamaSummary' ? '⏳ Testando…' : '▶ Testar Relatório'}
                                </button>
                            </div>

                            {testResult.ollama && (
                                <div className={`test-result test-result--${testResult.ollama.ok ? 'ok' : 'error'}`}>
                                    <span className="test-result__icon">{testResult.ollama.ok ? '✅' : '❌'}</span>
                                    <span>{testResult.ollama.message}</span>
                                </div>
                            )}
                            {testResult.ollamaSummary && (
                                <div className={`test-result test-result--${testResult.ollamaSummary.ok ? 'ok' : 'error'}`}>
                                    <span className="test-result__icon">{testResult.ollamaSummary.ok ? '✅' : '❌'}</span>
                                    <span>{testResult.ollamaSummary.message}</span>
                                </div>
                            )}
                        </>
                    )}

                    {tab === 'openai' && (
                        <>
                            <div className="openai-header">
                                <div className="openai-header__icon">✨</div>
                                <div>
                                    <h3 className="openai-header__title">Configuração OpenAI</h3>
                                    <p className="openai-header__desc">Configure sua chave de API e selecione os modelos para transcrição e relatório.</p>
                                </div>
                            </div>

                            <div className="form-group">
                                <label>🔑 Chave da API (API Key)</label>
                                <div className="form-row">
                                    <div className="form-group">
                                        <input
                                            className="form-input form-input--api-key"
                                            type={showApiKey ? 'text' : 'password'}
                                            value={settings.openai.apiKey}
                                            onChange={(e) => updateOpenAI('apiKey', e.target.value)}
                                            placeholder="sk-..."
                                            autoComplete="off"
                                        />
                                    </div>
                                    <button
                                        className="btn-select-file"
                                        onClick={() => setShowApiKey(!showApiKey)}
                                        title={showApiKey ? 'Ocultar' : 'Mostrar'}
                                    >
                                        {showApiKey ? '🙈 Ocultar' : '👁️ Mostrar'}
                                    </button>
                                </div>
                                <div className="form-hint">
                                    Obtenha sua chave em{' '}
                                    <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="form-link">
                                        platform.openai.com/api-keys
                                    </a>
                                </div>
                            </div>

                            <div className="form-divider"></div>

                            <div className="form-group">
                                <label>🤖 Modelo GPT (Relatórios)</label>
                                <select
                                    className="form-select"
                                    value={settings.openai.gptModel}
                                    onChange={(e) => updateOpenAI('gptModel', e.target.value)}
                                >
                                    {GPT_MODELS.map((m) => (
                                        <option key={m.value} value={m.value}>{m.label}</option>
                                    ))}
                                </select>
                                <div className="form-hint">
                                    {settings.openai.gptModel === 'gpt-4.1' && 'Modelo mais capaz. Ideal para atas de reunião detalhadas.'}
                                    {settings.openai.gptModel === 'gpt-4.1-mini' && 'Boa qualidade com custo equilibrado.'}
                                    {settings.openai.gptModel === 'gpt-4.1-nano' && 'Ultra rápido, ideal para relatórios simples.'}
                                    {settings.openai.gptModel === 'gpt-4o' && 'Modelo multimodal de alta qualidade.'}
                                    {settings.openai.gptModel === 'gpt-4o-mini' && 'Equilibrado entre qualidade e custo.'}
                                    {settings.openai.gptModel === 'o4-mini' && 'Raciocínio avançado e mais rápido que o3-mini. Ideal para análises complexas.'}
                                    {settings.openai.gptModel === 'o3-mini' && 'Raciocínio avançado (legado). Prefira o4-mini para melhor desempenho.'}
                                </div>
                            </div>

                            <div className="form-group">
                                <label>🎙️ Modelo Whisper (Transcrição)</label>
                                <select
                                    className="form-select"
                                    value={settings.openai.whisperModel}
                                    onChange={(e) => updateOpenAI('whisperModel', e.target.value)}
                                >
                                    {WHISPER_MODELS.map((m) => (
                                        <option key={m.value} value={m.value}>{m.label}</option>
                                    ))}
                                </select>
                                <div className="form-hint">
                                    {settings.openai.whisperModel === 'gpt-4o-transcribe-diarize' && 'Melhor qualidade! Identifica e separa os falantes automaticamente (diarização).'}
                                    {settings.openai.whisperModel === 'gpt-4o-transcribe' && 'Alta qualidade de transcrição sem identificação de falantes.'}
                                    {settings.openai.whisperModel === 'gpt-4o-mini-transcribe' && 'Transcrição rápida e econômica.'}
                                    {settings.openai.whisperModel === 'whisper-1' && 'Modelo legado. Use os modelos GPT-4o Transcribe para melhor qualidade.'}
                                </div>
                            </div>

                            <div className="form-group">
                                <label>🌡️ Temperatura: {settings.openai.temperature.toFixed(1)}</label>
                                <div className="form-slider-wrap">
                                    <input
                                        type="range"
                                        className="form-slider"
                                        min={0}
                                        max={2}
                                        step={0.1}
                                        value={settings.openai.temperature}
                                        onChange={(e) => updateOpenAI('temperature', parseFloat(e.target.value))}
                                    />
                                    <span className="form-slider__value">{settings.openai.temperature.toFixed(1)}</span>
                                </div>
                                <div className="form-hint">
                                    0 = mais determinístico e consistente · 2 = mais criativo e variado
                                </div>
                            </div>

                            <div className="form-group">
                                <label>📝 System Prompt</label>
                                <textarea
                                    className="form-input form-input--textarea"
                                    value={settings.openai.systemPrompt}
                                    onChange={(e) => updateOpenAI('systemPrompt', e.target.value)}
                                    placeholder="Prompt do sistema para o GPT…"
                                />
                            </div>

                            <div className="form-actions">
                                <button
                                    className="btn-test btn-test--openai"
                                    disabled={testing !== null}
                                    onClick={() => runTest('openai', testOpenAIConnection)}
                                >
                                    {testing === 'openai' ? '⏳ Verificando…' : '☁️ Testar Conexão OpenAI'}
                                </button>
                            </div>

                            {testResult.openai && (
                                <div className={`test-result test-result--${testResult.openai.ok ? 'ok' : 'error'}`}>
                                    <span className="test-result__icon">{testResult.openai.ok ? '✅' : '❌'}</span>
                                    <span>{testResult.openai.message}</span>
                                </div>
                            )}
                        </>
                    )}

                    {tab === 'storage' && (
                        <>
                            <div className="form-group">
                                <label>Fonte de Gravação</label>
                                <select
                                    className="form-select"
                                    value={settings.storage.recordingSource || 'both'}
                                    onChange={(e) => updateStorage('recordingSource', e.target.value as 'microphone' | 'system' | 'both')}
                                    id="select-recording-source"
                                >
                                    <option value="microphone">🎙️ Apenas Microfone — sua voz</option>
                                    <option value="system">🔊 Apenas Áudio do Sistema — voz dos outros (loopback)</option>
                                    <option value="both">🎙️+🔊 Ambos (Recomendado) — microfone + áudio do sistema</option>
                                </select>
                                <div className="form-hint">
                                    {settings.storage.recordingSource === 'microphone' && 'Grava apenas do seu microfone. Use para narração ou gravação pessoal.'}
                                    {settings.storage.recordingSource === 'system' && 'Grava o áudio do sistema (o que sai dos alto-falantes). Captura a voz dos outros participantes da reunião.'}
                                    {(settings.storage.recordingSource === 'both' || !settings.storage.recordingSource) && 'Grava seu microfone + áudio do sistema simultaneamente. Ideal para reuniões online — captura todos os participantes.'}
                                </div>
                            </div>

                            <div className="form-group">
                                <label>Pasta de Gravações</label>
                                <div className="form-row">
                                    <div className="form-group">
                                        <input className="form-input" value={settings.storage.recordingsDir} onChange={(e) => updateStorage('recordingsDir', e.target.value)} placeholder="C:\Users\Meetings\Recordings" />
                                    </div>
                                    <button className="btn-select-file" onClick={() => selectFile('recordingsDir')}>Selecionar pasta…</button>
                                </div>
                            </div>

                            <div className="form-actions">
                                <button className="btn-test" onClick={() => toast.success('Pasta aberta (mock)')}>
                                    📂 Abrir pasta
                                </button>
                                <button className="btn-test" onClick={() => toast.success('Arquivos temporários limpos (mock)')}>
                                    🧹 Limpar temporários
                                </button>
                            </div>
                        </>
                    )}
                </div>

                <div className="modal__footer">
                    <button className="btn-cancel" onClick={onClose}>Cancelar</button>
                    <button className="btn-save" onClick={handleSave}>Salvar</button>
                </div>
            </div>
        </div>
    );
}
