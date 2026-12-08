import { afterEach, describe, expect, it, vi } from 'vitest'
import { installDesktopInteractions } from '../src/utils/desktopInteractions'

let cleanup
const key = (value, options = {}) => {
  const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...options })
  window.dispatchEvent(event)
  return event
}
afterEach(() => { cleanup?.(); cleanup = null; vi.restoreAllMocks() })

describe('桌面 WebView 浏览器行为防护', () => {
  it('阻止刷新、网页打印、查看源码和窗口缩放，不吞复制粘贴', () => {
    cleanup = installDesktopInteractions(window, { enabled: () => true })
    for (const value of ['r', 'p', 'u', 'l', '=', '-', '0']) expect(key(value, { ctrlKey: true }).defaultPrevented).toBe(true)
    expect(key('F5').defaultPrevented).toBe(true)
    for (const value of ['c', 'v', 'x', 'a', 'z']) expect(key(value, { ctrlKey: true }).defaultPrevented).toBe(false)
  })
  it('浏览器预览、快捷键录制和输入法组合时不拦截', () => {
    const enabled = vi.fn(() => false)
    const recording = vi.fn(() => false)
    cleanup = installDesktopInteractions(window, { enabled, recording })
    expect(key('F5').defaultPrevented).toBe(false)
    enabled.mockReturnValue(true); recording.mockReturnValue(true)
    expect(key('F5').defaultPrevented).toBe(false)
    recording.mockReturnValue(false)
    expect(key('r', { ctrlKey: true, isComposing: true }).defaultPrevented).toBe(false)
  })
  it('Ctrl滚轮只缩放正文，已经被图谱接管的事件不重复执行', () => {
    const zoom = vi.fn()
    cleanup = installDesktopInteractions(window, { enabled: () => true, zoom })
    const event = new WheelEvent('wheel', { ctrlKey: true, deltaY: -100, cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(zoom).toHaveBeenCalledExactlyOnceWith(10)
    const owned = new WheelEvent('wheel', { ctrlKey: true, deltaY: 100, cancelable: true })
    owned.preventDefault(); window.dispatchEvent(owned)
    expect(zoom).toHaveBeenCalledOnce()
  })
  it('阻止外部拖放导航，但不停止应用自己的事件处理；卸载全部监听', () => {
    cleanup = installDesktopInteractions(window, { enabled: () => true })
    const target = document.createElement('div'); document.body.append(target)
    const handler = vi.fn()
    target.addEventListener('drop', handler)
    const event = new Event('drop', { bubbles: true, cancelable: true })
    target.dispatchEvent(event)
    expect(handler).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(true)
    target.remove(); cleanup(); cleanup = null
    expect(key('F5').defaultPrevented).toBe(false)
  })
})
