import { useState } from 'react';
import toast from 'react-hot-toast';
import type { NextStep } from '../types';

interface NextStepsPanelProps {
    steps: NextStep[];
    onChange: (steps: NextStep[]) => void;
    disabled?: boolean;
}

export default function NextStepsPanel({ steps, onChange, disabled }: NextStepsPanelProps) {
    const [editIdx, setEditIdx] = useState<number | null>(null);
    const [editText, setEditText] = useState('');
    const [adding, setAdding] = useState(false);
    const [newText, setNewText] = useState('');

    function toggleDone(idx: number) {
        const updated = steps.map((s, i) => (i === idx ? { ...s, done: !s.done } : s));
        onChange(updated);
    }

    function startEdit(idx: number) {
        setEditIdx(idx);
        setEditText(steps[idx].text);
        setAdding(false);
    }

    function saveEdit() {
        if (editIdx === null || !editText.trim()) return;
        const updated = steps.map((s, i) => (i === editIdx ? { ...s, text: editText.trim() } : s));
        onChange(updated);
        setEditIdx(null);
        toast.success('Próximo passo atualizado');
    }

    function cancelEdit() {
        setEditIdx(null);
        setEditText('');
    }

    function deleteItem(idx: number) {
        const updated = steps.filter((_, i) => i !== idx);
        onChange(updated);
        toast.success('Próximo passo removido');
    }

    function startAdd() {
        setAdding(true);
        setNewText('');
        setEditIdx(null);
    }

    function saveAdd() {
        if (!newText.trim()) return;
        onChange([...steps, { text: newText.trim(), done: false }]);
        setAdding(false);
        setNewText('');
        toast.success('Próximo passo adicionado');
    }

    function cancelAdd() {
        setAdding(false);
        setNewText('');
    }

    if (disabled) {
        return (
            <div className="panel-block">
                <div className="panel-block__header">
                    <span className="panel-block__title">Próximos Passos</span>
                </div>
                <div className="panel-placeholder">Selecione uma reunião pronta</div>
            </div>
        );
    }

    return (
        <div className="panel-block">
            <div className="panel-block__header">
                <span className="panel-block__title">Próximos Passos</span>
                <button className="btn-add" onClick={startAdd} id="btn-add-nextstep">＋ Adicionar</button>
            </div>
            <div className="panel-block__list">
                {steps.map((step, idx) => (
                    <div className="list-item" key={idx}>
                        <input
                            type="checkbox"
                            className="list-item__checkbox"
                            checked={step.done}
                            onChange={() => toggleDone(idx)}
                        />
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
                                <span className={`list-item__text${step.done ? ' list-item__text--done' : ''}`}>{step.text}</span>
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
                        <input type="checkbox" className="list-item__checkbox" disabled />
                        <div className="inline-edit">
                            <input
                                value={newText}
                                onChange={(e) => setNewText(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && saveAdd()}
                                placeholder="Novo próximo passo…"
                                autoFocus
                            />
                            <button className="inline-edit__btn inline-edit__btn--save" onClick={saveAdd}>✓</button>
                            <button className="inline-edit__btn inline-edit__btn--cancel" onClick={cancelAdd}>✕</button>
                        </div>
                    </div>
                )}
                {steps.length === 0 && !adding && (
                    <div className="panel-placeholder">Nenhum passo adicionado</div>
                )}
            </div>
        </div>
    );
}
