# 🎙️ MeetAI

> Resumos inteligentes de reuniões com IA local — 100% offline, sem nuvem.

MeetAI é um app desktop (Tauri v2 + React + TypeScript) que grava reuniões, transcreve com Whisper local e gera resumos com Ollama/LLMs locais. Tudo roda na sua máquina, sem enviar dados para servidores externos.

---

## 📋 Índice

- [Pré-requisitos](#-pré-requisitos)
- [Instalação do Ambiente (Windows)](#-instalação-do-ambiente-windows)
- [Instalação do Projeto](#-instalação-do-projeto)
- [Como Rodar](#-como-rodar)
- [Como Gerar o Executável (.exe)](#-como-gerar-o-executável-exe)
- [Arquitetura & Fluxo do Pipeline](#-arquitetura--fluxo-do-pipeline)
- [Estrutura do Projeto](#-estrutura-do-projeto)
- [Solução de Erros Comuns](#-solução-de-erros-comuns)
- [Checklist Rápido](#-checklist-rápido)

---

## 🔧 Pré-requisitos

| Ferramenta | Versão mínima | Como verificar |
|---|---|---|
| **Node.js** | v18+ (LTS) | `node --version` |
| **npm** | v9+ | `npm --version` |
| **Rust** | 1.77+ (stable-msvc) | `rustc --version` |
| **Cargo** | 1.77+ | `cargo --version` |
| **Microsoft C++ Build Tools** | VS 2022+ | Instalar pelo Visual Studio Installer |
| **WebView2** | Qualquer versão | Já incluso no Windows 10 1803+ |

---

## 🪟 Instalação do Ambiente (Windows)

### 1. Node.js

Se ainda não tem:

```powershell
# Opção A: Baixar do site oficial
# https://nodejs.org/ → Baixar LTS → Instalar

# Opção B: Via winget
winget install OpenJS.NodeJS.LTS
```

Verifique:
```powershell
node --version   # Ex: v22.14.0
npm --version    # Ex: 10.9.2
```

### 2. Microsoft C++ Build Tools (MSVC)

O Tauri usa o compilador MSVC (Microsoft Visual C++) para compilar o código Rust no Windows.

**Opção A — Instalar via linha de comando (recomendado):**

```powershell
winget install Microsoft.VisualStudio.2022.BuildTools
```

Depois de instalar, abra o **Visual Studio Installer** (ele foi instalado junto):
1. Clique em **"Modificar"** no Build Tools 2022
2. Na aba **"Cargas de trabalho"**, marque: **✅ "Desenvolvimento para desktop com C++"**
3. Na coluna direita, confirme que está marcado:
   - MSVC v143 - Ferramentas de compilação C++ x64/x86
   - Windows 10/11 SDK
4. Clique em **"Modificar"** e aguarde a instalação

**Opção B — Instalar pelo site:**
1. Acesse: https://visualstudio.microsoft.com/visual-cpp-build-tools/
2. Baixe o instalador
3. Selecione a carga de trabalho **"Desktop development with C++"**
4. Instale

> ⚠️ **IMPORTANTE:** É a carga de trabalho "Desktop development with C++" que inclui o MSVC compiler e o Windows SDK necessários. Sem isso, `cargo build` vai falhar com "linker not found".

### 3. Rust via rustup

**Instale o Rust com a toolchain MSVC:**

```powershell
# Opção A: Via winget (recomendado)
winget install Rustlang.Rustup

# Opção B: Baixar do site
# https://www.rust-lang.org/tools/install
# Baixe e execute rustup-init.exe
```

> 🔑 **IMPORTANTE:** Durante a instalação (ou no diálogo do rustup-init.exe), garanta que o **default host triple** seja:
> - `x86_64-pc-windows-msvc` (para Windows 64-bit — mais comum)
> - `aarch64-pc-windows-msvc` (para Windows ARM)

Se o Rust já estiver instalado com a toolchain errada (gnu), corrija com:
```powershell
rustup default stable-msvc
```

**Após a instalação, FECHE e REABRA o terminal** (PowerShell ou Windows Terminal) para que o PATH seja atualizado.

### 4. WebView2

O WebView2 já vem instalado no **Windows 10 (versão 1803+)** e no **Windows 11**. Se estiver em uma versão mais antiga:

1. Acesse: https://developer.microsoft.com/en-us/microsoft-edge/webview2/
2. Baixe o **"Evergreen Bootstrapper"**
3. Execute o instalador

### 5. Validação

Depois de instalar tudo, **abra um NOVO terminal PowerShell** e execute:

```powershell
# Verifica Node
node --version
# Ex: v22.14.0

# Verifica npm
npm --version
# Ex: 10.9.2

# Verifica Rust
rustc --version
# Ex: rustc 1.83.0 (90b35a623 2024-11-26)

# Verifica Cargo
cargo --version
# Ex: cargo 1.83.0 (5ffbef321 2024-10-29)

# Verifica a toolchain ativa
rustup show
# Deve mostrar: stable-x86_64-pc-windows-msvc (default)

# Teste rápido do compilador Rust
cargo new C:\temp\test-rust
cargo build --manifest-path C:\temp\test-rust\Cargo.toml
# Se compilar sem erros → ✅ Tudo certo!
# Pode deletar: Remove-Item -Recurse C:\temp\test-rust
```

Se tudo passar → **o ambiente está pronto!** 🎉

---

## 📦 Instalação do Projeto

```powershell
# Clone ou acesse a pasta do projeto
cd C:\DEV\MeetAi

# Instale as dependências do frontend
npm install
```

---

## 🚀 Como Rodar

### Modo Web (navegador)

Para desenvolver/testar apenas a interface React (sem Tauri):

```powershell
npm run dev
```

Acesse: http://localhost:5173

> ✅ **Não precisa de Rust** para rodar neste modo. Tudo funciona no navegador.

### Modo Desktop (Tauri)

Para rodar como app desktop (requer Rust instalado):

```powershell
npm run tauri:dev
```

Isso irá:
1. Compilar o código Rust (primeira vez demora ~2-5 min)
2. Iniciar o dev server do Vite
3. Abrir a janela nativa do MeetAI

> 💡 Compilações subsequentes são muito mais rápidas graças ao cache do Cargo.

---

## 📦 Como Gerar o Executável (.exe)

Para gerar o instalador/executável de produção:

```powershell
npm run tauri:build
```

O executável será gerado em:
```
src-tauri/target/release/bundle/
├── msi/          → Instalador .msi
├── nsis/         → Instalador .exe (NSIS)
└── ...
```

---

## 🧠 Arquitetura & Fluxo do Pipeline

### Visão Geral

```mermaid
graph LR
    A["🎙️ Gravar / 📁 Importar"] --> B["WAV 16kHz mono"]
    B --> C["Whisper.cpp (transcrição)"]
    C --> D["Texto completo"]
    D --> E["Ollama / LLM (resumo)"]
    E --> F["Resumo + Pontos + Passos"]
    F --> G["SQLite (persistência)"]
```

### Fluxo Detalhado

O pipeline é **automático** — ao parar a gravação ou importar um áudio, todo o fluxo abaixo é executado sem intervenção:

```
┌─────────────────────────────────────────────────────────────┐
│  1. GATILHO                                                 │
│     Usuário clica "Parar Gravação" ou "Importar Áudio"      │
│     → Arquivo WAV gerado (16kHz, mono, 16-bit)              │
└──────────────┬──────────────────────────────────────────────┘
               │ automático
               ▼
┌─────────────────────────────────────────────────────────────┐
│  2. TRANSCRIÇÃO (Whisper.cpp)                               │
│     → Copia áudio para C:\temp\meetai_whisper\ (path safe)  │
│     → Executa: whisper-cli.exe -m modelo.bin -f audio.wav   │
│     → Resultado: TranscriptionResult (segmentos + texto)    │
│     → Barra de progresso: 🎙️ "Transcrevendo…"              │
└──────────────┬──────────────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────────┐
│  3. RESUMO (Ollama + LLM local)                             │
│     → Envia texto para Ollama (llama3.1:8b, localhost)      │
│     → Prompt estruturado pede: resumo, pontos, passos       │
│     → Resultado: SummaryResult (JSON parseado)              │
│     → Barra de progresso: 🤖 "Gerando resumo…"             │
└──────────────┬──────────────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────────┐
│  4. PERSISTÊNCIA                                            │
│     → Meeting atualizada (status: "ready")                  │
│     → Salva no SQLite (desktop) ou localStorage (browser)   │
│     → Exibe resumo, pontos-chave e próximos passos na UI    │
└─────────────────────────────────────────────────────────────┘
```

### Mapeamento Código ↔ Etapa

| Etapa | Arquivo | Função/Classe |
|---|---|---|
| Botão Parar → gatilho | `src/App.tsx` | `handleStopRecording()` |
| Importar → gatilho | `src/App.tsx` | `handleImportAudio()` |
| Criar meeting + orquestrar | `src/services.ts` | `createMeetingFromAudio()` |
| Pipeline (coordena etapas) | `src/services/meetingPipeline.ts` | `MeetingPipeline.process()` |
| Whisper (transcrição real) | `src-tauri/src/whisper.rs` | `transcribe()` |
| Ollama (resumo real) | `src/services/tauriOllamaService.ts` | `TauriOllamaService.summarize()` |
| Gravação de áudio | `src-tauri/src/audio.rs` | `start_recording()`, `stop_recording()` |
| Persistência SQLite | `src-tauri/src/database.rs` | `save_meeting()`, `get_all_meetings()` |

### Modos de Execução

| Modo | Serviços | Persistência | Badge |
|---|---|---|---|
| **Desktop (Tauri)** | Whisper CLI + Ollama HTTP reais | SQLite | 🖥️ Desktop · SQLite |
| **Browser** | Serviços mock (simulados) | localStorage | 🌐 Browser · localStorage |

A detecção é automática via `window.__TAURI_INTERNALS__`.

### Fontes de Gravação

| Fonte | O que captura | Uso ideal |
|---|---|---|
| 🎙️ Microfone | Sua voz | Narração, memo pessoal |
| 🔊 Áudio do Sistema | O que sai dos alto-falantes (WASAPI Loopback) | Transcrever a voz dos outros |
| 🎙️+🔊 Ambos *(padrão)* | Mic + sistema mixados em tempo real | **Reuniões online** — captura todos |

> ⚠️ **Nota:** O whisper.cpp não suporta caminhos com caracteres não-ASCII no Windows (ex: acentos no nome de usuário). O MeetAI contorna isso copiando automaticamente os arquivos para `C:\temp\meetai_whisper\` antes da transcrição.

---

## 🗂️ Estrutura do Projeto

```
MeetAi/
├── index.html                    # HTML entry point
├── package.json                  # Deps + scripts
├── vite.config.ts                # Configuração do Vite
├── tsconfig.app.json             # TypeScript config
│
├── src/                          # Frontend (React + TypeScript)
│   ├── main.tsx                  # App entry point
│   ├── App.tsx                   # Componente principal (orquestrador)
│   ├── index.css                 # Design system (dark theme)
│   ├── types.ts                  # Interfaces: Meeting, Settings, Pipeline
│   ├── mockData.ts               # Dados de exemplo para o MVP
│   ├── services.ts               # CRUD async (SQLite/localStorage)
│   ├── services/
│   │   ├── index.ts              # Barrel — auto-switch mock/real
│   │   ├── meetingPipeline.ts    # Orquestrador: Audio → Whisper → Ollama
│   │   ├── whisperService.ts     # Mock do Whisper
│   │   ├── ollamaService.ts      # Mock do Ollama
│   │   ├── tauriWhisperService.ts    # Whisper real (CLI via Tauri)
│   │   ├── tauriOllamaService.ts     # Ollama real (HTTP local)
│   │   ├── tauriAudioService.ts      # Gravação real (cpal via Tauri)
│   │   └── mockAudioService.ts       # Mock da gravação
│   └── components/
│       ├── Sidebar.tsx           # Lista de reuniões + botões
│       ├── SummaryView.tsx       # Resumo da reunião
│       ├── KeyPointsPanel.tsx    # Pontos principais
│       ├── NextStepsPanel.tsx    # Próximos passos
│       ├── RecordingBar.tsx      # Barra de gravação com timer
│       └── SettingsModal.tsx     # Configurações (3 abas)
│
├── src-tauri/                    # Backend Rust (Tauri v2)
│   ├── Cargo.toml                # Deps: tauri, serde, cpal, hound, rusqlite
│   ├── tauri.conf.json           # Config do Tauri
│   └── src/
│       ├── main.rs               # Entry point Rust
│       ├── lib.rs                # Setup + Tauri commands
│       ├── audio.rs              # Gravação (mic, loopback, mix)
│       ├── whisper.rs            # Integração whisper.cpp CLI
│       └── database.rs           # SQLite (meetings, settings, state)
│
└── dist/                         # Build de produção (gerado)
```

---

## 🔥 Solução de Erros Comuns

### ❌ `'cargo' is not recognized` / `CommandNotFoundException`

**Causa:** Rust não está instalado ou o PATH não foi atualizado.

**Solução:**
```powershell
# 1. Instale o Rust
winget install Rustlang.Rustup

# 2. FECHE e REABRA o terminal completamente
# 3. Verifique:
cargo --version
```

Se instalou mas ainda não funciona:
```powershell
# Adicione manualmente ao PATH da sessão atual:
$env:PATH += ";$env:USERPROFILE\.cargo\bin"
cargo --version

# Para persistir, adicione %USERPROFILE%\.cargo\bin ao PATH do sistema:
# Painel de Controle → Sistema → Variáveis de Ambiente → Path → Editar → Novo
```

---

### ❌ `error: linker 'link.exe' not found`

**Causa:** MSVC Build Tools não instalado ou workload "Desktop development with C++" não selecionado.

**Solução:**
1. Abra o **Visual Studio Installer**
2. No **Build Tools 2022**, clique em **"Modificar"**
3. Marque **"Desktop development with C++"**
4. Clique em **"Modificar"** e aguarde
5. Reinicie o terminal

---

### ❌ `error: toolchain 'stable-x86_64-pc-windows-gnu' is not installed`

**Causa:** A toolchain padrão está definida como GNU em vez de MSVC.

**Solução:**
```powershell
rustup default stable-msvc
rustup show   # Confirme que mostra "stable-x86_64-pc-windows-msvc"
```

---

### ❌ `error[E0463]: can't find crate for 'std'`

**Causa:** Toolchain corrompida ou incompleta.

**Solução:**
```powershell
rustup update
rustup component add rust-std
```

---

### ❌ `npm run tauri:dev` trava ou falha silenciosamente

**Solução:**
```powershell
# 1. Limpe o cache de build do Rust
Remove-Item -Recurse -Force .\src-tauri\target -ErrorAction SilentlyContinue

# 2. Reinstale deps do Node
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
npm install

# 3. Tente novamente
npm run tauri:dev
```

---

### ❌ Erros de permissão (`Access is denied`)

**Solução:**
- Execute o terminal como **Administrador** durante a instalação
- Certifique-se de que o antivírus não está bloqueando `rustc.exe` ou `cargo.exe`

---

### ❌ `failed to run light.exe` (ao gerar MSI)

**Causa:** Feature VBSCRIPT desabilitada no Windows.

**Solução:**
1. Abra **Configurações → Apps → Recursos Opcionais → Mais recursos do Windows**
2. Encontre **VBSCRIPT** e ative
3. Reinicie o computador

---

## ✅ Checklist Rápido

Use este checklist para verificar se o ambiente está pronto:

```
[ ] Node.js instalado e no PATH → node --version
[ ] npm instalado → npm --version
[ ] Microsoft C++ Build Tools instalado com workload "Desktop development with C++"
[ ] Rust instalado via rustup → rustc --version
[ ] Toolchain MSVC como padrão → rustup show (deve mostrar stable-msvc)
[ ] Cargo funcional → cargo --version
[ ] Teste de compilação → cargo new test && cargo build (dentro do test)
[ ] WebView2 presente (Windows 10 1803+ já tem)
[ ] npm install concluído sem erros
[ ] npm run dev funciona (abre no navegador)
[ ] npm run tauri:dev funciona (abre janela desktop)
```

---

## 📚 Links Oficiais

| Recurso | URL |
|---|---|
| Tauri v2 — Pré-requisitos | https://tauri.app/start/prerequisites/ |
| Tauri v2 — Criar Projeto | https://tauri.app/start/create-project/ |
| Rust — Instalar | https://www.rust-lang.org/tools/install |
| rustup | https://rustup.rs |
| Visual Studio Build Tools | https://visualstudio.microsoft.com/visual-cpp-build-tools/ |
| WebView2 Runtime | https://developer.microsoft.com/en-us/microsoft-edge/webview2/ |
| Node.js | https://nodejs.org |

---

## 📄 Licença

MIT
