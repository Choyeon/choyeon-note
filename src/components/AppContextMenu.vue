<template>
  <Teleport to="body">
    <div v-if="visible" ref="menu" class="app-context-menu context-menu" data-app-context-surface role="menu" tabindex="-1" aria-label="应用菜单"
      id="app-context-menu"
    :aria-activedescendant="editContext ? `app-context-item-${activeIndex}` : undefined"
    :data-editor-context="editContext ? 'true' : undefined"
    :style="{ left: `${position.x}px`, top: `${position.y}px` }" @mousedown.prevent @contextmenu.prevent.stop @keydown="onMenuKey" @keydown.capture="onVirtualMenuKey">
      <button v-for="(item, index) in items" :key="item.id" type="button" role="menuitem"
        :id="`app-context-item-${index}`" :data-active="index === activeIndex && !item.disabled"
        :disabled="item.disabled" :aria-disabled="item.disabled ? 'true' : 'false'" :tabindex="index === activeIndex ? 0 : -1"
        @mouseenter="activeIndex = index; focusActive()" @click="execute(item)">
        <span>{{ item.label }}</span><kbd v-if="item.hint">{{ item.hint }}</kbd>
      </button>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { invoke } from '@tauri-apps/api/core'
import { useAppStore } from '../stores/app'
import { captureEditContext, clampMenuPosition, installContextMenuFallback, performEdit, restoreEditContext, safeExternalUrl, writeClipboardText } from '../utils/desktopContext'

const appStore = useAppStore()
const router = useRouter()
const route = useRoute()
const menu = ref(null)
const visible = ref(false)
const items = shallowRef([])
const activeIndex = ref(0)
const activeField = ref(null)
const position = ref({ x: 8, y: 8 })
let restoreFocus = null
let editContext = null
let removeEditKeyboard = null
let removeContext = null
let opening = 0

function close(restore = false) {
  opening++
  const wasVisible = visible.value
  const context = editContext
  const focusTarget = restoreFocus
  activeField.value = null
  if (context?.field?.isConnected) {
    if (context.previousActiveDescendant === null) context.field.removeAttribute('aria-activedescendant')
    else context.field.setAttribute('aria-activedescendant', context.previousActiveDescendant)
    if (context.previousControls === null) context.field.removeAttribute('aria-controls')
    else context.field.setAttribute('aria-controls', context.previousControls)
  }
  visible.value = false
  removeEditKeyboard?.()
  removeEditKeyboard = null
  editContext = null
  activeField.value = null
  restoreFocus = null
  if (restore && wasVisible) {
    if (context) restoreEditContext(context)
    else if (focusTarget?.isConnected) focusTarget.focus({ preventScroll: true })
  }
}

async function openExternal(url) {
  if (!safeExternalUrl(url)) return false
  if (window.__TAURI_INTERNALS__) {
    await invoke('plugin:shell|open', { path: url })
  } else if (window.electronAPI?.openExternal) await window.electronAPI.openExternal(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
  return true
}

async function open(event) {
  const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement
  if (!target || target.closest('.cm-editor') || appStore.shortcutRecordingId) return
  const ownedMenu = target.closest('.context-menu, .spell-menu, [role="menu"]')
  if (ownedMenu && ownedMenu !== menu.value) return
  const modal = document.querySelector('[aria-modal="true"], dialog[open], .modal-overlay, .dialog-overlay')
  if (modal && !modal.contains(target)) return
  const context = captureEditContext(target)
  const note = target.closest('[data-note-context-id]')
  if (!context && !modal && note) {
    window.dispatchEvent(new CustomEvent('app:note-contextmenu', { detail: { id: note.dataset.noteContextId, clientX: event.clientX, clientY: event.clientY } }))
    return
  }
  const epoch = ++opening
  restoreFocus = document.activeElement
  editContext = context
  activeField.value = context?.field || null
  removeEditKeyboard?.()
  removeEditKeyboard = null
  const nextItems = []
  if (editContext) {
    const context = editContext
    const editable = !context.field.disabled && !context.field.readOnly
    const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
    nextItems.push(
      { id: 'cut', label: '剪切', hint: `${modifier}X`, disabled: context.blocked || !editable || !context.text, action: () => performEdit(context, 'cut') },
      { id: 'copy', label: '复制', hint: `${modifier}C`, disabled: context.blocked || !context.text, action: () => performEdit(context, 'copy') },
      { id: 'paste', label: '粘贴', hint: `${modifier}V`, disabled: !editable, action: () => performEdit(context, 'paste') },
      { id: 'selectAll', label: '全选', hint: `${modifier}A`, disabled: context.field.disabled, action: () => performEdit(context, 'selectAll') }
    )
  } else {
    const selection = document.getSelection()
    const text = selection?.toString() || ''
    if (text && (!modal || modal.contains(selection.anchorNode))) nextItems.push({ id: 'copySelection', label: '复制选中文本', action: () => writeClipboardText(text) })
    const link = target.closest('a[href]')
    const url = link && safeExternalUrl(link.getAttribute('href'))
    if (url) nextItems.push(
      { id: 'openLink', label: '在系统浏览器打开链接', action: () => openExternal(url) },
      { id: 'copyLink', label: '复制链接地址', action: () => writeClipboardText(url) }
    )
    if (!modal) nextItems.push(
      { id: 'commands', label: '命令面板', action: () => { appStore.openCommandPalette(); return true } },
      { id: 'notes', label: '全部笔记', action: () => router.push({ name: 'notes' }) },
      { id: 'settings', label: '设置', action: () => router.push({ name: 'settings' }) }
    )
  }
  if (!nextItems.length) return
  if (editContext?.field && !editContext.field.disabled && editContext.field.type !== 'password') {
    editContext.previousActiveDescendant = editContext.field.getAttribute('aria-activedescendant')
    editContext.previousControls = editContext.field.getAttribute('aria-controls')
    editContext.field.setAttribute('aria-controls', 'app-context-menu')
    editContext.field.setAttribute('aria-activedescendant', `app-context-item-${activeIndex.value}`)
    editContext.field.focus({ preventScroll: true })
  }
  window.dispatchEvent(new CustomEvent('app:contextmenu-open', { detail: { owner: 'global' } }))
  items.value = nextItems
  activeIndex.value = Math.max(0, nextItems.findIndex(item => !item.disabled))
  position.value = { x: event.clientX, y: event.clientY }
  visible.value = true
  await nextTick()
  if (!visible.value || opening !== epoch) return
  // 兜住 Teleport 挂载时机：元素还没进 DOM 时再等一帧，避免退回未夹紧的坐标
  if (!menu.value) {
    await nextTick()
    if (!visible.value || opening !== epoch || !menu.value) return
  }
  const rect = menu.value.getBoundingClientRect()
  position.value = clampMenuPosition(event.clientX, event.clientY, rect.width, rect.height, window.innerWidth, window.innerHeight)
  focusActive()
  if (editContext && !editContext.field.disabled) {
    const field = editContext.field
    const onEditKey = (keyEvent) => {
      if (!visible.value || field !== keyEvent.target || keyEvent.isComposing || keyEvent.keyCode === 229) return
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(keyEvent.key)) onVirtualMenuKey(keyEvent)
      else if (['Enter', ' '].includes(keyEvent.key) && items.value[activeIndex.value]) {
        keyEvent.preventDefault(); keyEvent.stopPropagation(); execute(items.value[activeIndex.value])
      } else if (keyEvent.key === 'Escape' || keyEvent.key === 'Tab') {
        keyEvent.preventDefault(); keyEvent.stopPropagation(); close(true)
      }
    }
    editContext.field.addEventListener('keydown', onEditKey, true)
    removeEditKeyboard = () => editContext?.field?.removeEventListener('keydown', onEditKey, true)
  }
}

function focusActive() {
  const button = menu.value?.querySelectorAll('[role="menuitem"]')[activeIndex.value]
  // 内联重命名在 blur 时提交；菜单项通过 aria-activedescendant 虚拟焦点导航。
  if (editContext?.field && !editContext.field.disabled) {
    editContext.field.setAttribute('aria-activedescendant', `app-context-item-${activeIndex.value}`)
    button?.scrollIntoView?.({ block: 'nearest' })
    return
  }
  if (button && !button.disabled) {
    button.focus({ preventScroll: true })
    button.scrollIntoView?.({ block: 'nearest' })
  } else menu.value?.focus({ preventScroll: true })
}

async function execute(item) {
  if (item.disabled) return
  close(!!editContext || !item.action)
  try {
    const result = await item.action()
    if (result === false) appStore.pushToast({ message: '操作未完成，请检查剪贴板权限或重试', type: 'error' })
  } catch {
    appStore.pushToast({ message: '操作失败，请使用键盘快捷键或检查系统权限', type: 'error' })
  }
}

function onVirtualMenuKey(event) {
  if (!editContext || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  event.stopPropagation()
  const enabled = items.value.map((item, index) => item.disabled ? -1 : index).filter(index => index >= 0)
  if (!enabled.length) return
  const current = enabled.indexOf(activeIndex.value)
  activeIndex.value = event.key === 'Home' ? enabled[0] : event.key === 'End' ? enabled[enabled.length - 1]
    : event.key === 'ArrowDown' ? enabled[(current + 1 + enabled.length) % enabled.length]
      : enabled[(current - 1 + enabled.length) % enabled.length]
  editContext?.field?.setAttribute('aria-activedescendant', `app-context-item-${activeIndex.value}`)
  menu.value?.querySelectorAll('[role="menuitem"]')[activeIndex.value]?.scrollIntoView?.({ block: 'nearest' })
}

function onMenuKey(event) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.target === menu.value && editContext && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault(); event.stopPropagation()
    activeIndex.value = event.key === 'Home' ? 0 : event.key === 'End' ? items.value.length - 1
      : event.key === 'ArrowDown' ? (activeIndex.value + 1) % items.value.length
        : (activeIndex.value - 1 + items.value.length) % items.value.length
    focusActive()
    return
  }
  if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
    const enabled = items.value.map((item, i) => item.disabled ? -1 : i).filter(i => i >= 0)
    if (!enabled.length) return
    const current = enabled.indexOf(activeIndex.value)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length
    activeIndex.value = enabled[next]
    focusActive()
  } else if (event.key === 'Escape' || event.key === 'Tab') {
    event.preventDefault()
    event.stopPropagation()
    close(true)
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    event.stopPropagation()
    const item = items.value[activeIndex.value]
    if (item) execute(item)
  }
}

function onKeyboardContext(event) {
  if (event.defaultPrevented || menu.value?.matches('[data-editor-context="true"]') || event.isComposing || event.keyCode === 229 || appStore.shortcutRecordingId || !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return
  if (event.target.closest?.('.cm-editor')) return
  event.preventDefault()
  const target = document.activeElement || event.target
  const rect = target.getBoundingClientRect()
  target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.left + 12, clientY: rect.bottom }))
}
function outside(event) {
  if (activeField.value && event.target === activeField.value) return
  if (!menu.value?.contains(event.target)) close(false)
}
function onScroll(event) { if (!menu.value?.contains(event.target) && event.target !== activeField.value) close(false) }
function dismiss() { close(false) }
function onOtherMenu(event) { if (event.detail?.owner !== 'global') close(false) }

watch(() => route.fullPath, dismiss)
onMounted(() => {
  removeContext = installContextMenuFallback(document, open, () => close(false))
  window.addEventListener('app:contextmenu-open', onOtherMenu)
  window.addEventListener('keydown', onKeyboardContext)
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('scroll', onScroll, true)
  window.addEventListener('resize', dismiss)
  window.addEventListener('blur', dismiss)
})
onUnmounted(() => {
  removeContext?.()
  window.removeEventListener('app:contextmenu-open', onOtherMenu)
  window.removeEventListener('keydown', onKeyboardContext)
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('scroll', onScroll, true)
  window.removeEventListener('resize', dismiss)
  window.removeEventListener('blur', dismiss)
  close(false)
})
</script>

<style scoped>
.app-context-menu {
  position: fixed;
  z-index: 100000;
  width: 232px;
  max-width: calc(100vw - 16px);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  padding: 5px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--menu-bg, var(--color-bg-secondary, #fff));
  color: var(--color-text-primary);
  box-shadow: 0 8px 28px rgba(0, 0, 0, .18);
  font-size: 12px;
}
.app-context-menu button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  min-height: 32px;
  padding: 6px 9px;
  border: 0;
  border-radius: 5px;
  color: inherit;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.app-context-menu button:hover:not(:disabled), .app-context-menu button:focus-visible, .app-context-menu button[data-active='true']:not(:disabled) {
  background: var(--color-surface-hover);
  outline: 1px solid var(--color-border);
  outline-offset: -1px;
}
.app-context-menu button:disabled { opacity: .4; cursor: default; }
.app-context-menu kbd { color: var(--color-text-tertiary); font-family: inherit; font-size: 10px; }
</style>
