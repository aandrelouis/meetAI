mod audio;
mod database;
mod ollama;
mod whisper;

use serde::{Deserialize, Serialize};
use tauri::{Manager, State};

// ─── Shared types for frontend communication ────────────────────

#[derive(Debug, Serialize, Deserialize)]
pub struct HealthCheckResult {
    ok: bool,
    message: String,
}

// ─── Whisper Commands ────────────────────────────────────────────

#[tauri::command]
async fn whisper_check_health(exe_path: String, model_path: String) -> HealthCheckResult {
    match whisper::check_health(&exe_path, &model_path).await {
        Ok(msg) => HealthCheckResult {
            ok: true,
            message: msg,
        },
        Err(msg) => HealthCheckResult {
            ok: false,
            message: msg,
        },
    }
}

#[tauri::command]
async fn whisper_transcribe(
    exe_path: String,
    model_path: String,
    audio_path: String,
    language: String,
    threads: u32,
) -> Result<whisper::TranscriptionResult, String> {
    whisper::transcribe(&exe_path, &model_path, &audio_path, &language, threads).await
}

// ─── Ollama Commands ─────────────────────────────────────────────

#[tauri::command]
async fn ollama_check_health(base_url: String, model: String) -> HealthCheckResult {
    match ollama::check_health(&base_url, &model).await {
        Ok(msg) => HealthCheckResult {
            ok: true,
            message: msg,
        },
        Err(msg) => HealthCheckResult {
            ok: false,
            message: msg,
        },
    }
}

#[tauri::command]
async fn ollama_summarize(
    base_url: String,
    model: String,
    temperature: f32,
    system_prompt: String,
    transcription: String,
) -> Result<ollama::SummaryResult, String> {
    ollama::summarize(&base_url, &model, temperature, &system_prompt, &transcription).await
}

// ─── Audio Recording Commands ────────────────────────────────────

#[tauri::command]
async fn audio_list_devices() -> Result<Vec<audio::AudioDevice>, String> {
    audio::list_devices()
}

#[tauri::command]
async fn audio_start_recording(output_path: String, source: String) -> Result<(), String> {
    audio::start_recording(&output_path, &source)
}

#[tauri::command]
async fn audio_stop_recording() -> Result<String, String> {
    audio::stop_recording()
}

#[tauri::command]
async fn audio_get_status() -> audio::RecordingStatus {
    audio::get_status()
}

// ─── Database Commands ───────────────────────────────────────────

#[tauri::command]
async fn db_get_all_meetings(
    db: State<'_, database::AppDatabase>,
) -> Result<Vec<serde_json::Value>, String> {
    database::get_all_meetings(&db)
}

#[tauri::command]
async fn db_save_all_meetings(
    db: State<'_, database::AppDatabase>,
    meetings: Vec<serde_json::Value>,
) -> Result<(), String> {
    database::save_all_meetings(&db, &meetings)
}

#[tauri::command]
async fn db_save_meeting(
    db: State<'_, database::AppDatabase>,
    meeting: serde_json::Value,
) -> Result<(), String> {
    database::save_meeting(&db, &meeting)
}

#[tauri::command]
async fn db_delete_meeting(
    db: State<'_, database::AppDatabase>,
    id: String,
) -> Result<(), String> {
    database::delete_meeting(&db, &id)
}

#[tauri::command]
async fn db_get_settings(
    db: State<'_, database::AppDatabase>,
) -> Result<Option<serde_json::Value>, String> {
    database::get_settings(&db)
}

#[tauri::command]
async fn db_save_settings(
    db: State<'_, database::AppDatabase>,
    settings: serde_json::Value,
) -> Result<(), String> {
    database::save_settings(&db, &settings)
}

#[tauri::command]
async fn db_get_selected_id(
    db: State<'_, database::AppDatabase>,
) -> Result<Option<String>, String> {
    database::get_state(&db, "selected_meeting_id")
}

#[tauri::command]
async fn db_save_selected_id(
    db: State<'_, database::AppDatabase>,
    id: Option<String>,
) -> Result<(), String> {
    database::set_state(&db, "selected_meeting_id", id.as_deref())
}

#[tauri::command]
async fn get_default_recordings_dir() -> Result<String, String> {
    let base = dirs::document_dir()
        .or_else(|| dirs::home_dir())
        .unwrap_or_else(|| std::path::PathBuf::from("C:\\Users\\Public"));
    let recordings_dir = base.join("MeetAI").join("Recordings");
    std::fs::create_dir_all(&recordings_dir)
        .map_err(|e| format!("Erro ao criar pasta de gravações: {}", e))?;
    Ok(recordings_dir.to_string_lossy().to_string())
}

#[tauri::command]
async fn util_read_file_base64(path: String) -> Result<String, String> {
    use base64::{engine::general_purpose, Engine as _};
    let data = std::fs::read(&path).map_err(|e| e.to_string())?;
    Ok(general_purpose::STANDARD.encode(data))
}

#[tauri::command]
async fn openai_transcribe(
    audio_path: String,
    api_key: String,
    model: String,
) -> Result<String, String> {
    let file_bytes = tokio::fs::read(&audio_path).await.map_err(|e| e.to_string())?;
    let file_size_mb = file_bytes.len() as f64 / (1024.0 * 1024.0);

    println!(
        "[OpenAI Whisper] Arquivo: {} ({:.2} MB)",
        audio_path, file_size_mb
    );

    if file_bytes.len() < 100 {
        return Err(format!(
            "Arquivo de áudio muito pequeno ou corrompido ({} bytes).",
            file_bytes.len()
        ));
    }

    // If file is small enough, send directly
    // If file is too large, split WAV into chunks
    const MAX_CHUNK_BYTES: usize = 20 * 1024 * 1024; // 20MB per chunk (safe margin under 25MB limit)

    if file_bytes.len() <= MAX_CHUNK_BYTES {
        println!("[OpenAI Whisper] Arquivo dentro do limite, enviando diretamente.");
        let result = send_chunk_to_openai(&file_bytes, "audio.wav", &api_key, &model).await?;
        return Ok(result);
    }

    // ── Split WAV into chunks ──────────────────────────────────────
    println!(
        "[OpenAI Whisper] Arquivo grande ({:.1} MB). Dividindo em partes de ~20MB…",
        file_size_mb
    );

    // Parse WAV header (standard 44-byte PCM header)
    if file_bytes.len() < 44 {
        return Err("Arquivo WAV corrompido (muito pequeno para conter header).".into());
    }

    // Read WAV format info from header
    let channels = u16::from_le_bytes([file_bytes[22], file_bytes[23]]) as usize;
    let sample_rate = u32::from_le_bytes([file_bytes[24], file_bytes[25], file_bytes[26], file_bytes[27]]);
    let bits_per_sample = u16::from_le_bytes([file_bytes[34], file_bytes[35]]) as usize;
    let bytes_per_sample = bits_per_sample / 8;
    let block_align = channels * bytes_per_sample;

    println!(
        "[OpenAI Whisper] WAV: {}Hz, {} canais, {} bits",
        sample_rate, channels, bits_per_sample
    );

    // Find the "data" sub-chunk
    let mut data_offset = 12usize; // Skip RIFF header (12 bytes)
    let mut data_size = 0usize;
    while data_offset + 8 < file_bytes.len() {
        let chunk_id = &file_bytes[data_offset..data_offset + 4];
        let chunk_size = u32::from_le_bytes([
            file_bytes[data_offset + 4],
            file_bytes[data_offset + 5],
            file_bytes[data_offset + 6],
            file_bytes[data_offset + 7],
        ]) as usize;

        if chunk_id == b"data" {
            data_offset += 8; // skip chunk header
            data_size = chunk_size;
            break;
        }
        data_offset += 8 + chunk_size;
    }

    if data_size == 0 || data_offset >= file_bytes.len() {
        return Err("Não foi possível localizar os dados de áudio no arquivo WAV.".into());
    }

    let header_bytes = &file_bytes[..data_offset]; // Everything before the data
    let audio_data = &file_bytes[data_offset..data_offset + data_size.min(file_bytes.len() - data_offset)];

    // Calculate chunk sizes (in bytes of audio data, aligned to block_align)
    let max_audio_per_chunk = MAX_CHUNK_BYTES - header_bytes.len() - 8; // leave room for header + data chunk header
    let max_audio_per_chunk = (max_audio_per_chunk / block_align) * block_align; // align to samples

    let num_chunks = (audio_data.len() + max_audio_per_chunk - 1) / max_audio_per_chunk;
    let samples_per_chunk = max_audio_per_chunk / block_align;
    let seconds_per_chunk = samples_per_chunk as f64 / sample_rate as f64;

    println!(
        "[OpenAI Whisper] Dividindo em {} partes (~{:.0}s cada)",
        num_chunks, seconds_per_chunk
    );

    // Process each chunk
    let mut all_segments: Vec<serde_json::Value> = Vec::new();
    let mut full_text = String::new();
    let mut total_duration: f64 = 0.0;
    let mut detected_language = String::from("unknown");

    for i in 0..num_chunks {
        let chunk_start = i * max_audio_per_chunk;
        let chunk_end = (chunk_start + max_audio_per_chunk).min(audio_data.len());
        let chunk_audio = &audio_data[chunk_start..chunk_end];
        let chunk_data_size = chunk_audio.len() as u32;

        // Calculate time offset for this chunk
        let time_offset = (chunk_start / block_align) as f64 / sample_rate as f64;

        // Build a valid WAV file for this chunk
        // Re-create the RIFF header with correct sizes
        let riff_size = (header_bytes.len() - 8 + 8 + chunk_audio.len()) as u32; // total - 8 for RIFF header + data chunk
        let mut chunk_wav: Vec<u8> = Vec::with_capacity(header_bytes.len() + 8 + chunk_audio.len());

        // Copy original header but fix RIFF size
        chunk_wav.extend_from_slice(header_bytes);
        // Fix RIFF chunk size at offset 4
        let riff_size_bytes = riff_size.to_le_bytes();
        chunk_wav[4] = riff_size_bytes[0];
        chunk_wav[5] = riff_size_bytes[1];
        chunk_wav[6] = riff_size_bytes[2];
        chunk_wav[7] = riff_size_bytes[3];

        // Add data chunk header
        chunk_wav.extend_from_slice(b"data");
        chunk_wav.extend_from_slice(&chunk_data_size.to_le_bytes());
        chunk_wav.extend_from_slice(chunk_audio);

        let chunk_mb = chunk_wav.len() as f64 / (1024.0 * 1024.0);
        println!(
            "[OpenAI Whisper] Enviando parte {}/{} ({:.1} MB, offset {:.1}s)…",
            i + 1, num_chunks, chunk_mb, time_offset
        );

        let chunk_filename = format!("chunk_{}.wav", i);
        let result_str = send_chunk_to_openai(&chunk_wav, &chunk_filename, &api_key, &model).await?;

        // Parse result and adjust timestamps
        let result: serde_json::Value = serde_json::from_str(&result_str)
            .map_err(|e| format!("Falha ao parsear resposta da parte {}: {}", i + 1, e))?;

        // Collect text
        if let Some(text) = result.get("text").and_then(|t| t.as_str()) {
            if !full_text.is_empty() {
                full_text.push(' ');
            }
            full_text.push_str(text);
        }

        // Collect and adjust segments
        if let Some(segments) = result.get("segments").and_then(|s| s.as_array()) {
            for seg in segments {
                let mut adjusted = seg.clone();
                if let Some(obj) = adjusted.as_object_mut() {
                    if let Some(start) = obj.get("start").and_then(|s| s.as_f64()) {
                        obj.insert("start".into(), serde_json::json!(start + time_offset));
                    }
                    if let Some(end) = obj.get("end").and_then(|e| e.as_f64()) {
                        obj.insert("end".into(), serde_json::json!(end + time_offset));
                    }
                }
                all_segments.push(adjusted);
            }
        }

        // Track duration
        if let Some(dur) = result.get("duration").and_then(|d| d.as_f64()) {
            total_duration += dur;
        }

        // Get language from first chunk
        if i == 0 {
            if let Some(lang) = result.get("language").and_then(|l| l.as_str()) {
                detected_language = lang.to_string();
            }
        }

        println!(
            "[OpenAI Whisper] Parte {}/{} transcrita com sucesso!",
            i + 1, num_chunks
        );
    }

    // Build merged response
    let merged = serde_json::json!({
        "text": full_text,
        "segments": all_segments,
        "language": detected_language,
        "duration": total_duration,
    });

    println!(
        "[OpenAI Whisper] Transcrição completa: {} segmentos, {:.1}s, idioma: {}",
        all_segments.len(),
        total_duration,
        detected_language
    );

    Ok(merged.to_string())
}

/// Send a single audio chunk to OpenAI Whisper API with retry logic
async fn send_chunk_to_openai(
    wav_bytes: &[u8],
    file_name: &str,
    api_key: &str,
    model: &str,
) -> Result<String, String> {
    let max_retries = 3;
    let mut last_error = String::new();
    let size_mb = wav_bytes.len() as f64 / (1024.0 * 1024.0);

    for attempt in 1..=max_retries {
        println!(
            "[OpenAI Whisper]   Tentativa {}/{} — {:.1} MB…",
            attempt, max_retries, size_mb
        );

        let client = reqwest::Client::builder()
            .user_agent("MeetAI/1.0")
            .timeout(std::time::Duration::from_secs(600))
            .build()
            .map_err(|e| e.to_string())?;

        let file_part = reqwest::multipart::Part::bytes(wav_bytes.to_vec())
            .file_name(file_name.to_string())
            .mime_str("audio/wav")
            .map_err(|e| e.to_string())?;

        // Build form based on model type:
        // - diarize models: require chunking_strategy=auto, response_format=json
        // - gpt-4o-transcribe models: response_format=json (no verbose_json)
        // - whisper-1: response_format=verbose_json
        let is_diarize = model.contains("diarize");
        let is_transcribe = model.contains("transcribe");

        let response_format = if is_transcribe {
            "json"
        } else {
            "verbose_json"
        };

        let mut form = reqwest::multipart::Form::new()
            .part("file", file_part)
            .text("model", model.to_string())
            .text("response_format", response_format);

        if is_diarize {
            form = form.text("chunking_strategy", "auto");
        }

        let result = client
            .post("https://api.openai.com/v1/audio/transcriptions")
            .bearer_auth(api_key)
            .multipart(form)
            .send()
            .await;

        match result {
            Ok(resp) => {
                let status = resp.status();

                if status.is_success() {
                    let body = resp
                        .text()
                        .await
                        .map_err(|e| format!("Falha ao ler resposta: {}", e))?;
                    println!("[OpenAI Whisper]   Sucesso na tentativa {}!", attempt);
                    return Ok(body);
                }

                let body = resp.text().await.unwrap_or_default();
                let status_code = status.as_u16();

                println!(
                    "[OpenAI Whisper]   Tentativa {} falhou: HTTP {} — {}",
                    attempt,
                    status_code,
                    &body[..body.len().min(200)]
                );

                if matches!(status_code, 429 | 500 | 502 | 503 | 504) && attempt < max_retries {
                    let delay = std::time::Duration::from_secs(3u64.pow(attempt as u32));
                    println!(
                        "[OpenAI Whisper]   Aguardando {:?} antes de tentar novamente…",
                        delay
                    );
                    tokio::time::sleep(delay).await;
                    last_error = format!("HTTP {}: {}", status, body);
                    continue;
                }

                return Err(format!("OpenAI Erro HTTP {}: {}", status, body));
            }
            Err(e) => {
                println!(
                    "[OpenAI Whisper]   Tentativa {} — erro de conexão: {}",
                    attempt, e
                );

                if attempt < max_retries {
                    let delay = std::time::Duration::from_secs(3u64.pow(attempt as u32));
                    tokio::time::sleep(delay).await;
                    last_error = format!("Conexão: {}", e);
                    continue;
                }

                return Err(format!("Falha ao conectar com OpenAI: {}", e));
            }
        }
    }

    Err(format!(
        "Falha após {} tentativas. Último erro: {}",
        max_retries, last_error
    ))
}

// ─── App Setup ───────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            // Whisper
            whisper_check_health,
            whisper_transcribe,
            // Ollama
            ollama_check_health,
            ollama_summarize,
            // Audio
            audio_list_devices,
            audio_start_recording,
            audio_stop_recording,
            audio_get_status,
            // Database
            db_get_all_meetings,
            db_save_all_meetings,
            db_save_meeting,
            db_delete_meeting,
            db_get_settings,
            db_save_settings,
            db_get_selected_id,
            db_save_selected_id,
            util_read_file_base64,
            openai_transcribe,
            get_default_recordings_dir,
        ])
        .setup(|app| {
            // Initialize SQLite database
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("Falha ao obter diretório de dados do app");
            let db = database::init(&app_data_dir)
                .expect("Falha ao inicializar banco de dados SQLite");

            println!(
                "[MeetAI] Database: {}",
                app_data_dir.join("meetai.db").display()
            );

            app.manage(db);

            #[cfg(debug_assertions)]
            {
                let window = app.get_webview_window("main").unwrap();
                window.open_devtools();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Erro ao iniciar o MeetAI");
}
