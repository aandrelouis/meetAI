use reqwest;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SummaryResult {
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub key_points: Vec<String>,
    #[serde(default)]
    pub next_steps: Vec<NextStepItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NextStepItem {
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub done: bool,
}

/// Ollama API /api/generate request
#[derive(Serialize)]
struct OllamaRequest {
    model: String,
    prompt: String,
    system: String,
    stream: bool,
    options: OllamaOptions,
    keep_alive: String,
}

#[derive(Serialize)]
struct OllamaOptions {
    temperature: f32,
    num_predict: i32,
    num_ctx: i32,
}

/// Ollama API /api/generate response
#[derive(Deserialize)]
struct OllamaResponse {
    response: String,
}

/// Ollama API /api/tags response (list models)
#[derive(Deserialize)]
struct OllamaTagsResponse {
    models: Vec<OllamaModel>,
}

#[derive(Deserialize)]
struct OllamaModel {
    name: String,
}

/// Check if Ollama is reachable and the model is available
pub async fn check_health(base_url: &str, model: &str) -> Result<String, String> {
    let url = format!("{}/api/tags", base_url.trim_end_matches('/'));

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .no_proxy()
        .build()
        .map_err(|e| format!("Erro ao criar HTTP client: {}", e))?;

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Não foi possível conectar ao Ollama em {}: {}", base_url, e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Ollama retornou status {}: {}",
            resp.status(),
            resp.text().await.unwrap_or_default()
        ));
    }

    let tags: OllamaTagsResponse = resp
        .json()
        .await
        .map_err(|e| format!("Erro ao parsear resposta do Ollama: {}", e))?;

    let model_exists = tags.models.iter().any(|m| m.name == model || m.name.starts_with(&format!("{}:", model)));

    if model_exists {
        Ok(format!(
            "Ollama conectado em {}. Modelo \"{}\" disponível ({} modelos instalados).",
            base_url,
            model,
            tags.models.len()
        ))
    } else {
        let available = tags
            .models
            .iter()
            .map(|m| m.name.as_str())
            .collect::<Vec<_>>()
            .join(", ");
        Err(format!(
            "Modelo \"{}\" não encontrado. Modelos disponíveis: {}",
            model, available
        ))
    }
}

/// Generate a structured summary from a transcription using Ollama
pub async fn summarize(
    base_url: &str,
    model: &str,
    temperature: f32,
    _system_prompt: &str,
    transcription: &str,
) -> Result<SummaryResult, String> {
    let url = format!("{}/api/generate", base_url.trim_end_matches('/'));

    // Truncate transcription if too long (LLMs struggle with very long inputs)
    let max_chars = 8000;
    let truncated = if transcription.len() > max_chars {
        let t = &transcription[..max_chars];
        // Cut at last sentence end to avoid breaking mid-sentence
        let cut_at = t.rfind('.').or_else(|| t.rfind('!')).or_else(|| t.rfind('?')).unwrap_or(max_chars);
        format!("{}…\n[Transcrição truncada — {} caracteres de {} total]", &t[..cut_at + 1], cut_at + 1, transcription.len())
    } else {
        transcription.to_string()
    };

    let system = r#"Você é um assistente especializado em analisar transcrições de áudio (reuniões, conversas, aulas, podcasts, entrevistas, etc.) e gerar relatórios detalhados. Você SEMPRE responde EXCLUSIVAMENTE com um JSON válido. Você NUNCA escreve texto fora do JSON. Sua resposta DEVE começar com { e terminar com }. Responda SEMPRE em português do Brasil."#.to_string();

    let prompt = format!(
        r#"Analise CUIDADOSAMENTE esta transcrição de áudio e gere um RELATÓRIO MUITO DETALHADO e estruturado.
O áudio pode ser uma reunião, conversa informal, aula, podcast, entrevista ou qualquer tipo de interação.

REGRAS OBRIGATÓRIAS:
1. Responda APENAS com JSON válido, nada mais
2. NÃO use markdown, NÃO use ```json, NÃO escreva nenhum texto antes ou depois
3. Escreva tudo em português do Brasil
4. Sua resposta DEVE começar com {{ e terminar com }}

REGRAS SOBRE O RELATÓRIO (CAMPO "summary") — MUITO IMPORTANTE:
- O relatório DEVE ter no MÍNIMO 300 palavras e de preferência 500+ palavras
- O relatório DEVE conter no MÍNIMO 5 parágrafos longos, separados por \n\n
- Cada parágrafo deve ter no mínimo 3 frases completas
- NUNCA faça um relatório curto ou superficial. Quanto mais detalhado, melhor!
- Estrutura sugerida dos parágrafos:
  * Parágrafo 1: Contexto geral — do que se trata a conversa/reunião, quem participa (se identificável), qual o objetivo principal
  * Parágrafo 2: Primeiro grande tema discutido — detalhe os argumentos, pontos de vista, dados mencionados
  * Parágrafo 3: Segundo grande tema ou continuação — explore outros assuntos abordados, opiniões divergentes, propostas
  * Parágrafo 4: Detalhes adicionais — informações técnicas, números, referências, exemplos citados, preocupações levantadas
  * Parágrafo 5: Conclusão e encerramento — decisões tomadas, consensos alcançados, tom geral da conversa, observações finais
  * Parágrafos extras: Se houver mais temas, adicione mais parágrafos. NÃO resuma demais! Gere um relatório completo.
- Preserve nomes, datas, valores, termos técnicos e detalhes específicos mencionados
- Inclua citações indiretas significativas (ex: "O participante X mencionou que...")
- NÃO use listas ou bullet points dentro do summary — escreva em texto corrido com parágrafos

REGRAS SOBRE KEY_POINTS:
- Liste entre 5 e 10 pontos-chave (nunca menos que 5)
- Cada ponto deve ser uma frase descritiva completa, não apenas uma palavra
- Cubra TODOS os temas relevantes discutidos
- Inclua dados específicos quando mencionados (números, nomes, datas)

REGRAS SOBRE NEXT_STEPS:
- Se houver ações a tomar ou próximos passos mencionados, liste TODOS eles
- Se não houver próximos passos claros, use uma lista vazia []
- Seja específico: inclua quem deve fazer, o quê e quando (se mencionado)

FORMATO EXATO DO JSON:
{{
  "summary": "Texto de RELATÓRIO MUITO longo e detalhado com 5+ parágrafos separados por \\n\\n. Mínimo 300 palavras. Cubra absolutamente todos os assuntos discutidos com riqueza de detalhes. Não seja genérico — seja específico e informativo. Cada parágrafo deve ter pelo menos 3 frases.",
  "key_points": [
    "Ponto-chave 1: frase descritiva completa com detalhes",
    "Ponto-chave 2: frase descritiva completa com detalhes",
    "Ponto-chave 3: frase descritiva completa com detalhes",
    "Ponto-chave 4: frase descritiva completa com detalhes",
    "Ponto-chave 5: frase descritiva completa com detalhes",
    "Adicione mais se necessário para cobrir tudo"
  ],
  "next_steps": [
    {{"text": "Ação específica: quem deve fazer o quê e quando", "done": false}}
  ]
}}

TRANSCRIÇÃO DO ÁUDIO:
{}"#,
        truncated
    );

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(900))  // 15 minutes for large transcriptions on CPU
        .no_proxy()  // Don't use system proxy for localhost
        .danger_accept_invalid_certs(true)  // Allow plain HTTP
        .build()
        .map_err(|e| format!("Erro ao criar HTTP client: {}", e))?;

    // Try up to 2 attempts
    let mut last_error = String::new();

    for attempt in 1..=2 {
        println!(
            "[Ollama] Tentativa {} — modelo: {}, transcrição: {} chars, prompt: {} chars",
            attempt,
            model,
            truncated.len(),
            prompt.len()
        );
        println!("[Ollama] URL: {}", url);

        let request = OllamaRequest {
            model: model.to_string(),
            prompt: if attempt == 1 {
                prompt.clone()
            } else {
                // On retry, be even more explicit
                format!(
                    "ATENÇÃO: Sua resposta anterior não foi um JSON válido. Desta vez, responda APENAS com o JSON.\n\n{}",
                    prompt
                )
            },
            system: system.clone(),
            stream: false,
            options: OllamaOptions { temperature, num_predict: 4096, num_ctx: 8192 },
            keep_alive: "15m".to_string(),
        };

        let body_size = serde_json::to_string(&request).map(|s| s.len()).unwrap_or(0);
        println!("[Ollama] Tamanho do body JSON: {} bytes", body_size);

        let resp = match client
            .post(&url)
            .json(&request)
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                let mut err_detail = format!("Erro ao conectar com Ollama: {}", e);
                // Log the full error chain
                let mut source = std::error::Error::source(&e);
                while let Some(s) = source {
                    err_detail.push_str(&format!(" | caused by: {}", s));
                    source = std::error::Error::source(s);
                }
                println!("[Ollama] {}", err_detail);
                return Err(err_detail);
            }
        };

        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            return Err(format!("Ollama retornou erro {}: {}", status, body));
        }

        let ollama_resp: OllamaResponse = resp
            .json()
            .await
            .map_err(|e| format!("Erro ao parsear resposta do Ollama: {}", e))?;

        println!(
            "[Ollama] Resposta recebida: {} chars",
            ollama_resp.response.len()
        );

        // Try to extract JSON from response
        let json_str = extract_json(&ollama_resp.response);

        // First try as-is, then try repairing truncated JSON
        let parse_result = serde_json::from_str::<SummaryResult>(&json_str)
            .or_else(|_| {
                let repaired = repair_json(&json_str);
                println!("[Ollama] Tentando reparar JSON truncado ({} -> {} chars)", json_str.len(), repaired.len());
                serde_json::from_str::<SummaryResult>(&repaired)
            });

        match parse_result {
            Ok(result) => {
                println!(
                    "[Ollama] Resumo parseado: {} pontos, {} passos",
                    result.key_points.len(),
                    result.next_steps.len()
                );
                return Ok(result);
            }
            Err(e) => {
                last_error = format!(
                    "Erro ao parsear JSON do resumo (tentativa {}): {}. Resposta: {}",
                    attempt,
                    e,
                    &ollama_resp.response.chars().take(300).collect::<String>()
                );
                println!("[Ollama] {}", last_error);

                if attempt < 2 {
                    println!("[Ollama] Tentando novamente…");
                }
            }
        }
    }

    Err(last_error)
}

/// Extract JSON from a string that might contain markdown fences or extra text
fn extract_json(text: &str) -> String {
    let trimmed = text.trim();

    // Step 1: Strip markdown fences if present
    let content = if let Some(start) = trimmed.find("```") {
        let after = &trimmed[start + 3..];
        // Skip optional language identifier (e.g., "json\n")
        let after = if let Some(nl) = after.find('\n') {
            &after[nl + 1..]
        } else {
            after
        };
        // Find closing fence
        if let Some(end) = after.find("```") {
            after[..end].trim()
        } else {
            after.trim()
        }
    } else {
        trimmed
    };

    // Step 2: Find first '{' and do proper brace-matching
    if let Some(json_str) = extract_balanced_json(content) {
        return json_str;
    }

    // Step 3: Fallback — first '{' to last '}'
    if let Some(start) = content.find('{') {
        if let Some(end) = content.rfind('}') {
            if end > start {
                return content[start..=end].to_string();
            }
        }
    }

    content.to_string()
}

/// Extract a balanced JSON object from text by counting braces,
/// properly handling strings (ignoring braces inside quotes).
fn extract_balanced_json(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let len = bytes.len();

    // Find the first '{'
    let start = text.find('{')?;

    let mut depth = 0;
    let mut in_string = false;
    let mut escape_next = false;
    let mut i = start;

    while i < len {
        let ch = bytes[i] as char;

        if escape_next {
            escape_next = false;
            i += 1;
            continue;
        }

        if ch == '\\' && in_string {
            escape_next = true;
            i += 1;
            continue;
        }

        if ch == '"' {
            in_string = !in_string;
        } else if !in_string {
            if ch == '{' {
                depth += 1;
            } else if ch == '}' {
                depth -= 1;
                if depth == 0 {
                    return Some(text[start..=i].to_string());
                }
            }
        }

        i += 1;
    }

    None
}

/// Attempt to repair truncated JSON by closing open strings, arrays, and objects.
fn repair_json(text: &str) -> String {
    let mut result = text.trim().to_string();

    // Track state
    let mut in_string = false;
    let mut escape_next = false;
    let mut stack: Vec<char> = Vec::new(); // tracks '{' and '['

    for ch in result.chars() {
        if escape_next {
            escape_next = false;
            continue;
        }

        if ch == '\\' && in_string {
            escape_next = true;
            continue;
        }

        if ch == '"' {
            in_string = !in_string;
        } else if !in_string {
            match ch {
                '{' => stack.push('{'),
                '[' => stack.push('['),
                '}' => { stack.pop(); }
                ']' => { stack.pop(); }
                _ => {}
            }
        }
    }

    // If we ended inside a string, close it
    if in_string {
        // Truncate to last complete-looking content, then close the string
        // Remove trailing partial escape sequences
        while result.ends_with('\\') {
            result.pop();
        }
        result.push('"');
    }

    // Close any open arrays and objects in reverse order
    for opener in stack.iter().rev() {
        match opener {
            '{' => result.push('}'),
            '[' => result.push(']'),
            _ => {}
        }
    }

    result
}
