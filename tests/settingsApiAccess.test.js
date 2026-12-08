/**
 * 设置页「API 接入」面板的行为测试。
 *
 * 光靠源码断言挡不住这类退化：面板渲染了、但开关点了没调 IPC，或者端口输入
 * 非法时仍然把请求发出去。这里把 window.electronAPI 换成桩，真实挂载组件后
 * 直接断言调用参数与界面反馈。
 *
 * 注意 supported 的判定发生在 setup 里（每个实例重新求值），所以只要在 mount
 * 之前把桩装好就行，不需要动态 import。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import SettingsApiAccess from '@/views/settings/SettingsApiAccess.vue'

const KEY = `chn_${'0123456789abcdef'.repeat(3)}`

const baseConfig = {
  enabled: true,
  port: 47821,
  key: KEY,
  createdAt: '2026-12-09T02:00:00Z',
  running: true,
  url: 'http://127.0.0.1:47821'
}

function ok (config) {
  return { ok: true, config }
}

function mountPanel () {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp(SettingsApiAccess)
  app.mount(host)
  return { app, host }
}

async function flush () {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

describe('设置页 API 面板', () => {
  let electronAPI

  beforeEach(() => {
    electronAPI = {
      apiGetConfig: vi.fn(async () => ok({ ...baseConfig })),
      apiSetEnabled: vi.fn(async (enabled) => ok({ ...baseConfig, enabled, running: enabled })),
      apiSetPort: vi.fn(async (port) => ok({ ...baseConfig, port })),
      apiRegenerateKey: vi.fn(async () => ok({ ...baseConfig, key: `chn_${'f'.repeat(48)}` }))
    }
    window.electronAPI = electronAPI
  })

  afterEach(() => {
    delete window.electronAPI
    document.body.innerHTML = ''
  })

  it('挂载后读取配置，运行中显示状态与掩码 Key', async () => {
    const { app, host } = mountPanel()
    await flush()

    expect(electronAPI.apiGetConfig).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('运行中')
    // 掩码：首 8 位 + 尾部 4 位，中间不能出现完整 Key
    expect(host.textContent).toContain(`chn_0123${'•'.repeat(12)}cdef`)
    expect(host.querySelector('[data-testid="api-access-key"]').textContent).not.toBe(KEY)
    app.unmount()
  })

  it('关闭开关时把 enabled=false 传给主进程，并按回执更新状态', async () => {
    const { app, host } = mountPanel()
    await flush()

    host.querySelector('button[role="switch"]').dispatchEvent(new Event('click'))
    await flush()

    expect(electronAPI.apiSetEnabled).toHaveBeenCalledWith(false)
    expect(host.textContent).toContain('已关闭')
    app.unmount()
  })

  it('端口越界时只提示错误，不发请求', async () => {
    const { app, host } = mountPanel()
    await flush()

    const input = host.querySelector('input[aria-label="API 端口"]')
    input.value = '80'
    input.dispatchEvent(new Event('input'))

    const apply = Array.from(host.querySelectorAll('button')).find((button) => button.textContent.trim() === '应用')
    apply.dispatchEvent(new Event('click'))
    await flush()

    expect(electronAPI.apiSetPort).not.toHaveBeenCalled()
    expect(host.querySelector('[data-testid="api-access-error"]').textContent).toContain('1024-65535')
    app.unmount()
  })

  it('主进程报错时把 message 显示出来，不假装成功', async () => {
    electronAPI.apiSetEnabled = vi.fn(async () => ({
      ok: false,
      error: 'start-failed',
      message: 'bind-failed: 端口已被占用',
      config: { ...baseConfig, enabled: true, running: false }
    }))

    const { app, host } = mountPanel()
    await flush()

    host.querySelector('button[role="switch"]').dispatchEvent(new Event('click'))
    await flush()

    expect(host.querySelector('[data-testid="api-access-error"]').textContent).toContain('端口已被占用')
    expect(host.textContent).toContain('未启动')
    app.unmount()
  })

  it('示例命令带占位变量，不把真实 Key 写进代码块', async () => {
    const { app, host } = mountPanel()
    await flush()

    const pre = host.querySelector('pre').textContent
    expect(pre).toContain('$CHOYEON_API_KEY')
    expect(pre).not.toContain(KEY)
    app.unmount()
  })
})
