//! 本地 HTTP API：用 API Key 鉴权的笔记读写接口。
//!
//! 设计约束（与桌面端既有安全模型保持一致）：
//! - 只绑 `127.0.0.1`，不监听外部网卡，外部机器无法直连；
//! - 每个请求都要校验 API Key（`Authorization: Bearer <key>` 或 `X-API-Key`）；
//! - 所有路径都走 `util::validate_path_async`，越界路径与符号链接逃逸一律拒绝；
//! - 删除是「移入应用回收站」，不是永久删除，用户可在最近删除里还原；
//! - 写盘**不**打 `mark_self_write` 标记：API 属于外部写入方，要让目录监听把
//!   变更推给渲染进程，界面才能立刻看到新笔记。

use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    sync::Arc,
    thread::{self, JoinHandle},
    time::{SystemTime, UNIX_EPOCH},
};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::State;
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};
use walkdir::WalkDir;

use crate::{
    state::AppState,
    trash,
    util::{
        backend_log, is_note_extension, path_string, read_json, validate_path, validate_path_async,
        write_json_atomic,
    },
};

/// 默认端口。避开常用开发端口，方便脚本里记。
pub const DEFAULT_PORT: u16 = 47821;
const DEFAULT_NOTE_TITLE: &str = "无标题笔记";
const DEFAULT_NOTE_EXTENSION: &str = "md";
/// 单个请求体上限。笔记正文最大按 4MB 算，超过直接 413，避免内存被吃满。
const MAX_BODY_BYTES: u64 = 4 * 1024 * 1024;
const LIST_DEFAULT_LIMIT: usize = 100;
const LIST_MAX_LIMIT: usize = 500;
/// 列表里取标题只读文件头，不整篇读进来。
const TITLE_SCAN_BYTES: u64 = 4096;
const MAX_NAME_COLLISION: usize = 1000;

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

#[derive(Clone)]
pub struct ApiConfig {
    pub enabled: bool,
    pub port: u16,
    pub key: String,
    pub created_at: String,
}

impl Default for ApiConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            port: DEFAULT_PORT,
            key: generate_key(),
            created_at: now_iso(),
        }
    }
}

impl ApiConfig {
    /// 从 `api.json` 读配置。字段缺失/被手工改坏时逐项回退，不让一个坏字段
    /// 把整份配置丢掉（否则每次启动都会换一把新 Key）。
    pub fn load(state: &AppState) -> Self {
        let raw = read_json(&state.api_file(), Value::Null);
        if !raw.is_object() {
            return Self::default();
        }
        let enabled = raw
            .get("enabled")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let port = raw
            .get("port")
            .and_then(Value::as_u64)
            .filter(|p| (1024..=65535).contains(p))
            .map(|p| p as u16)
            .unwrap_or(DEFAULT_PORT);
        let key = raw
            .get("key")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|k| k.len() >= 32)
            .map(str::to_string)
            .unwrap_or_else(generate_key);
        let created_at = raw
            .get("createdAt")
            .and_then(Value::as_str)
            .map(str::to_string)
            .unwrap_or_else(now_iso);
        Self {
            enabled,
            port,
            key,
            created_at,
        }
    }

    pub fn save(&self, state: &AppState) {
        let value = json!({
            "enabled": self.enabled,
            "port": self.port,
            "key": self.key,
            "createdAt": self.created_at,
        });
        let _ = write_json_atomic(&state.api_file(), &value);
    }

    pub fn snapshot(&self, running: bool) -> Value {
        json!({
            "enabled": self.enabled,
            "port": self.port,
            "key": self.key,
            "createdAt": self.created_at,
            "running": running,
            "url": format!("http://127.0.0.1:{}", self.port),
        })
    }
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

/// 32 字节里的 24 字节十六进制（48 字符）+ `chn_` 前缀。
/// 用 CSPRNG 而不是时间戳拼接：API Key 一旦弱，本机任何程序都能爆破。
fn generate_key() -> String {
    let mut bytes = [0u8; 24];
    if getrandom::fill(&mut bytes).is_err() {
        // 理论上不会走到这里；真失败时退化到摘要，至少保证功能可用。
        let seed = format!("{:?}:{}", SystemTime::now(), std::process::id());
        let digest = Sha256::digest(seed.as_bytes());
        bytes.copy_from_slice(&digest[..24]);
    }
    let mut out = String::with_capacity(4 + 48);
    out.push_str("chn_");
    for byte in bytes {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

// ---------------------------------------------------------------------------
// 服务生命周期
// ---------------------------------------------------------------------------

pub struct ApiRuntime {
    pub port: u16,
    server: Arc<Server>,
    thread: Option<JoinHandle<()>>,
}

impl ApiRuntime {
    fn shutdown(mut self) {
        // unblock 让 recv()/incoming_requests() 立刻返回，线程才能退出。
        self.server.unblock();
        if let Some(handle) = self.thread.take() {
            let _ = handle.join();
        }
    }
}

fn is_running(state: &AppState) -> bool {
    state
        .api
        .server
        .lock()
        .map(|guard| guard.is_some())
        .unwrap_or(false)
}

/// 启动服务。已在跑则直接返回当前端口（幂等）。
pub fn start(state: &Arc<AppState>) -> Result<u16, String> {
    {
        let guard = state.api.server.lock().map_err(|_| "state-locked".to_string())?;
        if let Some(runtime) = guard.as_ref() {
            return Ok(runtime.port);
        }
    }
    let config = state
        .api
        .config
        .lock()
        .map_err(|_| "state-locked".to_string())?
        .clone();
    if !config.enabled {
        return Err("disabled".to_string());
    }
    if state.notes_path.lock().map(|p| p.is_none()).unwrap_or(true) {
        return Err("notes-path-missing".to_string());
    }

    let address = format!("127.0.0.1:{}", config.port);
    let server = Arc::new(Server::http(&address).map_err(|e| format!("bind-failed: {e}"))?);
    let accept = server.clone();
    let worker = state.clone();
    let thread = thread::Builder::new()
        .name("choyeon-note-api".to_string())
        .spawn(move || {
            for request in accept.incoming_requests() {
                handle_request(&worker, request);
            }
        })
        .map_err(|e| format!("spawn-failed: {e}"))?;

    *state
        .api
        .server
        .lock()
        .map_err(|_| "state-locked".to_string())? = Some(ApiRuntime {
        port: config.port,
        server,
        thread: Some(thread),
    });
    backend_log(
        state,
        "api",
        "info",
        "本地 API 已启动",
        Some(json!({ "port": config.port })),
    );
    Ok(config.port)
}

pub fn stop(state: &AppState) {
    let runtime = state.api.server.lock().ok().and_then(|mut g| g.take());
    if let Some(runtime) = runtime {
        backend_log(
            state,
            "api",
            "info",
            "本地 API 已停止",
            Some(json!({ "port": runtime.port })),
        );
        runtime.shutdown();
    }
}

/// 应用启动时按配置自启。失败只记日志，不阻塞窗口 —— 端口被占用是常见情况。
pub fn autostart(state: &Arc<AppState>) {
    let enabled = state
        .api
        .config
        .lock()
        .map(|c| c.enabled)
        .unwrap_or(false);
    if !enabled {
        return;
    }
    if let Err(error) = start(state) {
        backend_log(
            state,
            "api",
            "error",
            "本地 API 启动失败",
            Some(json!({ "error": error })),
        );
    }
}

fn restart(state: &Arc<AppState>) -> Result<(), String> {
    stop(state);
    let enabled = state
        .api
        .config
        .lock()
        .map(|c| c.enabled)
        .unwrap_or(false);
    if enabled {
        start(state).map(|_| ())
    } else {
        Ok(())
    }
}

fn config_payload(state: &AppState) -> Value {
    let snapshot = state
        .api
        .config
        .lock()
        .map(|c| c.snapshot(is_running(state)))
        .unwrap_or_else(|_| json!({}));
    json!({ "ok": true, "config": snapshot })
}

// ---------------------------------------------------------------------------
// Tauri 命令（设置页调用）
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn api_get_config(state: State<'_, Arc<AppState>>) -> Value {
    config_payload(&state)
}

#[tauri::command]
pub fn api_set_enabled(state: State<'_, Arc<AppState>>, enabled: bool) -> Value {
    let app = state.inner().clone();
    if let Ok(mut config) = app.api.config.lock() {
        config.enabled = enabled;
        config.save(&app);
    }
    let outcome = if enabled {
        start(&app).map(|_| ())
    } else {
        stop(&app);
        Ok(())
    };
    match outcome {
        Ok(()) => {
            backend_log(
                &app,
                "api",
                "info",
                if enabled { "API 开关已开启" } else { "API 开关已关闭" },
                None,
            );
            config_payload(&app)
        }
        Err(message) => {
            backend_log(
                &app,
                "api",
                "error",
                "切换 API 开关失败",
                Some(json!({ "error": message })),
            );
            let mut payload = config_payload(&app);
            payload["ok"] = json!(false);
            payload["error"] = json!("start-failed");
            payload["message"] = json!(message);
            payload
        }
    }
}

#[tauri::command]
pub fn api_set_port(state: State<'_, Arc<AppState>>, port: u16) -> Value {
    let app = state.inner().clone();
    if !(1024..=65535).contains(&port) {
        return json!({ "ok": false, "error": "invalid-port", "message": "端口需在 1024-65535 之间" });
    }
    if let Ok(mut config) = app.api.config.lock() {
        config.port = port;
        config.save(&app);
    }
    match restart(&app) {
        Ok(()) => config_payload(&app),
        Err(message) => {
            backend_log(
                &app,
                "api",
                "error",
                "切换 API 端口失败",
                Some(json!({ "port": port, "error": message })),
            );
            let mut payload = config_payload(&app);
            payload["ok"] = json!(false);
            payload["error"] = json!("port-in-use");
            payload["message"] = json!(message);
            payload
        }
    }
}

#[tauri::command]
pub fn api_regenerate_key(state: State<'_, Arc<AppState>>) -> Value {
    let app = state.inner().clone();
    if let Ok(mut config) = app.api.config.lock() {
        config.key = generate_key();
        config.created_at = now_iso();
        config.save(&app);
    }
    // 鉴权每次请求都读配置，所以换 Key 不需要重启监听。
    backend_log(&app, "api", "info", "API Key 已重置", None);
    config_payload(&app)
}

// ---------------------------------------------------------------------------
// HTTP 层
// ---------------------------------------------------------------------------

struct Route {
    segments: Vec<String>,
    query: HashMap<String, String>,
}

struct ApiError {
    status: u16,
    code: &'static str,
    message: String,
}

impl ApiError {
    fn new(status: u16, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
        }
    }

    fn from_io(error: std::io::Error, code: &'static str) -> Self {
        Self::new(500, code, error.to_string())
    }

    fn to_json(&self) -> Value {
        json!({ "ok": false, "error": self.code, "message": self.message })
    }
}

fn handle_request(state: &Arc<AppState>, mut request: Request) {
    let method = request.method().clone();
    let route = parse_url(request.url());

    // 服务发现不鉴权：只回服务名与版本，方便脚本探测「端口上跑的是不是它」。
    if method == Method::Get && route.segments.is_empty() {
        respond_json(
            request,
            200,
            json!({
                "ok": true,
                "service": "choyeon-note-api",
                "version": env!("CARGO_PKG_VERSION"),
            }),
        );
        return;
    }

    if !authorized(state, &request) {
        backend_log(
            state,
            "api",
            "warn",
            "拒绝未授权的 API 请求",
            Some(json!({
                "method": method.to_string(),
                "path": route.segments.join("/"),
            })),
        );
        respond_json(
            request,
            401,
            json!({
                "ok": false,
                "error": "unauthorized",
                "message": "缺少或错误的 API Key（请求头 Authorization: Bearer <key>）",
            }),
        );
        return;
    }

    let (status, body) = dispatch(state, &mut request, &method, &route);
    if status >= 400 {
        backend_log(
            state,
            "api",
            "warn",
            "API 请求失败",
            Some(json!({
                "method": method.to_string(),
                "path": route.segments.join("/"),
                "status": status,
                "error": body.get("error").cloned().unwrap_or(Value::Null),
            })),
        );
    }
    respond_json(request, status, body);
}

fn authorized(state: &AppState, request: &Request) -> bool {
    let expected = state
        .api
        .config
        .lock()
        .map(|config| config.key.clone())
        .unwrap_or_default();
    if expected.len() < 32 {
        return false;
    }
    let presented = request.headers().iter().find_map(|header| {
        if header.field.equiv("Authorization") {
            header
                .value
                .as_str()
                .trim()
                .strip_prefix("Bearer ")
                .map(str::trim)
                .map(str::to_string)
        } else if header.field.equiv("X-API-Key") {
            Some(header.value.as_str().trim().to_string())
        } else {
            None
        }
    });
    match presented {
        Some(token) => same_key(&token, &expected),
        None => false,
    }
}

/// 先各自摘要再比较：避免逐字节提前返回泄露 Key 前缀，也顺手抹平长度差异。
fn same_key(presented: &str, expected: &str) -> bool {
    let a = Sha256::digest(presented.as_bytes());
    let b = Sha256::digest(expected.as_bytes());
    a.iter().zip(b.iter()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn dispatch(
    state: &Arc<AppState>,
    request: &mut Request,
    method: &Method,
    route: &Route,
) -> (u16, Value) {
    let segments: Vec<&str> = route.segments.iter().map(String::as_str).collect();
    let outcome: Result<Value, ApiError> = match method {
        Method::Get => match segments.as_slice() {
            ["api", "health"] => health(state),
            ["api", "notes"] => list_notes(state, route),
            ["api", "folders"] => list_folders(state),
            ["api", "notes", rest @ ..] if !rest.is_empty() => read_note(state, &rest.join("/")),
            _ => Err(ApiError::new(404, "not-found", "接口不存在")),
        },
        Method::Post => match segments.as_slice() {
            ["api", "notes"] => create_note(state, request),
            ["api", "notes", rest @ ..] if rest.len() >= 2 && rest.last() == Some(&"append") => {
                append_note(state, request, &rest[..rest.len() - 1].join("/"))
            }
            _ => Err(ApiError::new(404, "not-found", "接口不存在")),
        },
        Method::Put => match segments.as_slice() {
            ["api", "notes", rest @ ..] if !rest.is_empty() => {
                update_note(state, request, &rest.join("/"))
            }
            _ => Err(ApiError::new(404, "not-found", "接口不存在")),
        },
        Method::Delete => match segments.as_slice() {
            ["api", "notes", rest @ ..] if !rest.is_empty() => delete_note(state, &rest.join("/")),
            _ => Err(ApiError::new(404, "not-found", "接口不存在")),
        },
        _ => Err(ApiError::new(
            405,
            "method-not-allowed",
            "不支持的请求方法",
        )),
    };
    match outcome {
        Ok(value) => (200, value),
        Err(error) => (error.status, error.to_json()),
    }
}

fn respond_json(request: Request, status: u16, body: Value) {
    let payload = body.to_string();
    let mut response = Response::from_string(payload).with_status_code(StatusCode(status));
    if let Ok(header) =
        Header::from_bytes(&b"Content-Type"[..], &b"application/json; charset=utf-8"[..])
    {
        response.add_header(header);
    }
    if let Ok(header) = Header::from_bytes(&b"Cache-Control"[..], &b"no-store"[..]) {
        response.add_header(header);
    }
    let _ = request.respond(response);
}

fn parse_url(url: &str) -> Route {
    let (raw_path, raw_query) = match url.split_once('?') {
        Some((path, query)) => (path, query),
        None => (url, ""),
    };
    let segments = raw_path
        .trim_matches('/')
        .split('/')
        .filter(|segment| !segment.is_empty())
        .map(percent_decode)
        .collect::<Vec<_>>();
    let mut query = HashMap::new();
    for pair in raw_query.split('&').filter(|pair| !pair.is_empty()) {
        let (key, value) = match pair.split_once('=') {
            Some((key, value)) => (key, value),
            None => (pair, ""),
        };
        query.insert(percent_decode(key), percent_decode(value));
    }
    Route { segments, query }
}

/// 只处理 `%XX`；路径里的 `+` 是字面量，不按表单语义解成空格。
fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            if let (Some(high), Some(low)) = (hex_value(bytes[index + 1]), hex_value(bytes[index + 2]))
            {
                out.push(high * 16 + low);
                index += 3;
                continue;
            }
        }
        out.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn read_json_body(request: &mut Request) -> Result<Value, ApiError> {
    if request.body_length().unwrap_or(0) as u64 > MAX_BODY_BYTES {
        return Err(ApiError::new(413, "body-too-large", "请求体超过 4MB 上限"));
    }
    let mut buffer = Vec::new();
    request
        .as_reader()
        .take(MAX_BODY_BYTES + 1)
        .read_to_end(&mut buffer)
        .map_err(|_| ApiError::new(400, "invalid-body", "读取请求体失败"))?;
    if buffer.len() as u64 > MAX_BODY_BYTES {
        return Err(ApiError::new(413, "body-too-large", "请求体超过 4MB 上限"));
    }
    if buffer.is_empty() {
        return Ok(json!({}));
    }
    serde_json::from_slice::<Value>(&buffer)
        .map_err(|error| ApiError::new(400, "invalid-body", format!("JSON 解析失败：{error}")))
}

// ---------------------------------------------------------------------------
// 业务处理
// ---------------------------------------------------------------------------

fn notes_root(state: &AppState) -> Result<PathBuf, ApiError> {
    state
        .notes_path
        .lock()
        .map_err(|_| ApiError::new(500, "state-locked", "笔记目录状态不可用"))?
        .clone()
        .ok_or_else(|| ApiError::new(409, "notes-path-missing", "尚未设置笔记目录"))
}

fn health(state: &AppState) -> Result<Value, ApiError> {
    let root = notes_root(state)?;
    Ok(json!({
        "ok": true,
        "service": "choyeon-note-api",
        "version": env!("CARGO_PKG_VERSION"),
        "notesPath": path_string(&root),
        "noteCount": count_notes(&root),
    }))
}

fn count_notes(root: &Path) -> usize {
    WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_file())
        .filter(|entry| !is_hidden(root, entry.path()))
        .filter(|entry| entry.file_name().to_str().is_some_and(is_note_extension))
        .count()
}

fn list_notes(state: &AppState, route: &Route) -> Result<Value, ApiError> {
    let root = notes_root(state)?;
    let base = match route
        .query
        .get("folder")
        .map(String::as_str)
        .map(str::trim)
        .filter(|folder| !folder.is_empty())
    {
        Some(folder) => resolve_dir(state, folder)?,
        None => root.clone(),
    };
    let limit = route
        .query
        .get("limit")
        .and_then(|value| value.parse::<usize>().ok())
        .unwrap_or(LIST_DEFAULT_LIMIT)
        .clamp(1, LIST_MAX_LIMIT);
    let offset = route
        .query
        .get("offset")
        .and_then(|value| value.parse::<usize>().ok())
        .unwrap_or(0);

    let mut files: Vec<(PathBuf, SystemTime, u64)> = Vec::new();
    for entry in WalkDir::new(&base)
        .follow_links(false)
        .into_iter()
        .filter_map(Result::ok)
    {
        if !entry.file_type().is_file() || is_hidden(&root, entry.path()) {
            continue;
        }
        if !entry.file_name().to_str().is_some_and(is_note_extension) {
            continue;
        }
        let metadata = match entry.metadata() {
            Ok(metadata) => metadata,
            Err(_) => continue,
        };
        files.push((
            entry.path().to_path_buf(),
            metadata.modified().unwrap_or(UNIX_EPOCH),
            metadata.len(),
        ));
    }
    files.sort_by(|left, right| right.1.cmp(&left.1));

    let total = files.len();
    let notes = files
        .into_iter()
        .skip(offset)
        .take(limit)
        .map(|(path, modified, size)| {
            json!({
                "path": relative_path(&root, &path),
                "title": note_title(&path),
                "modified": to_millis(modified),
                "size": size,
            })
        })
        .collect::<Vec<_>>();

    Ok(json!({
        "ok": true,
        "folder": relative_path(&root, &base),
        "total": total,
        "count": notes.len(),
        "notes": notes,
    }))
}

fn list_folders(state: &AppState) -> Result<Value, ApiError> {
    let root = notes_root(state)?;
    let mut folders: Vec<String> = WalkDir::new(&root)
        .follow_links(false)
        .min_depth(1)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_dir())
        .filter(|entry| !is_hidden(&root, entry.path()))
        .map(|entry| relative_path(&root, entry.path()))
        .collect();
    folders.sort();
    Ok(json!({ "ok": true, "count": folders.len(), "folders": folders }))
}

fn read_note(state: &AppState, relative: &str) -> Result<Value, ApiError> {
    let path = resolve_note(state, relative)?;
    let content = fs::read_to_string(&path).map_err(|error| ApiError::from_io(error, "read-failed"))?;
    let metadata = fs::metadata(&path).map_err(|error| ApiError::from_io(error, "read-failed"))?;
    let root = notes_root(state)?;
    Ok(json!({
        "ok": true,
        "path": relative_path(&root, &path),
        "title": note_title(&path),
        "content": content,
        "size": metadata.len(),
        "modified": metadata.modified().map(to_millis).unwrap_or(0),
    }))
}

fn create_note(state: &AppState, request: &mut Request) -> Result<Value, ApiError> {
    let body = read_json_body(request)?;
    let title = body
        .get("title")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| DEFAULT_NOTE_TITLE.to_string());
    let folder = body
        .get("folder")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    let tags: Vec<String> = body
        .get("tags")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .filter(|tag| !tag.is_empty())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();

    let mut content = body
        .get("content")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| format!("# {title}\n\n"));
    if !tags.is_empty() && !content.starts_with("---") {
        content = format!("---\ntags: [{}]\n---\n\n{content}", tags.join(", "));
    }

    let root = notes_root(state)?;
    let directory = match folder.as_deref() {
        Some(folder) => create_folder(state, folder)?,
        None => root.clone(),
    };
    let base_name = sanitize_file_title(&title);
    let (path, name) = unique_note_path(&directory, &base_name);
    fs::write(&path, content.as_bytes()).map_err(|error| ApiError::from_io(error, "write-failed"))?;

    let relative = relative_path(&root, &path);
    backend_log(
        state,
        "api",
        "info",
        "API 创建笔记",
        Some(json!({ "path": relative, "bytes": content.len() })),
    );
    Ok(json!({
        "ok": true,
        "path": relative,
        "title": title,
        "fileName": name,
        "tags": tags,
    }))
}

fn update_note(state: &AppState, request: &mut Request, relative: &str) -> Result<Value, ApiError> {
    let path = resolve_note(state, relative)?;
    let body = read_json_body(request)?;
    let content = body
        .get("content")
        .and_then(Value::as_str)
        .ok_or_else(|| ApiError::new(400, "invalid-body", "缺少 content 字段（字符串）"))?;
    fs::write(&path, content.as_bytes()).map_err(|error| ApiError::from_io(error, "write-failed"))?;
    let root = notes_root(state)?;
    let relative = relative_path(&root, &path);
    backend_log(
        state,
        "api",
        "info",
        "API 覆盖写入笔记",
        Some(json!({ "path": relative, "bytes": content.len() })),
    );
    Ok(json!({ "ok": true, "path": relative, "title": note_title(&path), "bytes": content.len() }))
}

fn append_note(state: &AppState, request: &mut Request, relative: &str) -> Result<Value, ApiError> {
    let path = resolve_note(state, relative)?;
    let body = read_json_body(request)?;
    let extra = body
        .get("content")
        .and_then(Value::as_str)
        .ok_or_else(|| ApiError::new(400, "invalid-body", "缺少 content 字段（字符串）"))?;
    let mut existing =
        fs::read_to_string(&path).map_err(|error| ApiError::from_io(error, "read-failed"))?;
    // 追加语义要保住上一行的完整性：两边都不带换行时补一个，避免两段粘成一行。
    if !existing.is_empty() && !existing.ends_with('\n') && !extra.starts_with('\n') {
        existing.push('\n');
    }
    existing.push_str(extra);
    let mut file =
        fs::File::create(&path).map_err(|error| ApiError::from_io(error, "write-failed"))?;
    file.write_all(existing.as_bytes())
        .map_err(|error| ApiError::from_io(error, "write-failed"))?;
    let root = notes_root(state)?;
    let relative = relative_path(&root, &path);
    backend_log(
        state,
        "api",
        "info",
        "API 追加写入笔记",
        Some(json!({ "path": relative, "appended": extra.len() })),
    );
    Ok(json!({
        "ok": true,
        "path": relative,
        "appended": extra.len(),
        "size": existing.len(),
        "title": note_title(&path),
    }))
}

fn delete_note(state: &AppState, relative: &str) -> Result<Value, ApiError> {
    let path = resolve_note(state, relative)?;
    if path.is_dir() {
        return Err(ApiError::new(400, "invalid-target", "只支持删除笔记文件"));
    }
    let outcome = trash::move_to_library_trash(state, &path);
    if outcome.get("ok").and_then(Value::as_bool) != Some(true) {
        return Err(ApiError::new(
            500,
            "trash-failed",
            outcome
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("移入回收站失败")
                .to_string(),
        ));
    }
    let root = notes_root(state)?;
    let relative = relative_path(&root, &path);
    backend_log(
        state,
        "api",
        "info",
        "API 删除笔记（移入回收站）",
        Some(json!({ "path": relative })),
    );
    Ok(json!({ "ok": true, "path": relative, "trashed": true }))
}

// ---------------------------------------------------------------------------
// 路径与命名
// ---------------------------------------------------------------------------

fn resolve_note(state: &AppState, relative: &str) -> Result<PathBuf, ApiError> {
    let root = notes_root(state)?;
    let trimmed = relative.trim().trim_matches('/');
    if trimmed.is_empty() {
        return Err(ApiError::new(400, "invalid-path", "缺少笔记路径"));
    }
    let candidate = Path::new(trimmed);
    if candidate.is_absolute() {
        return Err(ApiError::new(400, "invalid-path", "路径必须相对笔记目录"));
    }
    if !has_only_plain_segments(candidate) {
        return Err(ApiError::new(400, "invalid-path", "路径不能包含 . 或 .. 段"));
    }
    if !candidate
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(is_note_extension)
    {
        return Err(ApiError::new(400, "invalid-path", "只支持 .md / .markdown / .txt 笔记"));
    }
    let target = path_string(&root.join(candidate));
    let safe = validate_path_async(&Some(root), &target).map_err(|error| {
        ApiError::new(403, "access-denied", error.message)
    })?;
    if !safe.is_file() {
        return Err(ApiError::new(404, "not-found", "笔记不存在"));
    }
    Ok(safe)
}

fn resolve_dir(state: &AppState, folder: &str) -> Result<PathBuf, ApiError> {
    let root = notes_root(state)?;
    let candidate = Path::new(folder.trim());
    if candidate.is_absolute() || !has_only_plain_segments(candidate) {
        return Err(ApiError::new(400, "invalid-path", "目录路径非法"));
    }
    let target = path_string(&root.join(candidate));
    let safe = validate_path_async(&Some(root), &target)
        .map_err(|error| ApiError::new(403, "access-denied", error.message))?;
    if !safe.is_dir() {
        return Err(ApiError::new(404, "not-found", "目录不存在"));
    }
    Ok(safe)
}

fn create_folder(state: &AppState, folder: &str) -> Result<PathBuf, ApiError> {
    let root = notes_root(state)?;
    let candidate = Path::new(folder.trim());
    if candidate.is_absolute() || !has_only_plain_segments(candidate) {
        return Err(ApiError::new(400, "invalid-path", "目录路径非法"));
    }
    let target = root.join(candidate);
    // 先做lexical 检查，再建目录：建完再做 realpath 校验，防止中途被符号链接换掉。
    validate_path(&Some(root.clone()), &path_string(&target))
        .map_err(|error| ApiError::new(403, "access-denied", error.message))?;
    fs::create_dir_all(&target).map_err(|error| ApiError::from_io(error, "write-failed"))?;
    validate_path_async(&Some(root), &path_string(&target))
        .map_err(|error| ApiError::new(403, "access-denied", error.message))
}

fn has_only_plain_segments(path: &Path) -> bool {
    path.components().all(|component| match component {
        Component::Normal(_) => true,
        Component::CurDir => true,
        _ => false,
    })
}

fn is_hidden(root: &Path, path: &Path) -> bool {
    path.strip_prefix(root)
        .map(|relative| {
            relative
                .components()
                .any(|component| component.as_os_str().to_string_lossy().starts_with('.'))
        })
        .unwrap_or(false)
}

fn relative_path(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .components()
        .map(|component| component.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/")
}

fn to_millis(time: SystemTime) -> i64 {
    time.duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// 文件名清洗：Windows 不允许的字符一律换成空格，去掉首尾点与空格，
/// 再避开 DOS 设备名（CON/PRN/AUX/NUL/COM1...），否则写入会直接失败。
fn sanitize_file_title(title: &str) -> String {
    let mut cleaned = String::with_capacity(title.len());
    for character in title.chars() {
        if character.is_control() {
            continue;
        }
        match character {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => cleaned.push(' '),
            _ => cleaned.push(character),
        }
    }
    let mut name = cleaned.trim().trim_matches('.').trim().to_string();
    if name.chars().count() > 80 {
        name = name.chars().take(80).collect::<String>().trim_end().to_string();
    }
    if name.is_empty() {
        return DEFAULT_NOTE_TITLE.to_string();
    }
    let upper = name.to_ascii_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"];
    let reserved_com = upper.len() == 4
        && upper.starts_with("COM")
        && upper.as_bytes()[3].is_ascii_digit();
    if reserved.contains(&upper.as_str()) || reserved_com {
        name = format!("_{name}");
    }
    name
}

/// 撞名时按 `名字 1.md`、`名字 2.md` 递增，和应用内新建笔记的口径一致。
fn unique_note_path(directory: &Path, base_name: &str) -> (PathBuf, String) {
    let mut index = 0usize;
    loop {
        let name = if index == 0 {
            format!("{base_name}.{DEFAULT_NOTE_EXTENSION}")
        } else {
            format!("{base_name} {index}.{DEFAULT_NOTE_EXTENSION}")
        };
        let candidate = directory.join(&name);
        if !candidate.exists() || index >= MAX_NAME_COLLISION {
            return (candidate, name);
        }
        index += 1;
    }
}

// ---------------------------------------------------------------------------
// Markdown 标题
// ---------------------------------------------------------------------------

fn note_title(path: &Path) -> String {
    read_title(path).unwrap_or_else(|| {
        path.file_stem()
            .map(|stem| stem.to_string_lossy().into_owned())
            .unwrap_or_default()
    })
}

fn read_title(path: &Path) -> Option<String> {
    let file = fs::File::open(path).ok()?;
    let mut buffer = String::new();
    std::io::BufReader::new(file)
        .take(TITLE_SCAN_BYTES)
        .read_to_string(&mut buffer)
        .ok()?;
    title_from_markdown(&buffer)
}

/// 只认正文里的首个 ATX 一级标题；frontmatter 里的 `# 注释` 必须跳过，
/// 否则笔记名会被 YAML 注释改成乱七八糟的内容（前端同口径）。
fn title_from_markdown(content: &str) -> Option<String> {
    let body = strip_frontmatter(content);
    for line in body.lines().take(40) {
        let trimmed = line.trim();
        for prefix in ["# ", "#\t"] {
            if let Some(rest) = trimmed.strip_prefix(prefix) {
                let title = rest.trim();
                if !title.is_empty() {
                    return Some(title.to_string());
                }
            }
        }
    }
    None
}

fn strip_frontmatter(content: &str) -> &str {
    let text = content.strip_prefix('\u{feff}').unwrap_or(content);
    if !(text.starts_with("---\n") || text.starts_with("---\r\n")) {
        return text;
    }
    if let Some(end) = text[3..].find("\n---") {
        let rest = &text[3 + end + 4..];
        return rest.trim_start_matches(['\r', '\n']);
    }
    text
}
