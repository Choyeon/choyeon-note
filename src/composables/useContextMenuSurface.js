import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export function useContextMenuSurface({ visible, x, y, close, route, owner }) {
  const menuRef = ref(null)
  const position = ref({ left: 8, top: 8 })
  let previousFocus = null
  let wasTextInput = false
  let previousAria = null
  let actionTaken = false
  let generation = 0
  const style = computed(() => ({
    left: `${position.value.left}px`, top: `${position.value.top}px`,
    maxWidth: 'calc(100vw - 16px)', maxHeight: 'calc(100dvh - 16px)',
    minWidth: 'min(240px, calc(100vw - 16px))', overflowY: 'auto', overflowX: 'hidden'
  }))
  function items() {
    return Array.from(menuRef.value?.querySelectorAll('[role="menuitem"]:not(:disabled):not([aria-disabled="true"])') || [])
  }
  async function place() {
    const ticket = ++generation
    await nextTick()
    // flush:'post' 下正常情况下此处元素已在 DOM；再等一帧兜住 Teleport/Transition 的插入时机差异
    if (!visible() || ticket !== generation) return
    if (!menuRef.value) {
      await nextTick()
      if (!visible() || ticket !== generation || !menuRef.value) return
    }
    const rect = menuRef.value.getBoundingClientRect()
    position.value = {
      left: Math.max(8, Math.min(x(), window.innerWidth - rect.width - 8)),
      top: Math.max(8, Math.min(y(), window.innerHeight - rect.height - 8))
    }
    const root = menuRef.value
    root.setAttribute('role', 'menu')
    root.setAttribute('tabindex', '-1')
    root.querySelectorAll('button').forEach(button => {
      button.setAttribute('role', 'menuitem')
      button.setAttribute('tabindex', '-1')
    })
    root.focus({ preventScroll: true })
  }
  watch(() => [visible(), x(), y()], ([open], previous) => {
    if (open) {
      if (!previous?.[0]) {
        if (owner) window.dispatchEvent(new CustomEvent('app:contextmenu-open', { detail: { owner } }))
        previousFocus = document.activeElement
        wasTextInput = !!previousFocus?.matches?.('input, textarea, [contenteditable="true"]')
        previousAria = wasTextInput ? {
          controls: previousFocus.getAttribute('aria-controls'),
          activeDescendant: previousFocus.getAttribute('aria-activedescendant')
        } : null
        if (wasTextInput) {
          menuRef.value?.setAttribute('data-editor-context', 'true')
          previousFocus.setAttribute('aria-controls', menuRef.value?.id || 'context-menu')
          menuRef.value?.setAttribute('aria-activedescendant', menuRef.value?.querySelector('[role="menuitem"]')?.id || '')
        }
      }
      actionTaken = false
      // 先用指针坐标落位再夹紧：避免首帧画在默认的 8px 角落又跳到鼠标处
      position.value = { left: x(), top: y() }
      place()
    } else {
      ++generation
      const source = previousFocus
      const root = menuRef.value
      if (wasTextInput && source?.isConnected) {
        for (const [attribute, value] of Object.entries(previousAria || {})) {
          const name = attribute === 'controls' ? 'aria-controls' : 'aria-activedescendant'
          if (value === null) source.removeAttribute(name)
          else source.setAttribute(name, value)
        }
        root?.removeAttribute('data-editor-context')
        previousAria = null
      }
      const restore = () => {
        if (visible()) return
        const focus = document.activeElement
        if ((focus === document.body || root?.contains(focus)) && source?.isConnected) source.focus({ preventScroll: true })
      }
      if (wasTextInput) restore()
      else if (actionTaken) nextTick(() => nextTick(restore))
      else restore()
    }
  }, { flush: 'post', immediate: true })
  function onKeydown(event) {
    if (!visible() || event.isComposing || event.keyCode === 229) return
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape', 'Tab'].includes(event.key)) return
    const buttons = items()
    if (!buttons.length) return
    if (wasTextInput && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      event.stopImmediatePropagation()
      const enabled = buttons.filter(button => !button.disabled)
      const activeId = menuRef.value?.getAttribute('aria-activedescendant')
      const current = enabled.findIndex(button => button.id === activeId)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1
        : event.key === 'ArrowDown' ? (current + 1 + enabled.length) % enabled.length
          : (current - 1 + enabled.length) % enabled.length
      const selected = enabled[next]
      menuRef.value?.setAttribute('aria-activedescendant', selected?.id || '')
      selected?.scrollIntoView?.({ block: 'nearest' })
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.key === 'Escape' || event.key === 'Tab') { close(); return }
    const index = buttons.indexOf(document.activeElement)
    if (event.key === 'Enter' || event.key === ' ') {
      if (index >= 0) buttons[index].click()
      return
    }
    const enabled = buttons.map((button, i) => button.disabled ? -1 : i).filter(i => i >= 0)
    if (!enabled.length) return
    const current = enabled.indexOf(index)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1
      : event.key === 'ArrowDown' ? (current + 1 + enabled.length) % enabled.length
        : (current < 0 ? enabled.length - 1 : (current - 1 + enabled.length) % enabled.length)
    buttons[enabled[next]].focus({ preventScroll: true })
    buttons[enabled[next]].scrollIntoView?.({ block: 'nearest' })
  }
  function onScroll(event) {
    if (visible() && !(event.target instanceof Node && menuRef.value?.contains(event.target))) close()
  }
  function onDismiss() { if (visible()) close() }
  function onOtherMenu(event) {
    if (owner && event.detail?.owner !== owner) onDismiss()
  }
  function onAction(event) {
    if (event.target.closest?.('button:not(:disabled)')) actionTaken = true
  }
  function preserveSelection(event) { event.preventDefault() }
  onMounted(() => {
    window.addEventListener('keydown', onKeydown, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onDismiss)
    window.addEventListener('blur', onDismiss)
    window.addEventListener('app:contextmenu-open', onOtherMenu)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown, true)
    window.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('resize', onDismiss)
    window.removeEventListener('blur', onDismiss)
    window.removeEventListener('app:contextmenu-open', onOtherMenu)
  })
  if (route) watch(route, onDismiss)
  return { menuRef, menuStyle: style, onMenuAction: onAction, preserveSelection }
}
