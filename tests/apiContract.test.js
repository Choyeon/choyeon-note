// @vitest-environment node
/**
 * 本地 API 的安全与契约守卫。
 *
 * API 是本项目里第一条「能被外部程序调用」的入口，出问题的代价和 UI bug 不是一个量级：
 * 绑到 0.0.0.0 等于把用户整个笔记目录开到局域网、绕过鉴权等于谁都能改笔记、
 * 删除直接 remove_file 等于用户没有后悔药。这些都不是 Vitest 能跑起来验证的
 * （Rust 端在 Windows GNU 工具链下 `cargo test` 跑不了），只能用源码级守卫钉死。
 *
 * 这里断言的是「实现形态」，不是「实现细节」：路由表、鉴权头、路径校验函数、
 * 回收站复用，改了这些就等于改了安全边界，理应让守卫红。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')

const server = read('../src-tauri/src/api_server.rs')
const state = read('../src-tauri/src/state.rs')
const lib = read('../src-tauri/src/lib.rs')
const trash = read('../src-tauri/src/trash.rs')
const bridge = read('../src/utils/tauriBridge.js')
const panel = read('../src/views/settings/SettingsApiAccess.vue')
const settingsView = read('../src/views/SettingsView.vue')
const docs = read('../docs/local-api.md')

describe('本地 API · 安全边界', () => {
  it('只绑定回环地址，不监听外部网卡', () => {
    expect(server).toContain('127.0.0.1:{}')
    expect(server).not.toContain('0.0.0.0')
  })

  it('每个业务请求都校验 API Key，且支持 Bearer 与 X-API-Key', () => {
    expect(server).toContain('Authorization')
    expect(server).toContain('X-API-Key')
    expect(server).toContain('strip_prefix("Bearer ")')
    // 未授权必须 401，不能"降级放行"
    expect(server).toContain('"unauthorized"')
    expect(server).toContain('401')
  })

  it('比较 Key 时先摘要，避免逐字节提前返回', () => {
    const body = server.slice(server.indexOf('fn same_key'))
    expect(body).toContain('Sha256::digest')
    expect(body).toContain('x ^ y')
  })

  it('所有文件路径都经过笔记目录边界校验', () => {
    expect(server).toContain('validate_path_async')
    expect(server).toContain('has_only_plain_segments')
    // 拒绝绝对路径与 .. 段
    expect(server).toContain('is_absolute()')
    expect(server).toContain('Component::Normal')
  })

  it('删除走应用回收站，不允许直接删文件', () => {
    expect(server).toContain('trash::move_to_library_trash')
    expect(trash).toContain('pub(crate) fn move_to_library_trash')
    // 服务端自身不应出现永久删除调用
    expect(server).not.toContain('fs::remove_file')
    expect(server).not.toContain('remove_dir_all')
  })

  it('API 写入不标记 self-write，文件监听才能把变更推给界面', () => {
    // 注释里会提到这个函数名，这里只禁止真的调用它（`.mark_self_write(`）。
    expect(server).not.toMatch(/\.mark_self_write\s*\(/)
  })

  it('请求体有上限，避免一次性读爆内存', () => {
    expect(server).toContain('MAX_BODY_BYTES')
    expect(server).toContain('body-too-large')
  })
})

describe('本地 API · 接口契约', () => {
  it('提供健康检查、列表、创建、读取、覆盖、追加、删除、目录', () => {
    expect(server).toContain('["api", "health"]')
    expect(server).toContain('["api", "notes"]')
    expect(server).toContain('["api", "folders"]')
    expect(server).toContain('"append"')
    expect(server).toContain('fn create_note')
    expect(server).toContain('fn read_note')
    expect(server).toContain('fn update_note')
    expect(server).toContain('fn append_note')
    expect(server).toContain('fn delete_note')
  })

  it('配置持久化在 api.json，并由状态层暴露', () => {
    expect(state).toContain('api_file')
    expect(state).toContain('"api.json"')
    expect(state).toContain('ApiState')
    expect(server).toContain('write_json_atomic')
  })

  it('命令已注册，应用启动时按开关自启', () => {
    expect(lib).toContain('api_server::api_get_config')
    expect(lib).toContain('api_server::api_set_enabled')
    expect(lib).toContain('api_server::api_set_port')
    expect(lib).toContain('api_server::api_regenerate_key')
    expect(lib).toContain('api_server::autostart')
  })

  it('Key 由 CSPRNG 生成，长度足够', () => {
    expect(server).toContain('getrandom::fill')
    expect(server).toContain('"chn_"')
    expect(server).toContain('24')
  })
})

describe('本地 API · 渲染层接线', () => {
  it('桥接层暴露四个配置方法', () => {
    for (const method of ['apiGetConfig', 'apiSetEnabled', 'apiSetPort', 'apiRegenerateKey']) {
      expect(bridge).toContain(`${method}:`)
    }
  })

  it('设置页挂载了 API 面板', () => {
    expect(settingsView).toContain('<SettingsApiAccess />')
    expect(settingsView).toContain("from '@/views/settings/SettingsApiAccess.vue'")
  })

  it('面板可键盘操作、可被无障碍识别', () => {
    expect(panel).toContain('role="switch"')
    expect(panel).toContain('aria-label="启用本地 API"')
    expect(panel).toContain('data-testid="api-access-key"')
    expect(panel).toContain('data-testid="api-access-status"')
  })

  it('示例里不直接渲染真实 Key，避免截图泄露', () => {
    expect(panel).toContain('$CHOYEON_API_KEY')
    expect(panel).toContain('maskedKey')
  })

  it('浏览器预览下明确降级，不假装可用', () => {
    expect(panel).toContain('supported')
    expect(panel).toContain('只在桌面版可用')
  })
})

describe('本地 API · 文档', () => {
  it('文档列出全部接口与鉴权方式', () => {
    for (const route of ['/api/health', '/api/notes', '/api/folders', '/append']) {
      expect(docs).toContain(route)
    }
    expect(docs).toContain('Authorization: Bearer')
    expect(docs).toContain('127.0.0.1')
  })
})
