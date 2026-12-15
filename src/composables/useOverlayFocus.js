/**
 * Shared focus management for modal overlays.
 * Keeps keyboard focus inside the active panel and restores the trigger focus.
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export function isComposingEvent (event) {
  return event?.isComposing === true || event?.keyCode === 229
}

function readFocusable (panel) {
  if (!panel) return []
  return Array.from(panel.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
  )).filter((el) => {
    const style = window.getComputedStyle?.(el)
    return style?.display !== 'none' && style?.visibility !== 'hidden'
  })
}

function isModalNavigationKey (event) {
  return ['Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
}

/**
 * @param {{ panelRef: import('vue').Ref<HTMLElement|null>, isOpen?: import('vue').Ref<boolean>|(() => boolean), initialFocusRef?: import('vue').Ref<HTMLElement|null>, onKeydown?: (event: KeyboardEvent) => boolean|void, onFocused?: (target: HTMLElement) => void }} options
 */
export function useOverlayFocus ({ panelRef, isOpen, initialFocusRef, onKeydown, onFocused } = {}) {
  const previousFocus = ref(null)
  // 记录本弹层面板元素：关闭过渡期间 ref 可能已置空，但焦点仍留在离场节点里
  let panelElement = null
  const openState = () => {
    if (typeof isOpen === 'function') return !!isOpen()
    if (isOpen && typeof isOpen === 'object' && 'value' in isOpen) return !!isOpen.value
    return !!panelRef?.value
  }

  function captureFocus () {
    const active = document.activeElement
    previousFocus.value = active && active !== document.body ? active : null
  }

  function focusPanel () {
    const target = initialFocusRef?.value || readFocusable(panelRef?.value)[0] || panelRef?.value
    target?.focus?.()
    if (target) onFocused?.(target)
  }

  function restoreFocus () {
    const target = previousFocus.value
    previousFocus.value = null
    // A sibling overlay may have opened during the same tick; never steal its focus.
    // 本弹层自身处于关闭过渡时，activeElement 仍可能在自己面板里，应当允许恢复。
    const activeDialog = document.activeElement?.closest?.('[role="dialog"]')
    const currentPanel = panelRef?.value || panelElement
    if (activeDialog && activeDialog !== currentPanel) return
    if (target && target.isConnected !== false) target.focus?.()
  }

  async function focusOnOpen () {
    captureFocus()
    await nextTick()
    panelElement = panelRef?.value || null
    focusPanel()
  }

  function handleTab (event) {
    const panel = panelRef?.value
    if (!panel) return
    const focusable = readFocusable(panel)
    if (focusable.length === 0) {
      event.preventDefault()
      event.stopImmediatePropagation?.()
      panel.focus?.()
      return
    }
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!panel.contains(document.activeElement)) {
      event.preventDefault()
      event.stopImmediatePropagation?.()
      first.focus()
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      event.stopImmediatePropagation?.()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      event.stopImmediatePropagation?.()
      first.focus()
    }
  }

  function handleWindowKeydown (event) {
    if (!openState() || isComposingEvent(event)) return
    if (event.key === 'Tab') {
      handleTab(event)
      return
    }

    // The overlay may claim the key first (Escape to close, shortcuts to switch
    // between overlays). It runs in capture phase before app-level bindings.
    if (onKeydown?.(event) === true) {
      event.preventDefault()
      event.stopImmediatePropagation?.()
      return
    }

    const panel = panelRef?.value
    const focusIsInsidePanel = panel?.contains(document.activeElement)
    if (isModalNavigationKey(event)) {
      // Arrow/Escape handlers on controls inside the dialog must receive the
      // event. If focus somehow escaped, reclaim it without activating the page.
      if (!focusIsInsidePanel) {
        event.preventDefault()
        event.stopImmediatePropagation?.()
        focusPanel()
      }
      return
    }

    // Any modifier shortcut belongs to the open overlay. This prevents the
    // app-level capture listener from acting on the obscured document.
    if (event.ctrlKey || event.metaKey || event.altKey) {
      event.preventDefault()
      event.stopImmediatePropagation?.()
    }
  }

  onMounted(async () => {
    // Capture before the app-level listener so an open overlay owns its keys.
    window.addEventListener('keydown', handleWindowKeydown, true)
    if (openState()) await focusOnOpen()
  })

  if (isOpen) {
    watch(isOpen, async (open, wasOpen) => {
      if (open && !wasOpen) await focusOnOpen()
      else if (!open && wasOpen) {
        await nextTick()
        restoreFocus()
      }
    })
  }

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleWindowKeydown, true)
    if (openState()) restoreFocus()
  })

  return { captureFocus, focusPanel, restoreFocus }
}
