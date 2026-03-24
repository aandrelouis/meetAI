import { useState, useEffect, useRef } from 'react';

interface RecordingBarProps {
    isRecording: boolean;
    onStop: () => void;
}

function formatTime(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) {
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export default function RecordingBar({ isRecording, onStop }: RecordingBarProps) {
    const [elapsed, setElapsed] = useState(0);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    useEffect(() => {
        if (isRecording) {
            setElapsed(0);
            intervalRef.current = setInterval(() => {
                setElapsed((prev) => prev + 1);
            }, 1000);
        } else {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
        }

        return () => {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
            }
        };
    }, [isRecording]);

    if (!isRecording) return null;

    return (
        <div className="recording-bar">
            <div className="recording-bar__left">
                <span className="recording-bar__indicator" />
                <span className="recording-bar__label">GRAVANDO</span>
                <span className="recording-bar__timer">{formatTime(elapsed)}</span>
            </div>
            <div className="recording-bar__right">
                <button
                    className="recording-bar__stop"
                    onClick={onStop}
                    id="btn-stop-recording"
                    title="Parar gravação"
                >
                    <span className="recording-bar__stop-icon">⏹</span>
                    Parar Gravação
                </button>
            </div>
        </div>
    );
}
