/**
 * Tauri Audio Recording Service
 *
 * Calls Rust backend commands for real audio recording.
 * Supports microphone, system audio (WASAPI loopback), and both mixed.
 */

import { invoke } from '@tauri-apps/api/core';

export type RecordingSource = 'microphone' | 'system' | 'both';

export interface AudioDevice {
    name: string;
    device_type: 'input' | 'output';
    is_default: boolean;
}

export interface RecordingStatus {
    is_recording: boolean;
    output_path: string | null;
    source: string | null;
}

export interface IAudioService {
    listDevices(): Promise<AudioDevice[]>;
    startRecording(outputPath: string, source: RecordingSource): Promise<void>;
    stopRecording(): Promise<string>;
    getStatus(): Promise<RecordingStatus>;
}

export class TauriAudioService implements IAudioService {
    async listDevices(): Promise<AudioDevice[]> {
        try {
            return await invoke<AudioDevice[]>('audio_list_devices');
        } catch (err) {
            throw new Error(`Erro ao listar dispositivos: ${err}`);
        }
    }

    async startRecording(outputPath: string, source: RecordingSource = 'microphone'): Promise<void> {
        try {
            await invoke('audio_start_recording', { outputPath, source });
        } catch (err) {
            throw new Error(`Erro ao iniciar gravação: ${err}`);
        }
    }

    async stopRecording(): Promise<string> {
        try {
            return await invoke<string>('audio_stop_recording');
        } catch (err) {
            throw new Error(`Erro ao parar gravação: ${err}`);
        }
    }

    async getStatus(): Promise<RecordingStatus> {
        try {
            return await invoke<RecordingStatus>('audio_get_status');
        } catch (err) {
            return { is_recording: false, output_path: null, source: null };
        }
    }
}

export const tauriAudioService: IAudioService = new TauriAudioService();
