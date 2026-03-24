use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use hound::{WavSpec, WavWriter};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread;

// ─── Constants ──────────────────────────────────────────────────

/// Whisper.cpp works best with 16kHz mono audio
const TARGET_SAMPLE_RATE: u32 = 16000;
const TARGET_CHANNELS: u16 = 1;

// ─── Types ──────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioDevice {
    pub name: String,
    pub device_type: String, // "input" or "output"
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecordingStatus {
    pub is_recording: bool,
    pub output_path: Option<String>,
    pub source: Option<String>,
}

// ─── Global Recording State ────────────────────────────────────

static STOP_SIGNAL: AtomicBool = AtomicBool::new(false);
static IS_RECORDING: AtomicBool = AtomicBool::new(false);

static RECORDING_PATH: Mutex<Option<String>> = Mutex::new(None);
static RECORDING_ERROR: Mutex<Option<String>> = Mutex::new(None);
static RECORDING_SOURCE: Mutex<Option<String>> = Mutex::new(None);

// ─── Public API ────────────────────────────────────────────────

/// List available audio devices (both input and output)
pub fn list_devices() -> Result<Vec<AudioDevice>, String> {
    let host = cpal::default_host();

    let default_input = host
        .default_input_device()
        .and_then(|d| d.name().ok());
    let default_output = host
        .default_output_device()
        .and_then(|d| d.name().ok());

    let mut result = vec![];

    if let Ok(devices) = host.input_devices() {
        for device in devices {
            if let Ok(name) = device.name() {
                let is_default = default_input.as_deref() == Some(&name);
                result.push(AudioDevice {
                    name,
                    device_type: "input".into(),
                    is_default,
                });
            }
        }
    }

    if let Ok(devices) = host.output_devices() {
        for device in devices {
            if let Ok(name) = device.name() {
                let is_default = default_output.as_deref() == Some(&name);
                result.push(AudioDevice {
                    name: format!("{} (Loopback)", name),
                    device_type: "output".into(),
                    is_default,
                });
            }
        }
    }

    Ok(result)
}

/// Start recording. `source` can be "microphone", "system", or "both".
pub fn start_recording(output_path: &str, source: &str) -> Result<(), String> {
    if IS_RECORDING.load(Ordering::SeqCst) {
        return Err("Já existe uma gravação em andamento.".into());
    }

    if let Some(parent) = std::path::Path::new(output_path).parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Erro ao criar diretório: {}", e))?;
    }

    STOP_SIGNAL.store(false, Ordering::SeqCst);
    IS_RECORDING.store(true, Ordering::SeqCst);
    *RECORDING_PATH.lock().unwrap() = Some(output_path.to_string());
    *RECORDING_ERROR.lock().unwrap() = None;
    *RECORDING_SOURCE.lock().unwrap() = Some(source.to_string());

    let path = output_path.to_string();
    let src = source.to_string();

    thread::spawn(move || {
        let result = match src.as_str() {
            "system" => record_loopback(&path),
            "both" => record_mixed(&path),
            _ => record_microphone(&path),
        };
        if let Err(e) = result {
            *RECORDING_ERROR.lock().unwrap() = Some(e);
        }
        IS_RECORDING.store(false, Ordering::SeqCst);
    });

    thread::sleep(std::time::Duration::from_millis(300));

    if let Some(err) = RECORDING_ERROR.lock().unwrap().as_ref() {
        IS_RECORDING.store(false, Ordering::SeqCst);
        return Err(err.clone());
    }

    Ok(())
}

/// Stop the current recording and return the path to the WAV file.
pub fn stop_recording() -> Result<String, String> {
    if !IS_RECORDING.load(Ordering::SeqCst) {
        return Err("Nenhuma gravação em andamento.".into());
    }

    STOP_SIGNAL.store(true, Ordering::SeqCst);

    for _ in 0..50 {
        if !IS_RECORDING.load(Ordering::SeqCst) {
            break;
        }
        thread::sleep(std::time::Duration::from_millis(100));
    }

    if IS_RECORDING.load(Ordering::SeqCst) {
        return Err("Timeout ao parar gravação.".into());
    }

    if let Some(err) = RECORDING_ERROR.lock().unwrap().take() {
        return Err(err);
    }

    RECORDING_PATH
        .lock()
        .unwrap()
        .take()
        .ok_or_else(|| "Caminho da gravação não encontrado.".into())
}

/// Get current recording status
pub fn get_status() -> RecordingStatus {
    RecordingStatus {
        is_recording: IS_RECORDING.load(Ordering::SeqCst),
        output_path: RECORDING_PATH.lock().unwrap().clone(),
        source: RECORDING_SOURCE.lock().unwrap().clone(),
    }
}

// ─── Resampler: converts any sample rate to 16kHz mono ─────────

/// Downsample a buffer of i16 samples from `src_rate` Hz with `src_channels`
/// channels to 16kHz mono. Uses simple linear interpolation.
fn resample_to_16k_mono(
    samples: &[i16],
    src_rate: u32,
    src_channels: u16,
) -> Vec<i16> {
    if samples.is_empty() {
        return vec![];
    }

    let channels = src_channels as usize;

    // Step 1: Downmix to mono (average channels)
    let mono: Vec<f32> = samples
        .chunks(channels)
        .map(|frame| {
            let sum: f32 = frame.iter().map(|&s| s as f32).sum();
            sum / channels as f32
        })
        .collect();

    // Step 2: Resample to 16kHz using linear interpolation
    if src_rate == TARGET_SAMPLE_RATE {
        return mono.iter().map(|&s| s as i16).collect();
    }

    let ratio = src_rate as f64 / TARGET_SAMPLE_RATE as f64;
    let output_len = (mono.len() as f64 / ratio) as usize;
    let mut output = Vec::with_capacity(output_len);

    for i in 0..output_len {
        let src_pos = i as f64 * ratio;
        let idx = src_pos as usize;
        let frac = src_pos - idx as f64;

        let sample = if idx + 1 < mono.len() {
            // Linear interpolation
            mono[idx] * (1.0 - frac as f32) + mono[idx + 1] * frac as f32
        } else if idx < mono.len() {
            mono[idx]
        } else {
            0.0
        };

        output.push(sample.clamp(-32768.0, 32767.0) as i16);
    }

    output
}

// ─── Helper: Build capture stream ──────────────────────────────

fn build_capture_stream(
    device: &cpal::Device,
    config: &cpal::SupportedStreamConfig,
    tx: mpsc::Sender<i16>,
) -> Result<cpal::Stream, String> {
    let stream = match config.sample_format() {
        cpal::SampleFormat::F32 => {
            let tx = tx.clone();
            device
                .build_input_stream(
                    &config.clone().into(),
                    move |data: &[f32], _: &cpal::InputCallbackInfo| {
                        for &sample in data {
                            let s = (sample * 32767.0).clamp(-32768.0, 32767.0) as i16;
                            let _ = tx.send(s);
                        }
                    },
                    move |err| {
                        eprintln!("[Audio] Stream error: {}", err);
                    },
                    None,
                )
                .map_err(|e| format!("Erro ao criar stream: {}", e))?
        }
        cpal::SampleFormat::I16 => {
            let tx = tx.clone();
            device
                .build_input_stream(
                    &config.clone().into(),
                    move |data: &[i16], _: &cpal::InputCallbackInfo| {
                        for &sample in data {
                            let _ = tx.send(sample);
                        }
                    },
                    move |err| {
                        eprintln!("[Audio] Stream error: {}", err);
                    },
                    None,
                )
                .map_err(|e| format!("Erro ao criar stream: {}", e))?
        }
        cpal::SampleFormat::U16 => {
            let tx = tx.clone();
            device
                .build_input_stream(
                    &config.clone().into(),
                    move |data: &[u16], _: &cpal::InputCallbackInfo| {
                        for &sample in data {
                            let s = (sample as i32 - 32768) as i16;
                            let _ = tx.send(s);
                        }
                    },
                    move |err| {
                        eprintln!("[Audio] Stream error: {}", err);
                    },
                    None,
                )
                .map_err(|e| format!("Erro ao criar stream: {}", e))?
        }
        other => return Err(format!("Formato não suportado: {:?}", other)),
    };

    Ok(stream)
}

// ─── Recording: Microphone Only ────────────────────────────────

fn record_microphone(output_path: &str) -> Result<(), String> {
    let host = cpal::default_host();
    let device = host
        .default_input_device()
        .ok_or("Nenhum microfone encontrado.")?;

    let config = device
        .default_input_config()
        .map_err(|e| format!("Erro config mic: {}", e))?;

    let src_rate = config.sample_rate().0;
    let src_channels = config.channels();

    println!(
        "[Audio] Mic: {} ({}Hz {}ch → {}Hz mono)",
        device.name().unwrap_or_default(),
        src_rate,
        src_channels,
        TARGET_SAMPLE_RATE,
    );

    record_single_device(&device, &config, output_path, src_rate, src_channels, "Mic")
}

// ─── Recording: System Audio (Loopback) ────────────────────────

fn record_loopback(output_path: &str) -> Result<(), String> {
    let host = cpal::default_host();
    let device = host
        .default_output_device()
        .ok_or("Nenhum dispositivo de saída encontrado.")?;

    let config = device
        .default_output_config()
        .map_err(|e| format!("Erro config loopback: {}", e))?;

    let src_rate = config.sample_rate().0;
    let src_channels = config.channels();

    println!(
        "[Audio] Loopback: {} ({}Hz {}ch → {}Hz mono)",
        device.name().unwrap_or_default(),
        src_rate,
        src_channels,
        TARGET_SAMPLE_RATE,
    );

    record_single_device(&device, &config, output_path, src_rate, src_channels, "Loopback")
}

// ─── Record single device → 16kHz mono WAV ────────────────────

fn record_single_device(
    device: &cpal::Device,
    config: &cpal::SupportedStreamConfig,
    output_path: &str,
    src_rate: u32,
    src_channels: u16,
    label: &str,
) -> Result<(), String> {
    // Output: 16kHz mono 16-bit PCM (Whisper-compatible)
    let spec = WavSpec {
        channels: TARGET_CHANNELS,
        sample_rate: TARGET_SAMPLE_RATE,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };

    let writer = WavWriter::create(output_path, spec)
        .map_err(|e| format!("Erro ao criar WAV: {}", e))?;
    let writer = Arc::new(Mutex::new(Some(writer)));

    let (tx, rx) = mpsc::channel::<i16>();

    let stream = build_capture_stream(device, config, tx)?;
    stream
        .play()
        .map_err(|e| format!("Erro ao iniciar {}: {}", label, e))?;

    println!("[Audio] {} gravando → {}", label, output_path);

    // Writer thread: collects raw samples, resamples to 16kHz mono, writes to WAV
    let writer_clone = writer.clone();
    let writer_thread = thread::spawn(move || {
        // Process in 100ms chunks for efficient resampling
        let chunk_size = (src_rate as usize * src_channels as usize) / 10;
        let mut buffer: Vec<i16> = Vec::with_capacity(chunk_size);

        loop {
            match rx.recv_timeout(std::time::Duration::from_millis(200)) {
                Ok(sample) => {
                    buffer.push(sample);

                    // Drain remaining available samples
                    while buffer.len() < chunk_size {
                        match rx.try_recv() {
                            Ok(s) => buffer.push(s),
                            Err(_) => break,
                        }
                    }

                    // When we have enough samples, resample and write
                    if buffer.len() >= chunk_size {
                        let resampled = resample_to_16k_mono(&buffer, src_rate, src_channels);
                        if let Ok(mut guard) = writer_clone.lock() {
                            if let Some(ref mut w) = *guard {
                                for &s in &resampled {
                                    let _ = w.write_sample(s);
                                }
                            }
                        }
                        buffer.clear();
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    // Flush remaining buffer
                    if !buffer.is_empty() {
                        let resampled = resample_to_16k_mono(&buffer, src_rate, src_channels);
                        if let Ok(mut guard) = writer_clone.lock() {
                            if let Some(ref mut w) = *guard {
                                for &s in &resampled {
                                    let _ = w.write_sample(s);
                                }
                            }
                        }
                        buffer.clear();
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    // Flush remaining
                    if !buffer.is_empty() {
                        let resampled = resample_to_16k_mono(&buffer, src_rate, src_channels);
                        if let Ok(mut guard) = writer_clone.lock() {
                            if let Some(ref mut w) = *guard {
                                for &s in &resampled {
                                    let _ = w.write_sample(s);
                                }
                            }
                        }
                    }
                    break;
                }
            }
        }
    });

    // Wait for stop signal
    while !STOP_SIGNAL.load(Ordering::SeqCst) {
        thread::sleep(std::time::Duration::from_millis(50));
    }

    println!("[Audio] Parando {}…", label);
    drop(stream);
    let _ = writer_thread.join();

    // Finalize WAV
    if let Ok(mut guard) = writer.lock() {
        if let Some(w) = guard.take() {
            w.finalize()
                .map_err(|e| format!("Erro ao finalizar WAV: {}", e))?;
        }
    }

    println!("[Audio] {} salvo: {}", label, output_path);
    Ok(())
}

// ─── Recording: Both (Microphone + System Audio mixed) ─────────

fn record_mixed(output_path: &str) -> Result<(), String> {
    let host = cpal::default_host();

    // Get microphone
    let mic_device = host
        .default_input_device()
        .ok_or("Nenhum microfone encontrado.")?;
    let mic_config = mic_device
        .default_input_config()
        .map_err(|e| format!("Erro config mic: {}", e))?;

    // Get system audio (loopback)
    let loopback_device = host
        .default_output_device()
        .ok_or("Nenhum dispositivo de saída encontrado.")?;
    let loopback_config = loopback_device
        .default_output_config()
        .map_err(|e| format!("Erro config loopback: {}", e))?;

    let mic_rate = mic_config.sample_rate().0;
    let mic_channels = mic_config.channels();
    let loop_rate = loopback_config.sample_rate().0;
    let loop_channels = loopback_config.channels();

    println!(
        "[Audio] Mix: Mic={}Hz {}ch + Loopback={}Hz {}ch → {}Hz mono",
        mic_rate, mic_channels, loop_rate, loop_channels, TARGET_SAMPLE_RATE,
    );

    // Output: 16kHz mono
    let spec = WavSpec {
        channels: TARGET_CHANNELS,
        sample_rate: TARGET_SAMPLE_RATE,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };

    let writer = WavWriter::create(output_path, spec)
        .map_err(|e| format!("Erro ao criar WAV: {}", e))?;
    let writer = Arc::new(Mutex::new(Some(writer)));

    // Separate channels for mic and loopback
    let (mic_tx, mic_rx) = mpsc::channel::<i16>();
    let (loop_tx, loop_rx) = mpsc::channel::<i16>();

    // Build streams
    let mic_stream = build_capture_stream(&mic_device, &mic_config, mic_tx)?;
    let loopback_stream = build_capture_stream(&loopback_device, &loopback_config, loop_tx)?;

    mic_stream
        .play()
        .map_err(|e| format!("Erro ao iniciar mic: {}", e))?;
    loopback_stream
        .play()
        .map_err(|e| format!("Erro ao iniciar loopback: {}", e))?;

    println!("[Audio] Mix gravando → {}", output_path);

    // Mixer thread
    let writer_clone = writer.clone();
    let stop = Arc::new(AtomicBool::new(false));
    let stop_clone = stop.clone();

    let mixer_thread = thread::spawn(move || {
        // Process in 100ms chunks
        let mic_chunk_size = (mic_rate as usize * mic_channels as usize) / 10;
        let loop_chunk_size = (loop_rate as usize * loop_channels as usize) / 10;

        let mut mic_buffer: Vec<i16> = Vec::with_capacity(mic_chunk_size);
        let mut loop_buffer: Vec<i16> = Vec::with_capacity(loop_chunk_size);

        loop {
            if stop_clone.load(Ordering::SeqCst) {
                break;
            }

            // Collect mic samples
            loop {
                match mic_rx.try_recv() {
                    Ok(s) => mic_buffer.push(s),
                    Err(_) => break,
                }
            }

            // Collect loopback samples
            loop {
                match loop_rx.try_recv() {
                    Ok(s) => loop_buffer.push(s),
                    Err(_) => break,
                }
            }

            // Process when we have enough from either source
            let mic_ready = mic_buffer.len() >= mic_chunk_size;
            let loop_ready = loop_buffer.len() >= loop_chunk_size;

            if mic_ready || loop_ready {
                // Resample both to 16kHz mono
                let mic_16k = if !mic_buffer.is_empty() {
                    let r = resample_to_16k_mono(&mic_buffer, mic_rate, mic_channels);
                    mic_buffer.clear();
                    r
                } else {
                    vec![]
                };

                let loop_16k = if !loop_buffer.is_empty() {
                    let r = resample_to_16k_mono(&loop_buffer, loop_rate, loop_channels);
                    loop_buffer.clear();
                    r
                } else {
                    vec![]
                };

                // Mix: average both sources (each at 50% volume to prevent clipping)
                let mix_len = mic_16k.len().max(loop_16k.len());
                if mix_len > 0 {
                    if let Ok(mut guard) = writer_clone.lock() {
                        if let Some(ref mut w) = *guard {
                            for i in 0..mix_len {
                                let mic_s = if i < mic_16k.len() {
                                    mic_16k[i] as i32
                                } else {
                                    0
                                };
                                let loop_s = if i < loop_16k.len() {
                                    loop_16k[i] as i32
                                } else {
                                    0
                                };
                                // Mix at 70% mic + 70% system, then clamp
                                // Using <100% each to prevent clipping
                                let mixed = ((mic_s * 7 / 10) + (loop_s * 7 / 10))
                                    .clamp(-32768, 32767)
                                    as i16;
                                let _ = w.write_sample(mixed);
                            }
                        }
                    }
                }
            } else {
                // No data ready yet, sleep briefly
                thread::sleep(std::time::Duration::from_millis(10));
            }
        }

        // Flush remaining buffers
        let mic_16k = if !mic_buffer.is_empty() {
            resample_to_16k_mono(&mic_buffer, mic_rate, mic_channels)
        } else {
            vec![]
        };
        let loop_16k = if !loop_buffer.is_empty() {
            resample_to_16k_mono(&loop_buffer, loop_rate, loop_channels)
        } else {
            vec![]
        };
        let mix_len = mic_16k.len().max(loop_16k.len());
        if mix_len > 0 {
            if let Ok(mut guard) = writer_clone.lock() {
                if let Some(ref mut w) = *guard {
                    for i in 0..mix_len {
                        let mic_s = if i < mic_16k.len() { mic_16k[i] as i32 } else { 0 };
                        let loop_s = if i < loop_16k.len() { loop_16k[i] as i32 } else { 0 };
                        let mixed = ((mic_s * 7 / 10) + (loop_s * 7 / 10))
                            .clamp(-32768, 32767) as i16;
                        let _ = w.write_sample(mixed);
                    }
                }
            }
        }
    });

    // Wait for stop signal
    while !STOP_SIGNAL.load(Ordering::SeqCst) {
        thread::sleep(std::time::Duration::from_millis(50));
    }

    println!("[Audio] Parando mix…");
    stop.store(true, Ordering::SeqCst);

    drop(mic_stream);
    drop(loopback_stream);
    let _ = mixer_thread.join();

    // Finalize WAV
    if let Ok(mut guard) = writer.lock() {
        if let Some(w) = guard.take() {
            w.finalize()
                .map_err(|e| format!("Erro ao finalizar WAV: {}", e))?;
        }
    }

    println!("[Audio] Mix salvo: {}", output_path);
    Ok(())
}
