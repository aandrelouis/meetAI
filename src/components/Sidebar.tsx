import type { Meeting } from '../types';

interface SidebarProps {
    meetings: Meeting[];
    selectedId: string | null;
    onSelect: (id: string) => void;
    onRecord: () => void;
    onImportAudio: () => void;
    onNewMeeting: () => void;
    onSimulateError: () => void;
    onDelete: (id: string) => void;
    isRecording: boolean;
}

function formatDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function statusLabel(s: Meeting['status']): string {
    switch (s) {
        case 'ready': return 'Pronta';
        case 'processing': return 'Processando…';
        case 'error': return 'Erro';
    }
}

export default function Sidebar({
    meetings,
    selectedId,
    onSelect,
    onRecord,
    onImportAudio,
    onNewMeeting,
    onSimulateError,
    onDelete,
    isRecording,
}: SidebarProps) {
    return (
        <aside className="sidebar">
            <div className="sidebar__header">
                <h2>Gravações</h2>
                <div className="sidebar__header-actions">
                    <button
                        className="btn-record"
                        onClick={onRecord}
                        disabled={isRecording}
                        id="btn-record"
                        title="Gravar reunião do microfone"
                    >
                        <span className="btn-record__icon">🎙️</span>
                        Gravar
                    </button>
                    <button
                        className="btn-import"
                        onClick={onImportAudio}
                        disabled={isRecording}
                        id="btn-import-audio"
                        title="Importar arquivo de áudio"
                    >
                        <span>📁</span>
                        Importar
                    </button>
                </div>
                <div className="sidebar__header-secondary">
                    <button
                        className="btn-secondary-small"
                        onClick={onNewMeeting}
                        disabled={isRecording}
                        id="btn-new-meeting"
                        title="Criar reunião com dados mock"
                    >
                        ＋ Mock
                    </button>
                    <button
                        className="btn-danger-outline btn-danger-outline--small"
                        onClick={onSimulateError}
                        disabled={isRecording}
                        title="Simular erro"
                        id="btn-simulate-error"
                    >
                        ⚡ Erro
                    </button>
                </div>
            </div>
            <div className="sidebar__list">
                {meetings.length === 0 && (
                    <div className="panel-placeholder">
                        <div className="panel-placeholder__icon">🎙️</div>
                        <div>Nenhuma gravação ainda</div>
                        <div className="panel-placeholder__hint">
                            Clique em "Gravar" ou "Importar" para começar
                        </div>
                    </div>
                )}
                {meetings.map((m) => (
                    <div
                        key={m.id}
                        className={`meeting-card${selectedId === m.id ? ' meeting-card--selected' : ''}`}
                        onClick={() => onSelect(m.id)}
                        id={`meeting-card-${m.id}`}
                    >
                        <div className="meeting-card__title">{m.title}</div>
                        <div className="meeting-card__date">{formatDate(m.createdAt)}</div>
                        {m.audioPath && (
                            <div className="meeting-card__audio-badge" title={m.audioPath}>🎧 Áudio</div>
                        )}
                        <div className="meeting-card__footer">
                            <span className={`status-pill status-pill--${m.status}`}>
                                <span className="status-pill__dot" />
                                {statusLabel(m.status)}
                            </span>
                        </div>
                        <button
                            className="meeting-card__menu"
                            onClick={(e) => {
                                e.stopPropagation();
                                onDelete(m.id);
                            }}
                            title="Deletar reunião"
                        >
                            🗑
                        </button>
                    </div>
                ))}
            </div>
        </aside>
    );
}
