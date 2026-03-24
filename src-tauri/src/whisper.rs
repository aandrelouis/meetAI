use serde::{Deserialize, Serialize};
use std::path::Path;
use tokio::process::Command;

/// Check if a cached file needs updating (different size than source)
fn needs_update(cached: &Path, source: &Path) -> bool {
    match (cached.metadata(), source.metadata()) {
        (Ok(c), Ok(s)) => c.len() != s.len(),
        _ => true,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranscriptionSegment {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranscriptionResult {
    pub segments: Vec<TranscriptionSegment>,
    pub full_text: String,
    pub language: String,
    pub duration: f64,
}

/// Whisper.cpp JSON output format (simplified)
#[derive(Debug, Deserialize)]
struct WhisperJsonOutput {
    transcription: Vec<WhisperJsonSegment>,
}

#[derive(Debug, Deserialize)]
struct WhisperJsonSegment {
    timestamps: WhisperTimestamps,
    text: String,
}

#[derive(Debug, Deserialize)]
struct WhisperTimestamps {
    from: String,
    to: String,
}

/// Check if whisper.cpp is available and the model exists
pub async fn check_health(exe_path: &str, model_path: &str) -> Result<String, String> {
    // Check executable exists
    if !Path::new(exe_path).exists() {
        return Err(format!(
            "Executável whisper.cpp não encontrado em: {}",
            exe_path
        ));
    }

    // Check model exists
    if !Path::new(model_path).exists() {
        return Err(format!(
            "Modelo Whisper não encontrado em: {}",
            model_path
        ));
    }

    // Try running whisper with --help to verify it works
    let output = Command::new(exe_path)
        .arg("--help")
        .output()
        .await
        .map_err(|e| format!("Erro ao executar whisper.cpp: {}", e))?;

    if output.status.success() || !output.stdout.is_empty() {
        Ok(format!(
            "Whisper OK — Executável encontrado, modelo carregado ({}).",
            Path::new(model_path)
                .file_name()
                .map(|f| f.to_string_lossy().to_string())
                .unwrap_or_default()
        ))
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        Err(format!(
            "Whisper retornou erro: {}",
            stderr.chars().take(200).collect::<String>()
        ))
    }
}

/// Run whisper.cpp transcription on an audio file
pub async fn transcribe(
    exe_path: &str,
    model_path: &str,
    audio_path: &str,
    language: &str,
    threads: u32,
) -> Result<TranscriptionResult, String> {
    // Validate paths
    if !Path::new(exe_path).exists() {
        return Err(format!("Executável não encontrado: {}", exe_path));
    }
    if !Path::new(model_path).exists() {
        return Err(format!("Modelo não encontrado: {}", model_path));
    }
    if !Path::new(audio_path).exists() {
        return Err(format!("Arquivo de áudio não encontrado: {}", audio_path));
    }

    // ── Safe temp directory (avoids non-ASCII path crashes) ──
    let safe_dir = Path::new("C:\\temp\\meetai_whisper");
    std::fs::create_dir_all(safe_dir)
        .map_err(|e| format!("Erro ao criar diretório temp: {}", e))?;

    // ── Convert audio to WAV 16kHz mono via ffmpeg ──
    // This ensures any format (MP3, M4A, OGG, etc.) works with whisper
    let safe_audio = safe_dir.join("audio.wav");
    convert_audio_to_wav(audio_path, &safe_audio).await?;

    // ── Copy exe + DLLs to safe path (cached) ──
    let exe_dir = Path::new(exe_path).parent().unwrap_or(Path::new("."));
    let safe_exe = safe_dir.join("whisper-cli.exe");
    if !safe_exe.exists() || needs_update(&safe_exe, Path::new(exe_path)) {
        if let Ok(entries) = std::fs::read_dir(exe_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if let Some(ext) = path.extension() {
                    let ext = ext.to_string_lossy().to_lowercase();
                    if ext == "exe" || ext == "dll" {
                        let dest = safe_dir.join(path.file_name().unwrap());
                        let _ = std::fs::copy(&path, &dest);
                    }
                }
            }
        }
    }

    // ── Copy model to safe path (cached) ──
    let model_filename = Path::new(model_path)
        .file_name()
        .unwrap_or_else(|| std::ffi::OsStr::new("model.bin"));
    let safe_model = safe_dir.join(model_filename);
    if !safe_model.exists() || needs_update(&safe_model, Path::new(model_path)) {
        println!("[Whisper] Copiando modelo para caminho seguro…");
        std::fs::copy(model_path, &safe_model)
            .map_err(|e| format!("Erro ao copiar modelo: {}", e))?;
    }

    println!(
        "[Whisper] Executando: {} -m {} -f {} -t {} -l {}",
        safe_exe.display(),
        safe_model.display(),
        safe_audio.display(),
        threads,
        language
    );

    // ── Run whisper.cpp ──
    let mut cmd = Command::new(&safe_exe);
    cmd.current_dir(safe_dir);
    cmd.arg("-m").arg(&safe_model);
    cmd.arg("-f").arg(&safe_audio);
    cmd.arg("-t").arg(threads.to_string());

    // Language: default to Portuguese when "auto" (whisper auto-detect often fails)
    let effective_language = if language == "auto" || language.is_empty() {
        "pt"
    } else {
        language
    };
    cmd.arg("-l").arg(effective_language);

    let output = cmd
        .output()
        .await
        .map_err(|e| format!("Erro ao executar whisper.cpp: {}", e))?;

    // Clean up temp audio
    let _ = std::fs::remove_file(&safe_audio);

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "Whisper falhou (exit code {}): {}",
            output.status.code().unwrap_or(-1),
            stderr.chars().take(500).collect::<String>()
        ));
    }

    // whisper-cli puts transcription (timestamps) on stderr,
    // model loading info also on stderr, stdout is usually empty
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);

    println!("[Whisper] Done. stdout={} bytes, stderr={} bytes",
        stdout.len(), stderr.len());

    // Parse timestamp lines from stderr (primary) and stdout (fallback)
    // Combine both outputs and parse once
    let combined = format!("{}\n{}", stderr, stdout);
    parse_whisper_text(&combined, language)
        .map_err(|e| format!("Erro ao parsear transcrição: {}. Verifique se o áudio contém fala.", e))
}

/// Find ffmpeg executable, searching PATH and common install locations
fn find_ffmpeg() -> Option<String> {
    // 1. Try PATH first
    if let Ok(output) = std::process::Command::new("where").arg("ffmpeg").output() {
        if output.status.success() {
            let path = String::from_utf8_lossy(&output.stdout);
            let first_line = path.lines().next().unwrap_or("").trim();
            if !first_line.is_empty() && Path::new(first_line).exists() {
                return Some(first_line.to_string());
            }
        }
    }

    // 2. Search common install locations
    let home = std::env::var("USERPROFILE").unwrap_or_default();
    let candidates = vec![
        // Winget install location (glob-like search)
        format!("{}\\AppData\\Local\\Microsoft\\WinGet\\Links\\ffmpeg.exe", home),
        // Chocolatey
        "C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe".to_string(),
        // Scoop
        format!("{}\\scoop\\shims\\ffmpeg.exe", home),
        // Program Files
        "C:\\Program Files\\FFmpeg\\bin\\ffmpeg.exe".to_string(),
        "C:\\FFmpeg\\bin\\ffmpeg.exe".to_string(),
        "C:\\ffmpeg\\bin\\ffmpeg.exe".to_string(),
    ];

    for candidate in &candidates {
        if Path::new(candidate).exists() {
            return Some(candidate.clone());
        }
    }

    // 3. Deep search in WinGet packages directory
    let winget_dir = format!(
        "{}\\AppData\\Local\\Microsoft\\WinGet\\Packages",
        home
    );
    if let Ok(entries) = std::fs::read_dir(&winget_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                let name = path.file_name().unwrap_or_default().to_string_lossy();
                if name.to_lowercase().contains("ffmpeg") {
                    // Search for ffmpeg.exe recursively (up to 3 levels)
                    if let Some(exe) = find_exe_in_dir(&path, "ffmpeg.exe", 3) {
                        return Some(exe);
                    }
                }
            }
        }
    }

    None
}

/// Recursively search for an executable in a directory (limited depth)
fn find_exe_in_dir(dir: &Path, name: &str, max_depth: u32) -> Option<String> {
    if max_depth == 0 {
        return None;
    }
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(fname) = path.file_name() {
                    if fname.to_string_lossy().eq_ignore_ascii_case(name) {
                        return Some(path.to_string_lossy().to_string());
                    }
                }
            } else if path.is_dir() {
                if let Some(found) = find_exe_in_dir(&path, name, max_depth - 1) {
                    return Some(found);
                }
            }
        }
    }
    None
}

/// Convert any audio format to WAV 16kHz mono using ffmpeg
async fn convert_audio_to_wav(input_path: &str, output_path: &Path) -> Result<(), String> {
    let input_ext = Path::new(input_path)
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    println!("[Whisper] Convertendo áudio ({}) para WAV 16kHz mono…", input_ext);

    // Find ffmpeg
    let ffmpeg_path = find_ffmpeg();

    if let Some(ffmpeg) = &ffmpeg_path {
        println!("[Whisper] FFmpeg encontrado: {}", ffmpeg);

        let output = Command::new(ffmpeg)
            .arg("-y")                          // overwrite output
            .arg("-i").arg(input_path)           // input file
            .arg("-ar").arg("16000")             // 16kHz sample rate
            .arg("-ac").arg("1")                 // mono
            .arg("-sample_fmt").arg("s16")       // 16-bit signed int
            .arg("-f").arg("wav")                // WAV format
            .arg(output_path.to_string_lossy().as_ref())
            .output()
            .await
            .map_err(|e| format!("Erro ao executar FFmpeg: {}", e))?;

        if output.status.success() {
            let file_size = std::fs::metadata(output_path)
                .map(|m| m.len())
                .unwrap_or(0);
            println!("[Whisper] Conversão OK: {} bytes", file_size);
            Ok(())
        } else {
            let err = String::from_utf8_lossy(&output.stderr);
            Err(format!("FFmpeg falhou ao converter áudio: {}",
                err.chars().take(300).collect::<String>()))
        }
    } else if input_ext == "wav" {
        // No ffmpeg, but file is already WAV — copy directly
        println!("[Whisper] FFmpeg não encontrado, copiando WAV diretamente");
        std::fs::copy(input_path, output_path)
            .map_err(|e| format!("Erro ao copiar áudio: {}", e))?;
        Ok(())
    } else {
        Err(format!(
            "FFmpeg não encontrado. Instale com: winget install Gyan.FFmpeg\n\
             Necessário para converter arquivos .{} para WAV.\n\
             Após instalar, feche e reabra o MeetAI.",
            input_ext
        ))
    }
}

/// Parse whisper.cpp JSON output format
fn parse_whisper_json(output: &str, language: &str) -> Result<TranscriptionResult, String> {
    let json: WhisperJsonOutput =
        serde_json::from_str(output).map_err(|e| format!("Erro ao parsear JSON: {}", e))?;

    let segments: Vec<TranscriptionSegment> = json
        .transcription
        .iter()
        .map(|seg| TranscriptionSegment {
            start: parse_timestamp(&seg.timestamps.from),
            end: parse_timestamp(&seg.timestamps.to),
            text: seg.text.trim().to_string(),
        })
        .filter(|seg| !seg.text.is_empty())
        .collect();

    let full_text = segments
        .iter()
        .map(|s| s.text.as_str())
        .collect::<Vec<_>>()
        .join(" ");

    let duration = segments.last().map(|s| s.end).unwrap_or(0.0);

    Ok(TranscriptionResult {
        segments,
        full_text,
        language: if language == "auto" {
            "pt".to_string()
        } else {
            language.to_string()
        },
        duration,
    })
}

/// Fallback: parse whisper.cpp text output format
/// Format: [HH:MM:SS.mmm --> HH:MM:SS.mmm]  text
fn parse_whisper_text(output: &str, language: &str) -> Result<TranscriptionResult, String> {
    let mut segments = Vec::new();

    for line in output.lines() {
        let line = line.trim();
        // Only match timestamp lines: [HH:MM:SS.mmm --> HH:MM:SS.mmm]  text
        if line.starts_with('[') && line.contains("-->") {
            if let Some((timestamps, text)) = line.split_once(']') {
                let timestamps = timestamps.trim_start_matches('[');
                if let Some((start_str, end_str)) = timestamps.split_once("-->") {
                    let start = parse_timestamp(start_str.trim());
                    let end = parse_timestamp(end_str.trim());
                    let text = text.trim().to_string();

                    if !text.is_empty() {
                        segments.push(TranscriptionSegment { start, end, text });
                    }
                }
            }
        }
    }

    // STRICT: only accept actual transcription segments with timestamps
    // Do NOT treat raw whisper logs as transcription
    if segments.is_empty() {
        return Err("Nenhum segmento de transcrição encontrado. O áudio pode estar vazio, corrompido, ou em formato incompatível.".to_string());
    }

    let full_text = segments
        .iter()
        .map(|s| s.text.as_str())
        .collect::<Vec<_>>()
        .join(" ");

    let duration = segments.last().map(|s| s.end).unwrap_or(0.0);

    Ok(TranscriptionResult {
        segments,
        full_text,
        language: if language == "auto" {
            "pt".to_string()
        } else {
            language.to_string()
        },
        duration,
    })
}

/// Parse timestamp string "HH:MM:SS.mmm" or "MM:SS.mm" to seconds
fn parse_timestamp(ts: &str) -> f64 {
    let parts: Vec<&str> = ts.trim().split(':').collect();
    match parts.len() {
        3 => {
            let h: f64 = parts[0].parse().unwrap_or(0.0);
            let m: f64 = parts[1].parse().unwrap_or(0.0);
            let s: f64 = parts[2].parse().unwrap_or(0.0);
            h * 3600.0 + m * 60.0 + s
        }
        2 => {
            let m: f64 = parts[0].parse().unwrap_or(0.0);
            let s: f64 = parts[1].parse().unwrap_or(0.0);
            m * 60.0 + s
        }
        _ => ts.parse().unwrap_or(0.0),
    }
}
