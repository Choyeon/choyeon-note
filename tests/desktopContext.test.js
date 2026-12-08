// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { useAppStore } from '../src/stores/app'
import AppContextMenu from '../src/components/AppContextMenu.vue'
import { captureEditContext, clampMenuPosition, installContextMenuFallback, performEdit, safeExternalUrl, writeClipboardText } from '../src/utils/desktopContext.js'

const mocks = { store: null, router: null, push: null }
let app
let cleanups = []
const contextEvent = target => {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 700 })
  target.dispatchEvent(event)
  return event
}
function input(value = 'hello world', type = 'text') {
  const field = document.createElement('input')
  field.type = type
  field.value = value
  document.body.append(field)
  field.focus()
  field.setSelectionRange(0, 5)
  return field
}
async function mount() {
  const pinia = createPinia()
  mocks.router = createRouter({ history: createMemoryHistory(), routes: ['/', '/notes', '/settings'].map(path => ({ path, name: path === '/' ? 'welcome' : path.slice(1), component: { render: () => null } })) })
  await mocks.router.push('/notes')
  mocks.store = useAppStore(pinia)
  vi.spyOn(mocks.store, 'openCommandPalette')
  mocks.push = vi.spyOn(mocks.router, 'push')
  const host = document.createElement('div')
  document.body.append(host)
  app = createApp(AppContextMenu)
  app.use(pinia)
  app.use(mocks.router)
  app.mount(host)
  await nextTick()
}
beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => {}), readText: vi.fn(async () => '新文本') } })
})
afterEach(() => {
  app?.unmount()
  app = null
  cleanups.forEach(fn => fn())
  cleanups = []
  document.body.innerHTML = ''
  document.getSelection().removeAllRanges()
  vi.restoreAllMocks()
})

describe('右键事件协作', () => {
  it('捕获阶段阻止原生菜单但仍让子组件接管', () => {
    const open = vi.fn()
    cleanups.push(installContextMenuFallback(document, open))
    const field = input()
    const child = vi.fn(event => { expect(event.defaultPrevented).toBe(true); event.preventDefault(); event.stopPropagation() })
    field.addEventListener('contextmenu', child)
    expect(contextEvent(field).defaultPrevented).toBe(true)
    expect(child).toHaveBeenCalledOnce()
    expect(open).not.toHaveBeenCalled()
    contextEvent(document.body)
    expect(open).toHaveBeenCalledOnce()
  })
  it('只 preventDefault 不接管兜底；原生事件方法不被覆盖', () => {
    const open = vi.fn()
    cleanups.push(installContextMenuFallback(document, open))
    const field = input()
    const original = Event.prototype.preventDefault
    field.addEventListener('contextmenu', event => { expect(event.preventDefault).toBe(original); event.preventDefault() })
    contextEvent(field)
    expect(open).toHaveBeenCalledOnce()
  })
  it('显式局部菜单属性阻止兜底菜单；卸载移除监听', () => {
    const open = vi.fn()
    const remove = installContextMenuFallback(document, open)
    cleanups.push(remove)
    const field = input()
    field.dataset.contextMenuOwned = ''
    field.addEventListener('contextmenu', event => event.preventDefault())
    contextEvent(field)
    expect(open).not.toHaveBeenCalled()
    remove()
    expect(contextEvent(document.body).defaultPrevented).toBe(false)
  })
})

describe('输入剪贴板', () => {
  it.each(['disabled', 'password'])('%s 禁止复制剪切', async flag => {
    const field = input()
    if (flag === 'password') field.type = flag
    else field[flag] = true
    const clipboard = { write: vi.fn(async () => true), read: vi.fn() }
    const context = captureEditContext(field)
    expect(await performEdit(context, 'copy', clipboard)).toBe(false)
    expect(await performEdit(context, 'cut', clipboard)).toBe(false)
    expect(clipboard.write).not.toHaveBeenCalled()
    expect(field.value).toBe('hello world')
  })
  it('readonly 允许复制与全选，禁止剪切和粘贴', async () => {
    const field = input()
    field.readOnly = true
    const context = captureEditContext(field)
    const clipboard = { write: vi.fn(async () => true), read: vi.fn(async () => '替换') }
    expect(await performEdit(context, 'copy', clipboard)).toBe(true)
    expect(clipboard.write).toHaveBeenCalledWith('hello')
    expect(await performEdit(context, 'cut', clipboard)).toBe(false)
    expect(await performEdit(context, 'paste', clipboard)).toBe(false)
    expect(clipboard.read).not.toHaveBeenCalled()
    expect(await performEdit(context, 'selectAll', clipboard)).toBe(true)
    expect(field.selectionEnd).toBe(field.value.length)
    expect(field.value).toBe('hello world')
  })
  it('复制失败不删除原文', async () => {
    const field = input()
    const updated = vi.fn()
    field.addEventListener('input', updated)
    expect(await performEdit(captureEditContext(field), 'cut', { write: async () => false })).toBe(false)
    expect(field.value).toBe('hello world')
    expect(updated).not.toHaveBeenCalled()
  })
  it('剪切成功后才删除并发出真实 input 事件', async () => {
    const field = input()
    const updated = vi.fn()
    field.addEventListener('input', updated)
    const write = vi.fn(async () => { expect(field.value).toBe('hello world'); return true })
    expect(await performEdit(captureEditContext(field), 'cut', { write })).toBe(true)
    expect(write).toHaveBeenCalledWith('hello')
    expect(field.value).toBe(' world')
    expect(updated.mock.calls[0][0]).toBeInstanceOf(InputEvent)
    expect(updated.mock.calls[0][0].inputType).toBe('deleteByCut')
  })
  it('粘贴保留原选区并更新 Vue 使用的 input 事件', async () => {
    const field = input()
    const context = captureEditContext(field)
    field.setSelectionRange(11, 11)
    const updated = vi.fn()
    field.addEventListener('input', updated)
    expect(await performEdit(context, 'paste', { read: async () => '你好' })).toBe(true)
    expect(field.value).toBe('你好 world')
    expect(updated).toHaveBeenCalledOnce()
    expect(field.selectionStart).toBe(2)
  })
  it('粘贴尊重 maxlength 并按被替换选区计算剩余长度', async () => {
    for (const tag of ['input', 'textarea']) {
      const field = tag === 'input' ? input('abcdef') : document.createElement('textarea')
      if (tag === 'textarea') { field.value = 'abcdef'; document.body.append(field); field.focus() }
      field.maxLength = 6
      field.setSelectionRange(2, 4)
      expect(await performEdit(captureEditContext(field), 'paste', { read: async () => '天地玄黄' })).toBe(true)
      expect(field.value).toBe('ab天地ef')
      field.value = 'abcdef'; field.setSelectionRange(6, 6)
      expect(await performEdit(captureEditContext(field), 'paste', { read: async () => '宇宙洪荒' })).toBe(false)
      expect(field.value).toBe('abcdef')
    }
  })
  it('异步剪贴板期间目标内容改变则不剪切或粘贴', async () => {
    for (const action of ['cut', 'paste']) {
      const field = input()
      const context = captureEditContext(field)
      const mutate = async () => { field.value = '用户新输入'; return action === 'cut' ? true : '覆盖' }
      expect(await performEdit(context, action, { write: mutate, read: mutate })).toBe(false)
      expect(field.value).toBe('用户新输入')
    }
  })
  it('contenteditable 只插入纯文本且发出 input', async () => {
    const field = document.createElement('div')
    field.contentEditable = 'true'
    field.setAttribute('contenteditable', 'true')
    field.textContent = '文字'
    document.body.append(field)
    const range = document.createRange()
    range.selectNodeContents(field)
    document.getSelection().addRange(range)
    const updated = vi.fn()
    field.addEventListener('input', updated)
    expect(await performEdit(captureEditContext(field), 'paste', { read: async () => '<b>纯文本</b>' })).toBe(true)
    expect(field.textContent).toBe('<b>纯文本</b>')
    expect(field.querySelector('b')).toBeNull()
    expect(updated).toHaveBeenCalledOnce()
  })
  it('CodeMirror 不会被通用 DOM 编辑接管', () => {
    const wrapper = document.createElement('div')
    wrapper.className = 'cm-editor'
    wrapper.innerHTML = '<div contenteditable="true">正文</div>'
    document.body.append(wrapper)
    expect(captureEditContext(wrapper.firstChild)).toBeNull()
  })
  it('execCommand fallback 恢复输入焦点与选区且不清空剪贴板', async () => {
    const field = input()
    navigator.clipboard.writeText.mockRejectedValue(new Error('无权限'))
    document.execCommand = vi.fn(() => true)
    expect(await writeClipboardText('正文')).toBe(true)
    expect(document.activeElement).toBe(field)
    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe(5)
    expect(document.execCommand).toHaveBeenCalledExactlyOnceWith('copy')
    delete document.execCommand
  })
})

describe('全局菜单 DOM 交互', () => {
  it('挂载单个可键盘导航的菜单并夹紧位置，Escape 恢复焦点', async () => {
    await mount()
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 232, height: 180, left: 0, right: 232, top: 0, bottom: 180 })
    const field = input()
    contextEvent(field)
    await nextTick()
    const menu = document.querySelector('[role="menu"]')
    expect(menu).not.toBeNull()
    await nextTick()
    expect(menu.style.left).toBe(`${window.innerWidth - 240}px`)
    expect(menu.style.top).toBe(`${window.innerHeight - 188}px`)
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(document.activeElement).toBe(field)
    expect(field.getAttribute('aria-activedescendant')).toBe('app-context-item-3')
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    expect(field.getAttribute('aria-activedescendant')).toBe('app-context-item-0')
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(document.activeElement).toBe(field)
  })
  it('全部禁用时聚焦菜单本体，Escape 仍然可关闭', async () => {
    await mount()
    const field = input()
    field.disabled = true
    contextEvent(field)
    await nextTick()
    await nextTick()
    const menu = document.querySelector('[role="menu"]')
    expect(document.activeElement).toBe(menu)
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })
  it('模态输入框仅显示编辑动作，不出现无关导航', async () => {
    await mount()
    const modal = document.createElement('div')
    modal.setAttribute('aria-modal', 'true')
    document.body.append(modal)
    const field = input()
    modal.append(field)
    contextEvent(field)
    await nextTick()
    const menu = document.querySelector('[role="menu"]')
    expect(menu.textContent).toContain('粘贴')
    expect(menu.textContent).not.toContain('全部笔记')
  })
  it('重命名输入的失焦提交不会被右键菜单触发，粘贴仍更新原输入', async () => {
    await mount()
    const wrapper = document.createElement('div')
    document.body.append(wrapper)
    const field = input()
    wrapper.append(field)
    let committed = false
    field.addEventListener('blur', () => { committed = true; field.remove() })
    contextEvent(field)
    await nextTick()
    expect(field.isConnected).toBe(true)
    expect(document.activeElement).toBe(field)
    expect(committed).toBe(false)
    const menu = document.querySelector('[role="menu"]')
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    menu.querySelector('[role="menuitem"][aria-disabled="false"]')?.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
    const paste = Array.from(menu.querySelectorAll('[role="menuitem"]')).find(button => button.textContent.includes('粘贴'))
    paste.click()
    await vi.waitFor(() => expect(field.value).toBe('新文本 world'))
    expect(field.isConnected).toBe(true)
  })
  it('ShiftF10 打开，录制快捷键时不抢菜单键，路由变化关闭', async () => {
    await mount()
    const field = input()
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }))
    await nextTick()
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1)
    await mocks.router.push('/settings')
    await nextTick()
    expect(document.querySelector('[role="menu"]')).toBeNull()
    mocks.store.shortcutRecordingId = 'test'
    const key = new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true })
    field.dispatchEvent(key)
    await nextTick()
    expect(key.defaultPrevented).toBe(false)
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })
  it('重复右键保持唯一菜单，外部点击、滚动、resize 与 blur 关闭', async () => {
    await mount()
    for (const event of [new MouseEvent('pointerdown', { bubbles: true }), new Event('scroll', { bubbles: true }), new Event('resize'), new Event('blur')]) {
      contextEvent(document.body)
      await nextTick()
      contextEvent(document.body)
      await nextTick()
      expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1)
      if (event.type === 'resize' || event.type === 'blur') window.dispatchEvent(event)
      else document.body.dispatchEvent(event)
      await nextTick()
      expect(document.querySelector('[role="menu"]')).toBeNull()
    }
  })
  it('实际点击粘贴更新输入，password 仍可粘贴但不能复制', async () => {
    await mount()
    const field = input()
    field.type = 'password'
    contextEvent(field)
    await nextTick()
    const buttons = Array.from(document.querySelectorAll('[role="menuitem"]'))
    expect(buttons.find(button => button.textContent.includes('复制')).disabled).toBe(true)
    buttons.find(button => button.textContent.includes('粘贴')).click()
    await vi.waitFor(() => expect(field.value).toBe('新文本 world'))
  })
  it('卸载后不再阻止右键', async () => {
    await mount()
    app.unmount()
    app = null
    expect(contextEvent(document.body).defaultPrevented).toBe(false)
  })
  it('笔记条目派发共享右键事件，输入框仍然使用编辑菜单', async () => {
    await mount()
    const note = document.createElement('div')
    note.dataset.noteContextId = 'note-123'
    document.body.append(note)
    const dispatched = vi.fn()
    window.addEventListener('app:note-contextmenu', dispatched)
    cleanups.push(() => window.removeEventListener('app:note-contextmenu', dispatched))
    contextEvent(note)
    await nextTick()
    expect(dispatched.mock.calls[0][0].detail).toEqual({ id: 'note-123', clientX: 900, clientY: 700 })
    expect(document.querySelector('[role="menu"]')).toBeNull()
    const field = input()
    note.append(field)
    contextEvent(field)
    await nextTick()
    expect(dispatched).toHaveBeenCalledOnce()
    expect(document.querySelector('[role="menu"]').textContent).toContain('粘贴')
  })
  it('其他菜单打开关闭全局菜单，全局菜单发出统一互斥事件', async () => {
    await mount()
    const dispatched = vi.fn()
    window.addEventListener('app:contextmenu-open', dispatched)
    cleanups.push(() => window.removeEventListener('app:contextmenu-open', dispatched))
    contextEvent(document.body)
    await nextTick()
    expect(dispatched.mock.calls[0][0].detail.owner).toBe('global')
    window.dispatchEvent(new CustomEvent('app:contextmenu-open', { detail: { owner: 'sidebar' } }))
    await nextTick()
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })
  it('所有导航使用 router，命令面板调用真实 store action', async () => {
    await mount()
    contextEvent(document.body)
    await nextTick()
    Array.from(document.querySelectorAll('[role="menuitem"]')).find(button => button.textContent === '全部笔记').click()
    expect(mocks.push).toHaveBeenCalledWith({ name: 'notes' })
    contextEvent(document.body)
    await nextTick()
    Array.from(document.querySelectorAll('[role="menuitem"]')).find(button => button.textContent === '命令面板').click()
    expect(mocks.store.openCommandPalette).toHaveBeenCalledOnce()
  })
})

it('视口四边保留 8px，超小窗口夹紧至可滚动起点', () => {
  expect(clampMenuPosition(990, 750, 232, 180, 1000, 760)).toEqual({ x: 760, y: 572 })
  expect(clampMenuPosition(-30, -20, 232, 180, 100, 80)).toEqual({ x: 8, y: 8 })
})
it('外部链接只允许 http(s) 与 mailto', () => {
  expect(safeExternalUrl('javascript:alert(1)')).toBeNull()
  expect(safeExternalUrl('file:///secret')).toBeNull()
  expect(safeExternalUrl('https://example.com')).toBe('https://example.com/')
  expect(safeExternalUrl('mailto:hello@example.com')).toBe('mailto:hello@example.com')
})
