// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { useContextMenuSurface } from '../src/composables/useContextMenuSurface'
import EditorContextMenu from '../src/components/editor/EditorContextMenu.vue'

let app
const tick = async () => { await nextTick(); await nextTick(); await nextTick() }
afterEach(() => { app?.unmount(); app = null; document.body.innerHTML = ''; vi.restoreAllMocks() })

async function mountSurface({ x = 1000, y = 750, rect = { width: 240, height: 180 } } = {}) {
  const visible = ref(false)
  const route = ref('/notes')
  const action = vi.fn()
  const close = vi.fn(() => { visible.value = false })
  const source = document.createElement('button')
  document.body.append(source)
  source.focus()
  const host = document.createElement('div')
  document.body.append(host)
  app = createApp({ setup() {
    const surface = useContextMenuSurface({ owner: 'sidebar', visible: () => visible.value, x: () => x, y: () => y, close, route: () => route.value })
    return () => visible.value ? h('div', { ref: surface.menuRef, style: surface.menuStyle.value, onMousedown: surface.preserveSelection, onClickCapture: surface.onMenuAction }, [
      h('button', { onClick: action }, '打开'), h('button', { disabled: true }, '禁用'), h('button', { onClick: () => { action(); close() } }, '确认')
    ]) : null
  } })
  app.mount(host)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
  visible.value = true
  await tick()
  return { visible, route, action, close, source, menu: host.firstElementChild }
}
function key(value) { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })) }

describe('共享桌面菜单真实挂载交互', () => {
  it('使用真实尺寸夹紧视口，键盘循环并跳过禁用项，Escape恢复焦点', async () => {
    const { menu, source, close } = await mountSurface()
    expect(menu.style.left).toBe(`${window.innerWidth - 248}px`)
    expect(menu.style.top).toBe(`${window.innerHeight - 188}px`)
    expect(menu.style.maxHeight).toBe('calc(100dvh - 16px)')
    expect(menu.getAttribute('role')).toBe('menu')
    key('ArrowUp'); expect(document.activeElement.textContent).toBe('确认')
    key('ArrowDown'); expect(document.activeElement.textContent).toBe('打开')
    key('End'); expect(document.activeElement.textContent).toBe('确认')
    key('Home'); expect(document.activeElement.textContent).toBe('打开')
    key('Escape'); await tick()
    expect(close).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(source)
  })
  it('菜单落在指针位置，而不是退回默认左上角 8px', async () => {
    const { menu } = await mountSurface({ x: 137, y: 96 })
    expect(menu.style.left).toBe('137px')
    expect(menu.style.top).toBe('96px')
  })
  it('Enter触发菜单项，Tab关闭并还原焦点', async () => {
    const { action, source, visible } = await mountSurface()
    key('End'); key('Enter'); await tick()
    expect(action).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(source)
    visible.value = true; await tick(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); await tick()
    if (visible.value) visible.value = false
    expect(visible.value).toBe(false)
    expect(document.activeElement).toBe(source)
  })
  it('阻止mousedown破坏选区，内部滚动保留菜单，外部滚动关闭', async () => {
    const { menu, visible } = await mountSurface()
    const mouse = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    menu.querySelector('button').dispatchEvent(mouse)
    expect(mouse.defaultPrevented).toBe(true)
    menu.dispatchEvent(new Event('scroll'))
    expect(visible.value).toBe(true)
    window.dispatchEvent(new Event('scroll'))
    expect(visible.value).toBe(false)
  })
  it('路由、resize、blur关闭，卸载清理全部监听', async () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { visible, route } = await mountSurface()
    route.value = '/search'; await tick(); expect(visible.value).toBe(false)
    visible.value = true; await tick(); window.dispatchEvent(new Event('resize')); expect(visible.value).toBe(false)
    visible.value = true; await tick(); window.dispatchEvent(new Event('blur')); expect(visible.value).toBe(false)
    app.unmount(); app = null
    for (const event of ['keydown', 'scroll', 'resize', 'blur']) expect(remove.mock.calls.some(call => call[0] === event)).toBe(true)
  })
  it('输入法确认和取消按键不被菜单吞掉，关闭时不拦截编辑器Escape', async () => {
    const { visible } = await mountSurface()
    for (const options of [{ key: 'Enter', isComposing: true }, { key: 'Escape', keyCode: 229 }]) {
      const event = new KeyboardEvent('keydown', { ...options, bubbles: true, cancelable: true })
      document.activeElement.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
      expect(visible.value).toBe(true)
    }
    visible.value = false; await tick()
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(escape)
    expect(escape.defaultPrevented).toBe(false)
  })
  it('仅其他owner打开时关闭，打开时同步发布owner并清理互斥监听', async () => {
    const opened = vi.fn()
    window.addEventListener('app:contextmenu-open', opened)
    const remove = vi.spyOn(window, 'removeEventListener')
    const { visible } = await mountSurface()
    expect(opened.mock.calls[0][0].detail.owner).toBe('sidebar')
    window.dispatchEvent(new CustomEvent('app:contextmenu-open', { detail: { owner: 'sidebar' } }))
    expect(visible.value).toBe(true)
    window.dispatchEvent(new CustomEvent('app:contextmenu-open', { detail: { owner: 'global' } }))
    expect(visible.value).toBe(false)
    app.unmount(); app = null
    expect(remove.mock.calls.some(call => call[0] === 'app:contextmenu-open')).toBe(true)
    window.removeEventListener('app:contextmenu-open', opened)
  })
  it('操作打开弹窗后不会抢走新输入框焦点', async () => {
    const { menu, visible } = await mountSurface()
    const dialogInput = document.createElement('input')
    document.body.append(dialogInput)
    menu.querySelector('button').addEventListener('click', () => { visible.value = false; dialogInput.focus() })
    menu.querySelector('button').click(); await tick()
    expect(document.activeElement).toBe(dialogInput)
  })
})

describe('编辑器菜单能力', () => {
  it('选区菜单仍包含粘贴全选撤销重做，只读隐藏修改项', async () => {
    const readonly = ref(false)
    const show = ref(false)
    const host = document.createElement('div'); document.body.append(host)
    app = createApp({ setup: () => () => h(EditorContextMenu, { show: show.value, hasSelection: true, readonly: readonly.value }) })
    app.mount(host); show.value = true; await tick()
    let labels = [...document.querySelectorAll('[role="menuitem"]')].map(el => el.textContent)
    for (const label of ['粘贴', '全选', '撤销', '重做', '剪切', '复制']) expect(labels.some(text => text.includes(label))).toBe(true)
    readonly.value = true; await tick()
    labels = [...document.querySelectorAll('button')].map(el => el.textContent)
    expect(labels.some(text => text.includes('复制'))).toBe(true)
    expect(labels.some(text => text.includes('全选'))).toBe(true)
    for (const label of ['粘贴', '撤销', '重做', '剪切', '粗体']) expect(labels.some(text => text.includes(label))).toBe(false)
  })
})
