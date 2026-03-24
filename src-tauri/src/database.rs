use rusqlite::{params, Connection};
use std::sync::Mutex;

// ─── Database Handle ───────────────────────────────────────────

pub struct AppDatabase {
    pub conn: Mutex<Connection>,
}

// ─── Initialization ────────────────────────────────────────────

pub fn init(app_data_dir: &std::path::Path) -> Result<AppDatabase, String> {
    std::fs::create_dir_all(app_data_dir)
        .map_err(|e| format!("Erro ao criar diretório de dados: {}", e))?;

    let db_path = app_data_dir.join("meetai.db");
    println!("[Database] Abrindo: {}", db_path.display());

    let conn = Connection::open(&db_path)
        .map_err(|e| format!("Erro ao abrir banco de dados: {}", e))?;

    // WAL mode for better performance
    conn.execute_batch("PRAGMA journal_mode=WAL;")
        .map_err(|e| format!("Erro ao configurar WAL: {}", e))?;

    // Create tables
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS meetings (
            id   TEXT PRIMARY KEY,
            data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settings (
            id   INTEGER PRIMARY KEY CHECK(id = 1),
            data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS app_state (
            key   TEXT PRIMARY KEY,
            value TEXT
        );
        ",
    )
    .map_err(|e| format!("Erro ao criar tabelas: {}", e))?;

    println!("[Database] Inicializado com sucesso");
    Ok(AppDatabase {
        conn: Mutex::new(conn),
    })
}

// ─── Meetings ──────────────────────────────────────────────────

pub fn get_all_meetings(db: &AppDatabase) -> Result<Vec<serde_json::Value>, String> {
    let conn = db.conn.lock().map_err(|e| format!("Lock error: {}", e))?;

    let mut stmt = conn
        .prepare("SELECT data FROM meetings ORDER BY rowid DESC")
        .map_err(|e| format!("Query error: {}", e))?;

    let meetings: Vec<serde_json::Value> = stmt
        .query_map([], |row| {
            let data: String = row.get(0)?;
            Ok(data)
        })
        .map_err(|e| format!("Query error: {}", e))?
        .filter_map(|r| r.ok())
        .filter_map(|data| serde_json::from_str(&data).ok())
        .collect();

    Ok(meetings)
}

pub fn save_meeting(db: &AppDatabase, meeting: &serde_json::Value) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| format!("Lock error: {}", e))?;

    let id = meeting["id"]
        .as_str()
        .ok_or("Meeting sem campo 'id'")?;
    let data =
        serde_json::to_string(meeting).map_err(|e| format!("JSON serialize error: {}", e))?;

    conn.execute(
        "INSERT OR REPLACE INTO meetings (id, data) VALUES (?1, ?2)",
        params![id, data],
    )
    .map_err(|e| format!("Insert error: {}", e))?;

    Ok(())
}

pub fn save_all_meetings(
    db: &AppDatabase,
    meetings: &[serde_json::Value],
) -> Result<(), String> {
    let mut conn = db.conn.lock().map_err(|e| format!("Lock error: {}", e))?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Transaction error: {}", e))?;

    tx.execute("DELETE FROM meetings", [])
        .map_err(|e| format!("Delete error: {}", e))?;

    for meeting in meetings {
        let id = meeting["id"]
            .as_str()
            .ok_or("Meeting sem campo 'id'")?;
        let data =
            serde_json::to_string(meeting).map_err(|e| format!("JSON error: {}", e))?;

        tx.execute(
            "INSERT INTO meetings (id, data) VALUES (?1, ?2)",
            params![id, data],
        )
        .map_err(|e| format!("Insert error: {}", e))?;
    }

    tx.commit()
        .map_err(|e| format!("Commit error: {}", e))?;

    Ok(())
}

pub fn delete_meeting(db: &AppDatabase, id: &str) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| format!("Lock error: {}", e))?;

    conn.execute("DELETE FROM meetings WHERE id = ?1", params![id])
        .map_err(|e| format!("Delete error: {}", e))?;

    Ok(())
}

// ─── Settings ──────────────────────────────────────────────────

pub fn get_settings(db: &AppDatabase) -> Result<Option<serde_json::Value>, String> {
    let conn = db.conn.lock().map_err(|e| format!("Lock error: {}", e))?;

    let result = conn.query_row("SELECT data FROM settings WHERE id = 1", [], |row| {
        let data: String = row.get(0)?;
        Ok(data)
    });

    match result {
        Ok(data) => {
            let settings =
                serde_json::from_str(&data).map_err(|e| format!("JSON parse error: {}", e))?;
            Ok(Some(settings))
        }
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(format!("Query error: {}", e)),
    }
}

pub fn save_settings(db: &AppDatabase, settings: &serde_json::Value) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| format!("Lock error: {}", e))?;

    let data =
        serde_json::to_string(settings).map_err(|e| format!("JSON serialize error: {}", e))?;

    conn.execute(
        "INSERT OR REPLACE INTO settings (id, data) VALUES (1, ?1)",
        params![data],
    )
    .map_err(|e| format!("Save error: {}", e))?;

    Ok(())
}

// ─── App State (key-value) ─────────────────────────────────────

pub fn get_state(db: &AppDatabase, key: &str) -> Result<Option<String>, String> {
    let conn = db.conn.lock().map_err(|e| format!("Lock error: {}", e))?;

    let result = conn.query_row(
        "SELECT value FROM app_state WHERE key = ?1",
        params![key],
        |row| row.get(0),
    );

    match result {
        Ok(value) => Ok(value),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(format!("Query error: {}", e)),
    }
}

pub fn set_state(db: &AppDatabase, key: &str, value: Option<&str>) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| format!("Lock error: {}", e))?;

    match value {
        Some(v) => {
            conn.execute(
                "INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)",
                params![key, v],
            )
            .map_err(|e| format!("Save error: {}", e))?;
        }
        None => {
            conn.execute("DELETE FROM app_state WHERE key = ?1", params![key])
                .map_err(|e| format!("Delete error: {}", e))?;
        }
    }

    Ok(())
}
