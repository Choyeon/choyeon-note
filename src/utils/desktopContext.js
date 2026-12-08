// 通用输入框菜单不接管 CodeMirror 的状态与撤销历史。
export function editableTarget(target) {
  const element = target?.nodeType === 1 ? target : target?.parentElement
  if (!element || element.closest('.cm-editor')) return null
  const field = element.closest('input, textarea, [contenteditable]')
  if (!field || field.getAttribute('contenteditable') === 'false') return null
  if (field.tagName === 'INPUT' && !['text', 'search', 'url', 'tel', 'email', 'password'].includes(field.type)) return null
  return field
}

export function captureEditContext(target) {
  const field = editableTarget(target)
  if (!field) return null
  const plain = field.matches('input, textarea')
  const selection = field.ownerDocument.getSelection()
  const range = !plain && selection?.rangeCount && field.contains(selection.anchorNode) && field.contains(selection.focusNode)
    ? selection.getRangeAt(0).cloneRange() : null
  const value = plain ? field.value : field.innerHTML
  const start = plain ? (field.selectionStart ?? 0) : 0
  const end = plain ? (field.selectionEnd ?? 0) : 0
  const blocked = !!field.disabled || field.type === 'password'
  return { field, plain, value, start, end, range, blocked,
    text: blocked ? '' : plain ? value.slice(start, end) : range?.toString() || '' }
}

export function restoreEditContext(context) {
  if (!context?.field.isConnected) return
  context.field.focus({ preventScroll: true })
  if (context.plain) {
    try { context.field.setSelectionRange(context.start, context.end) } catch { /* email 输入没有可写 selectionRange。 */ }
  } else if (context.range) {
    const selection = context.field.ownerDocument.getSelection()
    selection.removeAllRanges()
    selection.addRange(context.range)
  }
}

export async function writeClipboardText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(String(text))
      return true
    }
  } catch { /* 权限受限时使用同步复制。 */ }
  const active = document.activeElement
  const context = captureEditContext(active)
  const selection = document.getSelection()
  const ranges = Array.from({ length: selection?.rangeCount || 0 }, (_, i) => selection.getRangeAt(i).cloneRange())
  const field = document.createElement('textarea')
  field.value = String(text)
  field.setAttribute('aria-hidden', 'true')
  field.style.cssText = 'position:fixed;left:-10000px;top:0;opacity:0'
  document.body.append(field)
  try {
    field.select()
    return document.execCommand?.('copy') === true
  } catch {
    return false
  } finally {
    field.remove()
    if (active?.isConnected) active.focus({ preventScroll: true })
    if (context) restoreEditContext(context)
    else if (selection) {
      selection.removeAllRanges()
      ranges.forEach(range => selection.addRange(range))
    }
  }
}

export async function readClipboardText() {
  if (!navigator.clipboard?.readText) throw new Error('当前环境无法读取剪贴板，请使用键盘粘贴')
  return navigator.clipboard.readText()
}

function unchanged(context) {
  return context.field.isConnected && !context.field.disabled
    && (context.plain || context.field.getAttribute('contenteditable') !== 'false')
    && (context.plain ? context.field.value : context.field.innerHTML) === context.value
    && !context.field.closest('.cm-editor')
}

export async function performEdit(context, action, clipboard = { write: writeClipboardText, read: readClipboardText }) {
  if (!context) return false
  const { field, plain } = context
  if (action === 'selectAll') {
    if (field.disabled) return false
    field.focus({ preventScroll: true })
    if (plain) field.select()
    else {
      const range = field.ownerDocument.createRange()
      range.selectNodeContents(field)
      const selection = field.ownerDocument.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    }
    return true
  }
  if (!unchanged(context) || ((action === 'copy' || action === 'cut') && (context.blocked || field.type === 'password'))) return false
  if (action === 'copy') return !!context.text && await clipboard.write(context.text)
  if (field.readOnly) return false
  let text = ''
  if (action === 'cut') {
    if (!context.text || !await clipboard.write(context.text)) return false
  } else if (action === 'paste') text = await clipboard.read()
  else return false
  if (!unchanged(context) || field.readOnly || (action === 'cut' && field.type === 'password')) return false
  restoreEditContext(context)
  const inputType = action === 'cut' ? 'deleteByCut' : 'insertFromPaste'
  const start = plain ? (field.selectionStart ?? field.value.length) : 0
  const end = plain ? (field.selectionEnd ?? start) : 0
  const range = !plain ? (context.range || field.ownerDocument.createRange()) : null
  if (range && !context.range) { range.selectNodeContents(field); range.collapse(false) }
  if (range && !field.contains(range.commonAncestorContainer)) return false
  if (!context.range && !plain && action === 'paste') {
    const selection = field.ownerDocument.getSelection()
    if (!selection?.rangeCount || !field.contains(selection.anchorNode)) {
      range.selectNodeContents(field); range.collapse(false)
    }
  }
  const rawMaxLength = plain ? field.maxLength : field.getAttribute('maxlength')
  const maxLength = rawMaxLength === null || rawMaxLength === '' ? Number.POSITIVE_INFINITY : Number(rawMaxLength)
  const insertionText = action === 'paste' && Number.isFinite(maxLength) && maxLength >= 0
    ? text.slice(0, Math.max(0, maxLength - (context.value.length - (end - start))))
    : text
  if (action === 'paste' && !insertionText && text) return false
  if (!field.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data: insertionText }))) return false
  if (!unchanged(context) || field.readOnly) return false
  if (plain) {
    // email 不提供 selection API，粘贴时在末尾插入，避免覆盖未知选区。
    const insertStart = field.selectionStart === null ? field.value.length : start
    const insertEnd = field.selectionEnd === null ? insertStart : end
    field.value = context.value.slice(0, insertStart) + insertionText + context.value.slice(insertEnd)
    try { field.setSelectionRange(insertStart + insertionText.length, insertStart + insertionText.length) } catch { /* 无 selection API。 */ }
  } else {
    range.deleteContents()
    const node = field.ownerDocument.createTextNode(insertionText)
    range.insertNode(node)
    range.setStartAfter(node)
    range.collapse(true)
    const selection = field.ownerDocument.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data: action === 'paste' ? insertionText : text }))
  return true
}

export function clampMenuPosition(x, y, width, height, viewportWidth, viewportHeight) {
  return { x: Math.max(8, Math.min(x, viewportWidth - width - 8)), y: Math.max(8, Math.min(y, viewportHeight - height - 8)) }
}

export function safeExternalUrl(value) {
  try {
    const url = new URL(value, document.baseURI)
    return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : null
  } catch { return null }
}

// 捕获阶段只禁止系统菜单；局部菜单使用 stopPropagation 或显式菜单属性接管。
export function installContextMenuFallback(doc, onOpen, onCapture = () => {}) {
  const preventedHere = new WeakSet()
  function capture(event) {
    const alreadyPrevented = event.defaultPrevented
    onCapture(event)
    if (!alreadyPrevented) preventedHere.add(event)
    event.preventDefault()
  }
  function bubble(event) {
    const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement
    if (preventedHere.has(event) && !target?.closest('[data-app-context-surface], [role="menu"], [data-context-menu-owned]')) onOpen(event)
  }
  doc.addEventListener('contextmenu', capture, true)
  doc.defaultView.addEventListener('contextmenu', bubble)
  return () => {
    doc.removeEventListener('contextmenu', capture, true)
    doc.defaultView.removeEventListener('contextmenu', bubble)
  }
}
