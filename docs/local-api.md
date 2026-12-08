# 本地 API

Choyeon Note 桌面版可以开一个只监听本机的 HTTP 接口，让脚本、快捷指令、自动化工具直接读写在用的笔记目录。接口默认**关闭**，需要在「设置 → API 接入」里打开。

## 安全边界

- 只绑 `127.0.0.1`，不监听外部网卡，局域网里的其他设备连不上。
- 除 `GET /` 的服务发现外，所有请求都必须带 API Key。
- 所有路径都会做「相对笔记目录」的校验：`..`、绝对路径、指向目录外的符号链接一律拒绝。
- 删除走应用的回收站，不是永久删除，用户可以在「最近删除」里还原。
- API 写入不打「自身写入」标记，所以文件监听会把变更推给界面，列表会自动刷新。

## 开启与配置

1. 打开「设置 → API 接入」，启用「本地 API」。
2. 记下端口（默认 `47821`）与 API Key。
3. 把 Key 放进环境变量，后续命令都用它：

```bash
export CHOYEON_API_KEY="chn_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
export CHOYEON_API="http://127.0.0.1:47821"
```

配置持久化在用户数据目录的 `api.json`（Windows 为 `%APPDATA%\choyeon-note\api.json`），随应用启动自启（若上次是开启状态）。「重置」会立即作废旧 Key，已配置的脚本需要同步更新。

## 鉴权

两种写法等价：

```
Authorization: Bearer <key>
X-API-Key: <key>
```

没有 Key、Key 错误 → `401`：

```json
{ "ok": false, "error": "unauthorized", "message": "缺少或错误的 API Key（请求头 Authorization: Bearer <key>）" }
```

## 接口一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/` | 服务发现（不鉴权），返回服务名与版本 |
| GET | `/api/health` | 状态、笔记数量、当前笔记目录 |
| GET | `/api/notes` | 列出笔记，支持 `folder` / `limit` / `offset` |
| POST | `/api/notes` | 新建笔记，返回相对路径 |
| GET | `/api/notes/{path}` | 读取单篇（含正文） |
| PUT | `/api/notes/{path}` | 覆盖正文 |
| POST | `/api/notes/{path}/append` | 在末尾追加正文 |
| DELETE | `/api/notes/{path}` | 移入回收站 |
| GET | `/api/folders` | 列出目录 |

`{path}` 是相对笔记目录的路径，`/` 分隔，需要 URL 编码（中文文件名可用 `%E4%BC%9A%E8%AE%AE...` 或直接交给 curl 转义）。只接受 `.md` / `.markdown` / `.txt`。

## 示例

### 列出笔记

```bash
curl -H "Authorization: Bearer $CHOYEON_API_KEY" "$CHOYEON_API/api/notes?limit=20"
```

```json
{
  "ok": true,
  "folder": "",
  "total": 42,
  "count": 20,
  "notes": [
    { "path": "工作/周报.md", "title": "周报", "modified": 1765200000000, "size": 812 }
  ]
}
```

### 新建笔记

```bash
curl -X POST "$CHOYEON_API/api/notes" \
  -H "Authorization: Bearer $CHOYEON_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "会议纪要",
    "content": "# 会议纪要\n\n- 结论：先发 MVP",
    "folder": "工作",
    "tags": ["meeting", "work"]
  }'
```

- `title` 决定文件名，非法字符会被替换，撞名自动加 ` 1`、` 2`。
- `content` 省略时写入 `# {title}` 的空模板。
- `tags` 非空时写成 frontmatter：`---\ntags: [meeting, work]\n---`。
- `folder` 不存在会自动创建（仍在笔记目录内）。

```json
{ "ok": true, "path": "工作/会议纪要.md", "title": "会议纪要", "fileName": "会议纪要.md", "tags": ["meeting", "work"] }
```

### 读取 / 覆盖 / 追加

```bash
curl -H "Authorization: Bearer $CHOYEON_API_KEY" "$CHOYEON_API/api/notes/工作/会议纪要.md"

curl -X PUT "$CHOYEON_API/api/notes/工作/会议纪要.md" \
  -H "Authorization: Bearer $CHOYEON_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"content":"# 会议纪要\n\n重写后的正文"}'

curl -X POST "$CHOYEON_API/api/notes/工作/会议纪要.md/append" \
  -H "Authorization: Bearer $CHOYEON_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"content":"- 新增待办：周三前出设计稿"}'
```

追加时会保证上一行完整：两边都没有换行时自动补一个，不会把两段粘成一行。

### 删除

```bash
curl -X DELETE -H "Authorization: Bearer $CHOYEON_API_KEY" "$CHOYEON_API/api/notes/工作/会议纪要.md"
```

返回 `{ "ok": true, "path": "...", "trashed": true }`。文件进的是应用回收站，`/api/notes` 里立刻看不到，但「最近删除」能还原。

## 错误格式

统一返回：

```json
{ "ok": false, "error": "code", "message": "人类可读的说明" }
```

| HTTP | error | 触发条件 |
|---|---|---|
| 400 | `invalid-body` | JSON 解析失败、缺少 `content` |
| 400 | `invalid-path` | 绝对路径、含 `..`、扩展名不支持 |
| 401 | `unauthorized` | 缺少或错误的 Key |
| 403 | `access-denied` | 路径解析到笔记目录之外 |
| 404 | `not-found` | 笔记 / 目录 / 接口不存在 |
| 405 | `method-not-allowed` | 方法不支持 |
| 409 | `notes-path-missing` | 还没设置笔记目录 |
| 413 | `body-too-large` | 请求体超过 4MB |
| 500 | `write-failed` / `read-failed` / `trash-failed` | 磁盘或回收站操作失败 |

## 限制

- 请求体上限 4MB，笔记正文请拆分或改用多条追加。
- 单线程串行处理请求：本地单人使用足够，不要拿它当并发服务。
- 没有 CORS 头：浏览器的 `fetch` 跨源调用会被拦，请用 curl / Python / Node 之类的本机脚本。
- 认证是单个静态 Key，没有多用户与权限分级；不要把 Key 写进公开仓库或截图。
