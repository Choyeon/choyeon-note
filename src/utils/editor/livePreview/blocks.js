import { Decoration } from '@codemirror/view'
import {
  HEADING_RE,
  LIST_RE,
  TASK_RE,
  HR_RE,
  FENCE_RE,
  CALLOUT_RE
} from './constants.js'
import { HrWidget, ListBulletWidget, CheckboxWidget, TableWidget, CalloutHeadWidget, CodeCopyWidget } from './widgets.js'
import { scanInline } from './inline.js'
import { highlightCode } from './highlight.js'
import {
  collectTables,
  collectCodeBlocks,
  collectFrontmatterLines,
  collectCursorLines,
  cursorLinesIntersect
} from './scan.js'

// ---------------------------------------------------------------------------
// 装饰构建
// ---------------------------------------------------------------------------

export const EMPTY_MAP = new Map()

/** 引用的前缀可以叠多层（`> > text`），一次性吃掉整段 `>` 序列 */
const QUOTE_PREFIX_RE = /^(\s{0,3})((?:>[ \t]?)+)/

/** callout 没写标题时用类型名兜底，文案与阅读视图保持一致 */
const CALLOUT_TITLES = {
  note: '笔记',
  abstract: '摘要',
  summary: '总结',
  tldr: '太长不看',
  info: '信息',
  todo: '待办',
  tip: '提示',
  hint: '提示',
  important: '重要',
  success: '成功',
  check: '完成',
  question: '问题',
  help: '帮助',
  warning: '警告',
  caution: '注意',
  attention: '注意',
  failure: '失败',
  fail: '失败',
  missing: '缺失',
  danger: '危险',
  error: '错误',
  bug: '缺陷',
  example: '示例',
  quote: '引用'
}

/**
 * 缩进 → 层级。Tab 按 4 空格算，每 2 空格一级（与 CommonMark 的宽松写法一致）。
 * 上限 6 级：再深就没有可读性了，继续按 6 级缩进。
 */
function indentLevel (indent) {
  const width = String(indent || '').replace(/\t/g, '    ').length
  return Math.min(6, Math.floor(width / 2))
}

/** 列表 / 引用的左内边距（px）。用 padding 而不是保留源码空格：
 *  CodeMirror 里空格是文本，宽度随字体变化，和阅读视图按 em 缩进差一大截。
 *  基准 22px ≈ 阅读视图的 padding-left: 1.5em（16px 正文下 24px）。 */
function blockIndent (level) {
  return 22 + level * 22
}

export function buildForLine(state, line, decos, cursorLines, calloutBlock, quoteBlock) {
  const text = line.text
  const from = line.from
  // 光标真的停在这一行时才露出语法标记。只是「被选区跨过」不算 ——
  // 否则拖选一段跨标题/列表的文字，这些行会集体退回源码态，整片文字在鼠标下位移。
  const editing = cursorLines.has(line.number)

  // --- 空行 ---
  // 阅读视图里空行不占高度；编辑器里它是真实一行（约 1.72em）。
  // 只在光标落上去时恢复满高（否则没地方放插字符）；仅被选区跨过时继续折叠。
  if (!text.trim()) {
    if (!editing) decos.push(Decoration.line({ class: 'cm-md-blank' }).range(from))
    return
  }

  // --- 代码块围栏：整块保持源码（调用方已处理内部行），这里只加块级样式 ---
  if (FENCE_RE.test(text)) {
    decos.push(Decoration.line({ class: 'cm-md-code-fence' }).range(from))
    if (!editing) {
      const info = text.match(FENCE_RE)
      if (info && info[2]) {
        decos.push(
          Decoration.mark({ class: 'cm-md-code-lang' }).range(from + info[0].length - info[2].length, line.to)
        )
      }
    }
    return
  }

  // --- 分隔线 ---
  // 注意：frontmatter 的 `---` 由调用方（collectFrontmatterLines）拦下并加
  // .cm-md-raw-block，buildForLine 根本不会收到那些行。这里若再判一次 FRONTMATTER_RE，
  // 会把文档正中间的 `---` 误当成 frontmatter 围栏并 return，分隔线就永远渲染不出来。
  if (HR_RE.test(text) && !LIST_RE.test(text)) {
    // 光标落上去时保留源码，否则这根横线没法改、也没法删。
    if (editing) return
    // 不能带 block:true —— CodeMirror 禁止 plugin 提供 block decoration
    // （会抛 RangeError: Block decorations may not be specified via plugins）。
    // 整行被替换掉，widget 本身就是块级 <div>，视觉上等价。
    decos.push(
      Decoration.replace({ widget: new HrWidget() }).range(from, line.to)
    )
    return
  }

  // --- 标题 ---
  // 块级字号/间距**始终**保留：以前光标一进标题行就退回 13px，选个标题整篇内容
  // 都会跟着上下跳。现在只把「隐藏 # 号」这一步留给非编辑态。
  const heading = text.match(HEADING_RE)
  if (heading) {
    const level = heading[1].length
    decos.push(Decoration.line({ class: `cm-md-heading cm-md-h${level}` }).range(from))
    if (editing) return
    decos.push(Decoration.replace({}).range(from, from + heading[1].length))
    // 标题尾部可选的闭合 # 序列也隐藏
    const closing = heading[3].match(/\s+#+\s*$/)
    if (closing) {
      decos.push(
        Decoration.replace({}).range(from + heading[0].length - closing[0].length, line.to)
      )
    }
    scanInline(text, from, decos, from + heading[1].length)
    return
  }

  // --- 任务项：复选框 widget，整行按层级缩进 ---
  const task = text.match(TASK_RE)
  if (task) {
    const level = indentLevel(task[1])
    decos.push(
      Decoration.line({
        class: 'cm-md-task-line',
        attributes: { style: `padding-left:${blockIndent(level)}px` }
      }).range(from)
    )
    if (editing) return
    const boxStart = from + task[1].length + task[2].length + task[3].length
    const boxEnd = boxStart + 3 // "[ ]" / "[x]"
    // 缩进 + 圆点 + 空格 + 方括号一起换成复选框：任务项不该再出现列表圆点
    decos.push(
      Decoration.replace({
        widget: new CheckboxWidget(task[4].toLowerCase() === 'x', from)
      }).range(from, boxEnd)
    )
    scanInline(text, from, decos, boxEnd)
    return
  }

  // --- 列表 ---
  const list = text.match(LIST_RE)
  if (list) {
    const isOrdered = /^\d/.test(list[2])
    const level = indentLevel(list[1])
    // 内边距始终保留：光标进入列表行时丢掉 padding，文字会整体左移，
    // 这也是「选中/点进列表就位移」的来源之一。
    decos.push(
      Decoration.line({
        class: 'cm-md-list-line',
        attributes: { style: `padding-left:${blockIndent(level)}px` }
      }).range(from)
    )
    if (editing) return
    const markerEnd = from + list[1].length + list[2].length + list[3].length
    const order = isOrdered ? parseInt(list[2], 10) : 0
    // 有序列表保留原始分隔符：`1)` 不该被悄悄改成 `1.`
    const delimiter = isOrdered ? (list[2].endsWith(')') ? ')' : '.') : ''
    decos.push(
      Decoration.replace({
        widget: new ListBulletWidget(isOrdered ? 'ordered' : 'bullet', order, delimiter, level)
      }).range(from, markerEnd)
    )
    scanInline(text, from, decos, markerEnd)
    return
  }

  // --- callout（`> [!type] 标题`）：优先于普通引用 ---
  const callout = text.match(CALLOUT_RE)
  if (callout || calloutBlock) {
    const type = callout ? callout[1].toLowerCase() : (calloutBlock ? calloutBlock.type : 'note')
    let role = ''
    if (calloutBlock) {
      if (line.number === calloutBlock.start) role += ' cm-md-callout-first'
      if (line.number === calloutBlock.end) role += ' cm-md-callout-last'
    }
    // 容器（底色 / 圆角 / 左侧色条）始终保留，编辑时整块不会忽然塌掉
    decos.push(
      Decoration.line({ class: `cm-md-callout cm-md-callout-${type}${role}` }).range(from)
    )
    if (editing) return

    const prefix = text.match(QUOTE_PREFIX_RE)
    const prefixLen = prefix ? prefix[0].length : 0

    if (callout) {
      const markerStart = from + text.indexOf('[!')
      const foldLen = callout[2] ? callout[2].length : 0
      const markerEnd = markerStart + 3 + callout[1].length + foldLen
      const title = (callout[3] || '').trim()
      // `> [!note]` 与折叠符号 `+/-` 一并隐藏，换成与阅读视图同款的圆形图标；
      // 标题为空时把默认标题写进 widget，否则单独 mark 标题文本。
      decos.push(
        Decoration.replace({
          widget: new CalloutHeadWidget(type, title ? '' : (CALLOUT_TITLES[type] || CALLOUT_TITLES.note))
        }).range(from, markerEnd)
      )
      if (title) {
        const titleStart = text.indexOf(callout[3], markerEnd - from)
        if (titleStart >= 0) {
          decos.push(
            Decoration.mark({ class: 'cm-md-callout-title' }).range(from + titleStart, line.to)
          )
        }
      }
      return
    }

    // callout 的正文行：前缀已隐藏，行内语法照常渲染
    decos.push(Decoration.replace({}).range(from, from + prefixLen))
    scanInline(text, from, decos, prefixLen)
    return
  }

  // --- 普通引用：按块合并成一个盒子 ---
  const quote = text.match(QUOTE_PREFIX_RE)
  if (quote) {
    const depth = Math.max(1, (quote[2].match(/>/g) || []).length)
    let role = ''
    if (quoteBlock) {
      if (line.number === quoteBlock.start) role += ' cm-md-quote-first'
      if (line.number === quoteBlock.end) role += ' cm-md-quote-last'
    }
    decos.push(
      Decoration.line({
        class: `cm-md-quote-line${role}`,
        attributes: {
          style: `padding-left:${6 + (depth - 1) * 16}px`,
          'data-quote-depth': String(depth)
        }
      }).range(from)
    )
    if (editing) return
    decos.push(Decoration.replace({}).range(from, from + quote[0].length))
    scanInline(text, from, decos, quote[0].length)
    return
  }

  // --- 普通段落 ---
  if (editing) return
  scanInline(text, from, decos)
}

/**
 * 代码块装饰：
 * 1. 逐行加容器类（首/中/末行负责圆角与上下边框），让整块看起来是一个盒子 ——
 *    与阅读视图 `pre.code-block` 的圆角 / 底色 / 边框一致；
 * 2. 光标不在块内时隐藏围栏行，改由 ::before 以角标显示语言（同 pre.code-block::before）；
 * 3. 内容行用 hljs 分词，token 直接带 .hljs-* 类 —— 复用阅读视图注入的同一份主题 CSS。
 */
export function appendCodeBlock (state, block, decos, cursorIn, tokenCache) {
  const first = state.doc.line(block.start)
  const last = state.doc.line(block.end)

  // 代码正文：复制按钮与语法高亮都要用，先统一拼出来（行号 → 偏移量的映射也在这里）
  const contentStart = block.start + 1
  const contentEnd = block.closed ? block.end - 1 : block.end
  const offsets = []
  let text = ''
  for (let n = contentStart; n <= contentEnd; n++) {
    const line = state.doc.line(n)
    offsets.push({ line: n, from: line.from, start: text.length, len: line.length })
    text += line.text
    if (n < contentEnd) text += '\n'
  }

  // 闭合围栏在非编辑态会被整行隐藏。如果仍按普通行渲染，它会以「一行空白 + 底色」
  // 的形式留在盒子底部，形成一条和正文之间有缝的灰带（阅读视图没有这截）。
  // 这里把「底边角色」交给最后一条内容行，围栏行自己塌成 0 高。
  const hideClosingFence = block.closed && block.end > block.start && !cursorIn
  const lastVisible = hideClosingFence ? block.end - 1 : block.end

  for (let n = block.start; n <= block.end; n++) {
    const line = state.doc.line(n)
    if (n === block.end && hideClosingFence) {
      decos.push(Decoration.line({ class: 'cm-line-hidden-fence' }).range(line.from))
      continue
    }
    const role = n === block.start
      ? `cm-md-code-first${cursorIn ? ' cm-md-code-editing' : ''}`
      : (n === lastVisible ? 'cm-md-code-last' : 'cm-md-code-mid')
    const attributes = n === block.start
      ? { 'data-code-lang': block.lang || 'text' }
      : undefined
    decos.push(Decoration.line({ class: `cm-md-code-line ${role}`, attributes }).range(line.from))
  }

  if (cursorIn) {
    // 源码态：保留 ```lang 文本，只弱化语言标记
    const fence = first.text.match(FENCE_RE)
    if (fence && fence[2]) {
      decos.push(
        Decoration.mark({ class: 'cm-md-code-lang' })
          .range(first.from + fence[0].length - fence[2].length, first.to)
      )
    }
  } else {
    decos.push(Decoration.replace({}).range(first.from, first.to))
    if (block.closed && block.end > block.start) {
      decos.push(Decoration.replace({}).range(last.from, last.to))
    }
  }

  // 复制按钮挂在首行行尾。首行本身带 position:relative（见 themes.js），按钮绝对定位到
  // 右上角，既不参与文本流也不影响行高；围栏文本被 replace 掉之后该行元素仍然存在。
  if (text.trim()) {
    decos.push(
      Decoration.widget({
        widget: new CodeCopyWidget(text, block.lang),
        side: 1
      }).range(first.to)
    )
  }

  // ---- 内容行高亮 ----
  if (contentEnd < contentStart || !text) return

  let tokens = tokenCache.get(block)
  if (tokens === undefined) {
    tokens = highlightCode(text, block.lang)
    tokenCache.set(block, tokens)
  }
  if (!tokens) return

  let cursor = 0
  for (const tk of tokens) {
    const tkStart = cursor
    const tkEnd = cursor + tk.text.length
    cursor = tkEnd
    if (!tk.cls || tkEnd <= tkStart) continue
    for (const o of offsets) {
      const s = Math.max(tkStart, o.start)
      const e = Math.min(tkEnd, o.start + o.len)
      if (e <= s) continue
      decos.push(
        Decoration.mark({ class: tk.cls }).range(
          o.from + (s - o.start),
          o.from + (e - o.start)
        )
      )
    }
  }
}

/**
 * 表格要整块渲染成真正的 <table>，必须借助 block widget。
 * 而 CodeMirror 明令禁止 plugin 提供 block decoration（会抛
 * `RangeError: Block decorations may not be specified via plugins`），
 * 所以表格单独放在 StateField 里；其余（inline / mark / line）装饰仍在
 * ViewPlugin 中，保留可视区裁剪。
 */
export function buildTableDecorations (state, getEnabled) {
  if (!getEnabled()) return { set: Decoration.none, byLine: EMPTY_MAP }
  const decos = []
  const cursorLines = collectCursorLines(state)
  const { lines: codeBlockLines } = collectCodeBlocks(state)
  const frontmatterLines = collectFrontmatterLines(state)
  // 代码块 / frontmatter 里的 `|` 不参与表格判定（与 marked 一致）
  const skipLines = new Set()
  for (const n of codeBlockLines) skipLines.add(n)
  for (const n of frontmatterLines) skipLines.add(n)

  const byLine = new Map()
  for (const t of collectTables(state, skipLines)) {
    for (let n = t.start; n <= t.end; n++) byLine.set(n, t)
    // 光标在表内时退回源码，保证语法可编辑
    if (cursorLinesIntersect(cursorLines, t.start, t.end)) continue
    decos.push(
      Decoration.replace({ widget: new TableWidget(t), block: true }).range(
        state.doc.line(t.start).from,
        state.doc.line(t.end).to
      )
    )
  }
  return { set: Decoration.set(decos, true), byLine }
}
