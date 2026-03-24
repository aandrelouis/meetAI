import { useState, useEffect } from 'react';
import type { Meeting } from '../types';

interface SummaryViewProps {
    meeting: Meeting | null;
    onRetry: (meeting: Meeting) => void;
    onChange?: (newSummary: string) => void;
}

export default function SummaryView({ meeting, onRetry, onChange }: SummaryViewProps) {
    const [isEditing, setIsEditing] = useState(false);
    const [editText, setEditText] = useState('');

    useEffect(() => {
        if (meeting && !isEditing) {
            setEditText(meeting.summary);
        }
    }, [meeting, isEditing]);

    if (!meeting) {
        return (
            <div className="main-content">
                <div className="placeholder">
                    <div className="placeholder__icon">📋</div>
                    <div className="placeholder__text">Selecione uma reunião para ver o relatório</div>
                </div>
            </div>
        );
    }

    if (meeting.status === 'processing') {
        return (
            <div className="main-content">
                <div className="skeleton">
                    <div className="skeleton__header">
                        <div className="skeleton__spinner" />
                        <span className="skeleton__label">Gerando relatório…</span>
                    </div>
                    <div className="skeleton__bar" style={{ width: '100%' }} />
                    <div className="skeleton__bar" style={{ width: '85%' }} />
                    <div className="skeleton__bar" style={{ width: '92%' }} />
                    <div className="skeleton__bar" style={{ width: '60%' }} />
                    <div className="skeleton__bar" style={{ width: '100%', marginTop: 12 }} />
                    <div className="skeleton__bar" style={{ width: '78%' }} />
                    <div className="skeleton__bar" style={{ width: '95%' }} />
                </div>
            </div>
        );
    }

    if (meeting.status === 'error') {
        return (
            <div className="main-content">
                <div className="error-state">
                    <div className="error-state__icon">⚠️</div>
                    <div className="error-state__title">Erro ao processar gravação</div>
                    <div className="error-state__message">
                        {meeting.errorMessage || 'Ocorreu um erro inesperado ao processar esta reunião.'}
                    </div>
                    <button className="btn-retry" onClick={() => onRetry(meeting)} id="btn-retry">
                        ↻ Tentar novamente
                    </button>
                </div>
            </div>
        );
    }

    function handleSave() {
        onChange?.(editText);
        setIsEditing(false);
    }

    function handleCancel() {
        setEditText(meeting?.summary || '');
        setIsEditing(false);
    }

    return (
        <div className="main-content">
            <div className="summary-section">
                <div className="summary-section__header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h1 className="summary-section__title" style={{ margin: 0 }}>Relatório da Gravação</h1>
                    {meeting.status === 'ready' && onChange && (
                        !isEditing ? (
                            <button className="btn-icon" onClick={() => setIsEditing(true)} title="Editar Relatório" style={{ fontSize: '1.2rem' }}>✏️</button>
                        ) : (
                            <div style={{ display: 'flex', gap: '8px' }}>
                                <button className="btn-icon" onClick={handleSave} title="Salvar" style={{ fontSize: '1.2rem' }}>✅</button>
                                <button className="btn-icon" onClick={handleCancel} title="Cancelar" style={{ fontSize: '1.2rem' }}>❌</button>
                            </div>
                        )
                    )}
                </div>
                <div className="summary-section__meeting-title">
                    <span className="status-pill status-pill--ready">
                        <span className="status-pill__dot" />
                        Pronta
                    </span>
                    {meeting.title}
                </div>
                <div className="summary-text">
                    {isEditing ? (
                        <textarea
                            className="form-input form-input--textarea"
                            style={{ minHeight: '400px', width: '100%', resize: 'vertical', fontSize: '1rem', lineHeight: '1.6', fontFamily: 'inherit' }}
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            placeholder="Escreva o relatório da gravação..."
                        />
                    ) : (
                        meeting.summary.split('\n\n').map((p, i) => (
                            <p key={i}>{p}</p>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}
