/**
 * Mock Audio Recording Service
 */

import type { IAudioService, AudioDevice, RecordingStatus, RecordingSource } from './tauriAudioService';

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let mockRecording = false;
let mockPath: string | null = null;
let mockSource: string | null = null;

export class MockAudioService implements IAudioService {
    async listDevices(): Promise<AudioDevice[]> {
        await delay(300);
        return [
            { name: 'Microfone (Realtek Audio)', device_type: 'input', is_default: true },
            { name: 'Microfone (USB Webcam)', device_type: 'input', is_default: false },
            { name: 'Alto-falantes (Realtek Audio) (Loopback)', device_type: 'output', is_default: true },
            { name: 'Fones de Ouvido (Loopback)', device_type: 'output', is_default: false },
        ];
    }

    async startRecording(outputPath: string, source: RecordingSource = 'microphone'): Promise<void> {
        await delay(200);
        mockRecording = true;
        mockPath = outputPath;
        mockSource = source;
        console.log(`[MockAudio] Gravação simulada (${source}):`, outputPath);
    }

    async stopRecording(): Promise<string> {
        await delay(300);
        mockRecording = false;
        const path = mockPath || 'C:\\mock\\recording.wav';
        mockPath = null;
        mockSource = null;
        return path;
    }

    async getStatus(): Promise<RecordingStatus> {
        return {
            is_recording: mockRecording,
            output_path: mockPath,
            source: mockSource,
        };
    }
}

export const mockAudioService: IAudioService = new MockAudioService();
