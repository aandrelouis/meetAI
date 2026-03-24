import { useState } from 'react';
import toast from 'react-hot-toast';

interface KeyPointsPanelProps {
    points: string[];
    onChange: (points: string[]) => void;
    disabled?: boolean;
}

export default function KeyPointsPanel({ points, onChange, disabled }: KeyPointsPanelProps) {
    const [editIdx, setEditIdx] = useState<number | null>(null);
    const [editText, setEditText] = useState('');
    const [adding, setAdding] = useState(false);
    const [newText, setNewText] = useState('');

    function startEdit(idx: number) {
        setEditIdx(idx);
        setEditText(points[idx]);
        setAdding(false);
    }

    function saveEdit() {
        if (editIdx === null || !editText.trim()) return;
        const updated = [...points];
        updated[editIdx] = editText.trim();
        onChange(updated);
        setEditIdx(null);
        toast.success('Ponto atualizado');
    }

    function cancelEdit() {
        setEditIdx(null);
        setEditText('');
    }

    function deleteItem(idx: number) {
        const updated = points.filter((_, i) => i !== idx);
        onChange(updated);
        toast.success('Ponto removido');
    }

    function startAdd() {
        setAdding(true);
        setNewText('');
        setEditIdx(null);
    }

    function saveAdd() {
        if (!newText.trim()) return;
        onChange([...points, newText.trim()]);
        setAdding(false);
        setNewText('');
        toast.success('Ponto adicionado');
    }

    function cancelAdd() {
        setAdding(false);
        setNewText('');
    }

    if (disabled) {
        return (
            <div className="panel-block">
                <div className="panel-block__header">
                    <span className="panel-block__title">Pontos Principais</span>
                </div>
                <div className="panel-placeholder">Selecione uma reunião pronta</div>
            </div>
        );
    }

    return (
        <div className="panel-block">
            <div className="panel-block__header">
                <span className="panel-block__title">Pontos Principais</span>
                <button className="btn-add" onClick={startAdd} id="btn-add-keypoint">＋ Adicionar</button>
            </div>
            <div className="panel-block__list">
                {points.map((point, idx) => (
                    <div className="list-item" key={idx}>
                        <div className="list-item__bullet" />
                        {editIdx === idx ? (
                            <div className="inline-edit">
                                <input
                                    value={editText}
                                    onChange={(e) => setEditText(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && saveEdit()}
                                    autoFocus
                                />
                                <button className="inline-edit__btn inline-edit__btn--save" onClick={saveEdit}>✓</button>
                                <button className="inline-edit__btn inline-edit__btn--cancel" onClick={cancelEdit}>✕</button>
                            </div>
                        ) : (
                            <>
                                <span className="list-item__text">{point}</span>
                                <div className="list-item__actions">
                                    <button className="btn-action" onClick={() => startEdit(idx)} title="Editar">✏️</button>
                                    <button className="btn-action btn-action--delete" onClick={() => deleteItem(idx)} title="Deletar">🗑</button>
                                </div>
                            </>
                        )}
                    </div>
                ))}
                {adding && (
                    <div className="list-item">
                        <div className="list-item__bullet" />
                        <div className="inline-edit">
                            <input
                                value={newText}
                                onChange={(e) => setNewText(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && saveAdd()}
                                placeholder="Novo ponto principal…"
                                autoFocus
                            />
                            <button className="inline-edit__btn inline-edit__btn--save" onClick={saveAdd}>✓</button>
                            <button className="inline-edit__btn inline-edit__btn--cancel" onClick={cancelAdd}>✕</button>
                        </div>
                    </div>
                )}
                {points.length === 0 && !adding && (
                    <div className="panel-placeholder">Nenhum ponto adicionado</div>
                )}
            </div>
        </div>
    );
}
