import { useState, useEffect, useCallback, useRef } from 'react';
import { Toaster } from 'react-hot-toast';
import toast from 'react-hot-toast';
import type { Meeting, Settings, PipelineProgress } from './types';
import {
  loadMeetingsAsync,
  saveMeetingsAsync,
  loadSelectedIdAsync,
  saveSelectedIdAsync,
  loadSettingsAsync,
  saveSettingsAsync,
  deleteMeeting,
  createMockMeeting,
  createMeetingFromAudio,
  retryMeeting,
} from './services';
import { audioService, RUNTIME_MODE, updateAIProvider } from './services/index';
import Sidebar from './components/Sidebar';
import SummaryView from './components/SummaryView';
import KeyPointsPanel from './components/KeyPointsPanel';
import NextStepsPanel from './components/NextStepsPanel';
import SettingsModal from './components/SettingsModal';
import RecordingBar from './components/RecordingBar';

export default function App() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<Settings>({
    aiProvider: 'local',
    whisper: { engine: 'whisper.cpp (CLI)', exePath: '', modelPath: '', language: 'auto', threads: 4 },
    ollama: { baseUrl: 'http://localhost:11434', model: 'gemma3:4b', temperature: 0.2, systemPrompt: '' },
    openai: { apiKey: '', gptModel: 'gpt-4.1', whisperModel: 'gpt-4o-transcribe-diarize', temperature: 0.2, systemPrompt: '' },
    storage: { recordingsDir: '', recordingSource: 'both' },
  });
  const [pipelineProgress, setPipelineProgress] = useState<PipelineProgress | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const dataLoadedRef = useRef(false);
  const selectedMeeting = meetings.find((m) => m.id === selectedId) ?? null;

  // ─── Async Data Initialization ─────────────────────────────

  useEffect(() => {
    async function init() {
      try {
        console.log(`[MeetAI] Initializing data (${RUNTIME_MODE} mode)…`);
        const [loadedMeetings, loadedSettings, loadedId] = await Promise.all([
          loadMeetingsAsync(),
          loadSettingsAsync(),
          loadSelectedIdAsync(),
        ]);
        setMeetings(loadedMeetings);
        setSettings(loadedSettings);
        setSelectedId(loadedId);
        updateAIProvider(loadedSettings);
        console.log(`[MeetAI] Loaded ${loadedMeetings.length} meetings, selected: ${loadedId}`);
      } catch (e) {
        console.error('[MeetAI] Init error:', e);
        toast.error('Erro ao carregar dados');
      }
      dataLoadedRef.current = true;
      setIsLoading(false);
    }
    init();
  }, []);

  // ─── Persist meetings on change (after initial load) ───────

  useEffect(() => {
    if (dataLoadedRef.current) {
      saveMeetingsAsync(meetings);
    }
  }, [meetings]);

  // ─── Persist selected id on change (after initial load) ────

  useEffect(() => {
    if (dataLoadedRef.current) {
      saveSelectedIdAsync(selectedId);
    }
  }, [selectedId]);

  // ─── Update a meeting in state ─────────────────────────────

  const updateMeeting = useCallback((updated: Meeting) => {
    setMeetings((prev) => {
      const exists = prev.some((m) => m.id === updated.id);
      if (exists) {
        return prev.map((m) => (m.id === updated.id ? updated : m));
      }
      return [updated, ...prev];
    });
  }, []);

  // ─── Recording Flow ──────────────────────────────────────────

  async function handleStartRecording() {
    if (isRecording) return;

    // ── Check if AI provider is configured before recording ──
    if (settings.aiProvider === 'openai') {
      if (!settings.openai.apiKey || settings.openai.apiKey.trim().length === 0) {
        toast.error('⚠️ Configure sua API Key da OpenAI antes de gravar. Clique em ⚙️ Configurações → OpenAI.', { id: 'config-error', duration: 5000 });
        setShowSettings(true);
        return;
      }
    } else {
      // Local mode: need whisper configured
      if (!settings.whisper.exePath || !settings.whisper.modelPath) {
        toast.error('⚠️ Configure o Whisper e Ollama antes de gravar, ou troque para o modo OpenAI em ⚙️ Configurações.', { id: 'config-error', duration: 5000 });
        setShowSettings(true);
        return;
      }
    }

    try {
      const now = new Date();
      const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const recordingsDir = settings.storage.recordingsDir || await getDefaultRecordingsDir();
      const sep = recordingsDir.endsWith('\\') || recordingsDir.endsWith('/') ? '' : '\\';
      const outputPath = `${recordingsDir}${sep}meetai_${timestamp}.wav`;

      toast.loading('Iniciando gravação…', { id: 'recording' });

      const source = settings.storage.recordingSource || 'both';
      await audioService.startRecording(outputPath, source);
      setIsRecording(true);
      toast.success('🎙️ Gravação iniciada! Fale agora.', { id: 'recording' });
    } catch (err) {
      toast.error(`Erro ao iniciar gravação: ${err instanceof Error ? err.message : err}`, { id: 'recording' });
      setIsRecording(false);
    }
  }

  async function handleStopRecording() {
    if (!isRecording) return;

    try {
      toast.loading('Parando gravação…', { id: 'recording' });
      const audioPath = await audioService.stopRecording();
      setIsRecording(false);
      toast.success('Gravação salva! Iniciando processamento…', { id: 'recording' });

      const meeting = await createMeetingFromAudio(
        audioPath,
        settings,
        (m) => {
          updateMeeting(m);
          setSelectedId(m.id);
        },
        (progress) => {
          setPipelineProgress(progress);
        },
        `Reunião ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
      );

      setPipelineProgress(null);

      if (meeting.status === 'ready') {
        toast.success('Reunião processada com sucesso!', { id: 'pipeline' });
      } else if (meeting.status === 'error') {
        toast.error(`Erro: ${meeting.errorMessage || 'Erro ao processar'}`, { id: 'pipeline' });
      }
    } catch (err) {
      setIsRecording(false);
      toast.error(`Erro ao parar gravação: ${err instanceof Error ? err.message : err}`, { id: 'recording' });
    }
  }

  // ─── Import Audio Flow ───────────────────────────────────────

  async function handleImportAudio() {
    // ── Check if AI provider is configured before importing ──
    if (settings.aiProvider === 'openai') {
      if (!settings.openai.apiKey || settings.openai.apiKey.trim().length === 0) {
        toast.error('⚠️ Configure sua API Key da OpenAI antes de importar. Clique em ⚙️ Configurações → OpenAI.', { id: 'config-error', duration: 5000 });
        setShowSettings(true);
        return;
      }
    } else {
      if (!settings.whisper.exePath || !settings.whisper.modelPath) {
        toast.error('⚠️ Configure o Whisper e Ollama antes de importar, ou troque para o modo OpenAI em ⚙️ Configurações.', { id: 'config-error', duration: 5000 });
        setShowSettings(true);
        return;
      }
    }

    try {
      let audioPath: string | null = null;

      if (RUNTIME_MODE === 'tauri') {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const selected = await open({
          title: 'Selecionar arquivo de áudio',
          filters: [
            {
              name: 'Arquivos de Áudio',
              extensions: ['wav', 'mp3', 'm4a', 'ogg', 'webm', 'flac', 'aac', 'wma'],
            },
          ],
        });
        if (selected) {
          audioPath = selected as string;
        }
      } else {
        audioPath = 'C:\\mock\\imported-audio.wav';
        toast('📁 Arquivo simulado selecionado (modo browser)', { icon: 'ℹ️' });
      }

      if (!audioPath) return;

      toast.loading('Processando áudio importado…', { id: 'import' });

      const meeting = await createMeetingFromAudio(
        audioPath,
        settings,
        (m) => {
          updateMeeting(m);
          setSelectedId(m.id);
        },
        (progress) => {
          setPipelineProgress(progress);
        }
      );

      setPipelineProgress(null);

      if (meeting.status === 'ready') {
        toast.success('Áudio importado e processado!', { id: 'import' });
      } else if (meeting.status === 'error') {
        toast.error(`Erro: ${meeting.errorMessage || 'Erro ao processar'}`, { id: 'import' });
      }
    } catch (err) {
      toast.error(`Erro ao importar áudio: ${err instanceof Error ? err.message : err}`, { id: 'import' });
    }
  }

  // ─── Mock Meeting Flow (kept for testing) ────────────────────

  async function handleNewMeeting(simulateError = false) {
    toast.loading('Criando reunião…', { id: 'creating' });

    const meeting = await createMockMeeting(
      settings,
      (m) => {
        updateMeeting(m);
        setSelectedId(m.id);
      },
      (progress) => {
        setPipelineProgress(progress);
      },
      simulateError
    );

    setPipelineProgress(null);

    if (meeting.status === 'ready') {
      toast.success('Reunião processada com sucesso!', { id: 'creating' });
    } else if (meeting.status === 'error') {
      toast.error('Erro ao processar reunião', { id: 'creating' });
    }
  }

  // Handle retry
  async function handleRetry(meeting: Meeting) {
    toast.loading('Reprocessando…', { id: 'retry' });

    const result = await retryMeeting(
      meeting,
      settings,
      (updated) => {
        updateMeeting(updated);
      },
      (progress) => {
        setPipelineProgress(progress);
      }
    );

    setPipelineProgress(null);

    if (result.status === 'ready') {
      toast.success('Reunião reprocessada!', { id: 'retry' });
    } else {
      toast.error(`Erro: ${result.errorMessage || 'Erro no reprocessamento'}`, { id: 'retry' });
    }
  }

  // Handle delete
  function handleDeleteMeeting(id: string) {
    const updated = deleteMeeting(meetings, id);
    setMeetings(updated);
    if (selectedId === id) {
      setSelectedId(updated.length > 0 ? updated[0].id : null);
    }
    toast.success('Reunião removida');
  }

  // Handle summary change
  function handleSummaryChange(summary: string) {
    if (!selectedId) return;
    setMeetings((prev) =>
      prev.map((m) => (m.id === selectedId ? { ...m, summary } : m))
    );
  }

  // Handle key points change
  function handleKeyPointsChange(points: string[]) {
    if (!selectedId) return;
    setMeetings((prev) =>
      prev.map((m) => (m.id === selectedId ? { ...m, keyPoints: points } : m))
    );
  }

  // Handle next steps change
  function handleNextStepsChange(steps: { text: string; done: boolean }[]) {
    if (!selectedId) return;
    setMeetings((prev) =>
      prev.map((m) => (m.id === selectedId ? { ...m, nextSteps: steps } : m))
    );
  }

  // Handle settings save (async)
  function handleSettingsSave(newSettings: Settings) {
    setSettings(newSettings);
    saveSettingsAsync(newSettings);
    updateAIProvider(newSettings);
  }

  const isReady = selectedMeeting?.status === 'ready';
  const notConfigured = settings.aiProvider === 'openai'
    ? !settings.openai.apiKey || settings.openai.apiKey.trim().length === 0
    : !settings.whisper.exePath || !settings.whisper.modelPath;

  // ─── Loading State ─────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="app-loading">
        <div className="app-loading__spinner" />
        <div className="app-loading__text">Carregando MeetAI…</div>
        <div className="app-loading__sub">
          {RUNTIME_MODE === 'tauri' ? 'Conectando ao banco de dados…' : 'Carregando dados locais…'}
        </div>
      </div>
    );
  }

  // ─── Main UI ───────────────────────────────────────────────

  return (
    <>
      <Toaster
        position="bottom-right"
        toastOptions={{
          className: 'toast-custom',
          style: {
            background: '#1c1f2e',
            color: '#e8eaf0',
            border: '1px solid #2a2d3e',
            borderRadius: '8px',
            fontSize: '13px',
          },
        }}
      />

      {/* App Header */}
      <header className="app-header">
        <div className="app-header__brand">
          <div className="app-header__logo">M</div>
          <span className="app-header__title">MeetAI</span>
          {notConfigured && (
            <span
              className="status-pill status-pill--error"
              style={{ marginLeft: 8, cursor: 'pointer' }}
              onClick={() => setShowSettings(true)}
              title="Clique para configurar"
            >
              <span className="status-pill__dot" />
              {settings.aiProvider === 'openai' ? '⚠️ API Key não configurada' : '⚠️ Não configurado'}
            </span>
          )}
        </div>
        <div className="app-header__actions">
          <span className="runtime-badge">
            {RUNTIME_MODE === 'tauri' ? '🖥️ Desktop · SQLite' : '🌐 Browser · localStorage'}
          </span>
          <button className="btn-icon" onClick={() => setShowSettings(true)} title="Configurações" id="btn-settings">
            ⚙️
          </button>
        </div>
      </header>

      {/* Recording Bar */}
      <RecordingBar isRecording={isRecording} onStop={handleStopRecording} />

      {/* Pipeline Progress Bar */}
      {pipelineProgress && pipelineProgress.stage !== 'done' && pipelineProgress.stage !== 'idle' && (
        <div className="pipeline-bar">
          <div className="pipeline-bar__header">
            <span className="pipeline-bar__stage">
              {pipelineProgress.stage === 'transcribing' && '🎙️ TRANSCRIÇÃO'}
              {pipelineProgress.stage === 'summarizing' && '🤖 RELATÓRIO IA'}
              {pipelineProgress.stage === 'extracting' && '📋 EXTRAINDO'}
              {pipelineProgress.stage === 'error' && '❌ ERRO'}
            </span>
            <span className="pipeline-bar__percent">{pipelineProgress.progress}%</span>
          </div>
          <div className="pipeline-bar__track">
            <div
              className="pipeline-bar__fill"
              style={{ width: `${pipelineProgress.progress}%` }}
            />
          </div>
          <div className="pipeline-bar__info">
            <span className="pipeline-bar__message">{pipelineProgress.message}</span>
            {pipelineProgress.detail && (
              <span className="pipeline-bar__detail">{pipelineProgress.detail}</span>
            )}
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="app-layout">
        <Sidebar
          meetings={meetings}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onRecord={handleStartRecording}
          onImportAudio={handleImportAudio}
          onNewMeeting={() => handleNewMeeting(false)}
          onSimulateError={() => handleNewMeeting(true)}
          onDelete={handleDeleteMeeting}
          isRecording={isRecording}
        />

        <SummaryView meeting={selectedMeeting} onRetry={handleRetry} onChange={handleSummaryChange} />

        <div className="right-panel">
          <KeyPointsPanel
            points={isReady ? selectedMeeting!.keyPoints : []}
            onChange={handleKeyPointsChange}
            disabled={!isReady}
          />
          <NextStepsPanel
            steps={isReady ? selectedMeeting!.nextSteps : []}
            onChange={handleNextStepsChange}
            disabled={!isReady}
          />
        </div>
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={handleSettingsSave}
          onClose={() => setShowSettings(false)}
        />
      )}
    </>
  );
}

// ─── Helpers ───────────────────────────────────────────────────

let _cachedDefaultDir: string | null = null;

async function getDefaultRecordingsDir(): Promise<string> {
  if (_cachedDefaultDir) return _cachedDefaultDir;

  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      _cachedDefaultDir = await invoke<string>('get_default_recordings_dir');
      return _cachedDefaultDir;
    } catch (e) {
      console.warn('[MeetAI] Fallback recordings dir:', e);
    }
  }

  _cachedDefaultDir = 'C:\\Users\\Public\\MeetAI\\Recordings';
  return _cachedDefaultDir;
}
