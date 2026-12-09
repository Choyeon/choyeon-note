import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  enhanceCodeBlocks,
  handleCodeBlockCopyClick,
  copyCodeText,
  COPY_LABEL
} from '../src/utils/codeBlockCopy'

const HTML = `
  <div id="root">
    <pre class="code-block" data-lang="js"><code class="hljs language-js">const answer = 42</code></pre>
    <pre class="code-block" data-lang="bash"><code class="hljs language-bash">echo hi</code></pre>
  </div>
`

let root = null
let writeText = null

beforeEach(() => {
  root = document.createElement('div')
  root.innerHTML = HTML
  document.body.appendChild(root)
  writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText }
  })
})

afterEach(() => {
  root?.remove()
  root = null
  vi.useRealTimers()
})

describe('代码块复制 · 阅读视图', () => {
  it('给每个 pre.code-block 插入一个复制按钮，重复调用不会插第二个', () => {
    enhanceCodeBlocks(root)
    expect(root.querySelectorAll('.code-copy-btn').length).toBe(2)
    enhanceCodeBlocks(root)
    expect(root.querySelectorAll('.code-copy-btn').length).toBe(2)
  })

  it('点击按钮复制该代码块的纯文本（不含语言角标）', async () => {
    enhanceCodeBlocks(root)
    const btn = root.querySelector('.code-copy-btn')
    const event = {
      target: btn,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn()
    }
    await handleCodeBlockCopyClick(event)
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toBe('const answer = 42')
    expect(btn.textContent).toBe('已复制')
  })

  it('点其它元素不拦事件，也不写剪贴板', async () => {
    enhanceCodeBlocks(root)
    const event = { target: root.querySelector('code'), preventDefault: vi.fn(), stopPropagation: vi.fn() }
    const handled = await handleCodeBlockCopyClick(event)
    expect(handled).toBe(false)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('复制失败时按钮显示失败态，并自动恢复', async () => {
    vi.useFakeTimers()
    writeText.mockRejectedValueOnce(new Error('denied'))
    const btn = document.createElement('button')
    btn.textContent = COPY_LABEL
    const ok = await copyCodeText('x', btn)
    expect(ok).toBe(false)
    expect(btn.textContent).toBe('复制失败')
    expect(btn.classList.contains('is-failed')).toBe(true)
    vi.advanceTimersByTime(1500)
    expect(btn.textContent).toBe(COPY_LABEL)
    expect(btn.classList.contains('is-failed')).toBe(false)
  })
})
