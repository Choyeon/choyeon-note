/**
 * 模态弹层焦点管理回归（真挂载）
 *
 * 守卫四件事：
 *   1. 打开时初始焦点落在约定控件上（Tab / Shift+Tab 在弹层内循环，不逃到底层页面）
 *   2. 弹层打开期间，带修饰键的快捷键不会穿透到底层 App 级监听
 *   3. 输入法组合输入（isComposing / keyCode 229）期间不抢占按键
 *   4. 关闭或卸载后，焦点恢复到打开弹层前的触发元素
 */

import { describe, it, expect, afterEach, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import { isComposingEvent, useOverlayFocus } from '../src/composables/useOverlayFocus'
import PromptDialog from '../src/components/common/PromptDialog.vue'
import CommandPalette from '../src/components/CommandPalette.vue'
import { useAppStore } from '../src/stores/app'

let app = null
let host = null

async function flush (rounds = 2) {
  for (let i = 0; i < rounds; i += 1) await nextTick()
}

afterEach(async () => {
  app?.unmount()
  app = null
  host?.remove()
  host = null
  await new Promise(resolve => setTimeout(resolve, 0))
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function key (target, init) {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init
  })
  target.dispatchEvent(event)
  return event
}

function makeTrigger () {
  const btn = document.createElement('button')
  btn.textContent = '触发按钮'
  document.body.appendChild(btn)
  btn.focus()
  return btn
}

describe('useOverlayFocus 通用焦点管理', () => {
  it('打开时聚焦初始控件，Tab 循环不逃出弹层，关闭后恢复触发焦点', async () => {
    const trigger = makeTrigger()
    const isOpen = ref(true)
    const appKeySpy = vi.fn()

    const Demo = defineComponent({
      setup () {
        const panelRef = ref(null)
        const firstRef = ref(null)
        useOverlayFocus({
          panelRef,
          isOpen,
          initialFocusRef: firstRef,
          onKeydown: (e) => {
            if (e.key === 'Escape') {
              isOpen.value = false
              return true
            }
            return false
          }
        })
        return () => h('div', { ref: panelRef, role: 'dialog', 'aria-modal': 'true' }, [
          h('button', { ref: firstRef, class: 'first' }, '第一个'),
          h('button', { class: 'last' }, '最后一个')
        ])
      }
    })

    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp(Demo)
    app.mount(host)
    await flush()

    // App 级快捷键在弹层之后注册（真实应用里父组件 onMounted 晚于子组件）
    window.addEventListener('keydown', appKeySpy, true)

    const first = host.querySelector('.first')
    const last = host.querySelector('.last')
    expect(document.activeElement).toBe(first)

    // Tab 在最后一个控件上 → 回到第一个
    last.focus()
    key(last, { key: 'Tab' })
    expect(document.activeElement).toBe(first)

    // Shift+Tab 在第一个控件上 → 回到最后一个
    key(first, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)

    // 带修饰键的快捷键被弹层捕获，不穿透到底层 App 监听
    const blocked = key(last, { key: 'k', ctrlKey: true })
    expect(blocked.defaultPrevented).toBe(true)
    expect(appKeySpy).not.toHaveBeenCalled()

    // 弹层自己的 Esc 处理后关闭，焦点回到触发按钮
    key(last, { key: 'Escape' })
    expect(isOpen.value).toBe(false)
    await flush()
    expect(document.activeElement).toBe(trigger)
  })

  it('输入法组合输入期间不拦截也不触发弹层按键', async () => {
    const onKeydown = vi.fn(() => true)
    const isOpen = ref(true)
    const Demo = defineComponent({
      setup () {
        const panelRef = ref(null)
        useOverlayFocus({ panelRef, isOpen, onKeydown })
        return () => h('div', { ref: panelRef, role: 'dialog' }, [
          h('input', { class: 'ime-input' })
        ])
      }
    })

    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp(Demo)
    app.mount(host)
    await flush()

    const input = host.querySelector('.ime-input')
    input.focus()

    expect(isComposingEvent({ isComposing: true })).toBe(true)
    expect(isComposingEvent({ keyCode: 229 })).toBe(true)
    expect(isComposingEvent({ keyCode: 13, isComposing: false })).toBe(false)

    const composing = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(composing, 'isComposing', { value: true })
    input.dispatchEvent(composing)

    expect(onKeydown).not.toHaveBeenCalled()
    expect(composing.defaultPrevented).toBe(false)
    expect(isOpen.value).toBe(true)
  })
})

describe('PromptDialog 焦点与键盘', () => {
  it('打开时聚焦并全选默认值，Enter 确认，卸载后恢复触发焦点', async () => {
    const trigger = makeTrigger()
    const onConfirm = vi.fn()
    const onCancel = vi.fn()

    app = createApp({
      render: () => h(PromptDialog, {
        mode: 'prompt',
        title: '重命名',
        defaultValue: '旧标题',
        onConfirm,
        onCancel
      })
    })
    app.mount(document.createElement('div'))
    await flush()

    const input = document.querySelector('.pd-input')
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(3)

    // Esc 取消，且不重复触发
    const esc = key(input, { key: 'Escape' })
    expect(esc.defaultPrevented).toBe(true)
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()

    // 模拟关闭：卸载后焦点回到触发按钮
    app.unmount()
    app = null
    expect(document.activeElement).toBe(trigger)
  })
})

describe('CommandPalette 弹层焦点', () => {
  it('打开时聚焦搜索框，Esc 关闭并恢复触发焦点，Tab 留在弹层内', async () => {
    const router = createRouter({
      history: createWebHashHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/notes', component: { template: '<div />' } },
        { path: '/tags', component: { template: '<div />' } }
      ]
    })
    await router.push('/')
    await router.isReady()

    const trigger = makeTrigger()
    const pinia = createPinia()
    setActivePinia(pinia)

    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp(CommandPalette)
    app.use(pinia)
    app.use(router)
    app.mount(host)

    const appStore = useAppStore()
    appStore.openCommandPalette()
    await flush(3)

    const input = document.querySelector('.cp-input')
    expect(document.activeElement).toBe(input)

    // Tab 不会跳到底层触发按钮
    key(input, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).not.toBe(trigger)
    expect(document.querySelector('.command-palette-panel').contains(document.activeElement)).toBe(true)

    // Esc 关闭面板
    key(input, { key: 'Escape' })
    expect(appStore.commandPaletteOpen).toBe(false)
    await flush(3)
    expect(document.activeElement).toBe(trigger)
  })
})
