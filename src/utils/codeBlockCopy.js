/**
 * 代码块「复制」按钮。
 *
 * 阅读视图的代码块是 v-html 出来的静态 HTML，实时预览的代码块是 CodeMirror 的
 * 行元素 —— 两种载体不同，但按钮外观与反馈逻辑必须一致，所以统一收敛到这里：
 *  - 阅读视图：渲染后由 enhanceCodeBlocks() 往 pre 里插一个按钮
 *  - 实时预览：CodeCopyWidget（widgets.js）复刻同一个按钮节点
 *
 * 不把按钮写进 marked 的 HTML：那条路要过 DOMPurify，按钮/事件属性会被清洗，
 * 而且每次渲染都要重新绑定事件；DOM 后处理 + 事件委托更稳。
 */
import { writeClipboardText } from './desktopContext'

export const COPY_LABEL = '复制'
const COPIED_LABEL = '已复制'
const FAILED_LABEL = '复制失败'

/** 给容器里所有代码块补一个复制按钮（幂等，可重复调用） */
export function enhanceCodeBlocks (container) {
  if (!container) return
  container.querySelectorAll('pre.code-block').forEach(pre => {
    // 不用 :scope —— 部分环境（jsdom / 旧 WebView）对它的支持不一致，
    // 直接看直接子节点里有没有按钮更稳，也避免把嵌套代码块里的按钮误判成自己的。
    const hasButton = Array.from(pre.children).some(el => el.classList.contains('code-copy-btn'))
    if (hasButton) return
    pre.appendChild(createCopyButton())
  })
}

/**
 * 造一个复制按钮节点。
 * @returns {HTMLButtonElement}
 */
export function createCopyButton () {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'code-copy-btn'
  btn.textContent = COPY_LABEL
  btn.title = '复制代码'
  btn.setAttribute('aria-label', '复制代码')
  return btn
}

/**
 * 复制一段代码，并在按钮上给出「已复制 / 复制失败」的短暂反馈。
 * @param {string} text 代码正文
 * @param {HTMLElement|null} btn 反馈载体（可空，例如外部调用）
 * @returns {Promise<boolean>} 是否复制成功
 */
export async function copyCodeText (text, btn = null) {
  const ok = await writeClipboardText(String(text ?? ''))
  if (btn) flash(btn, ok)
  return ok
}

function flash (btn, ok) {
  btn.textContent = ok ? COPIED_LABEL : FAILED_LABEL
  btn.classList.toggle('is-copied', ok)
  btn.classList.toggle('is-failed', !ok)
  clearTimeout(btn._copyTimer)
  btn._copyTimer = setTimeout(() => {
    btn.textContent = COPY_LABEL
    btn.classList.remove('is-copied', 'is-failed')
  }, 1400)
}

/**
 * 阅读视图的事件委托：容器上绑一次 click，命中按钮再复制。
 * @param {MouseEvent} event
 * @returns {Promise<boolean>} 是否命中了复制按钮
 */
export async function handleCodeBlockCopyClick (event) {
  const btn = event.target?.closest?.('.code-copy-btn')
  if (!btn) return false
  event.preventDefault()
  event.stopPropagation()
  const pre = btn.closest('pre.code-block')
  const code = pre?.querySelector('code')
  // 按钮放在 pre 里，文本从 code 取（pre::before 的语言角标不在 DOM 中，不会混进去）
  await copyCodeText(code ? code.textContent : '', btn)
  return true
}
