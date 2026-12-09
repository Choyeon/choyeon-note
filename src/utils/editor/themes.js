import { EditorView } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'

const lightTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    // 正文色与阅读视图保持一致（.markdown-body p/li 用的就是 --color-text-body）；
    // 标题 / 引用 / 链接等各自显式覆盖，因此「编辑即所得」不会被带偏。
    color: 'var(--color-text-body)',
    fontSize: 'calc(var(--font-size-body) * var(--editor-zoom, 1))',
    fontFamily: "var(--font-body), 'Segoe UI', system-ui, sans-serif",
    lineHeight: '1.72'
  },
  '.cm-content': {
    caretColor: 'var(--color-primary)',
    padding: '40px 32px',
    minHeight: '100%',
    fontFamily: "var(--font-body), 'Segoe UI', system-ui, sans-serif",
    fontSize: 'calc(var(--font-size-body) * var(--editor-zoom, 1))',
    lineHeight: '1.72',
    maxWidth: '780px',
    margin: '0 auto'
  },
  '.cm-cursor': {
    borderLeftColor: 'var(--color-primary)',
    borderLeftWidth: '2px'
  },
  '.cm-line': {
    padding: '2px 4px',
    fontSize: 'calc(var(--font-size-body) * var(--editor-zoom, 1))',
    lineHeight: '1.72'
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'rgba(74, 144, 217, 0.2) !important'
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'var(--color-text-tertiary)',
    border: 'none',
    // 折叠箭头只需要一点点呼吸位：原先左右各 20/10px 把正文整体推右约 40px，
    // 切到阅读模式时文字会横向跳一下。收到 8/6px 后偏移只剩折叠槽本身。
    padding: '40px 6px 40px 8px',
    fontSize: 'calc(var(--font-size-sm) * var(--editor-zoom, 1))',
    fontFamily: 'var(--font-mono)'
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent',
    color: 'var(--color-text-secondary)'
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--color-surface-hover)'
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--color-surface-elevated)',
    border: '1px solid var(--color-border)',
    borderRadius: '10px',
    boxShadow: 'var(--shadow-float)',
    padding: '6px'
  },
  '.cm-tooltip-autocomplete': {
    '& > ul > li': {
      padding: '8px 12px',
      borderRadius: '6px'
    },
    '& > ul > li[aria-selected]': {
      backgroundColor: 'var(--color-primary-surface)',
      color: 'var(--color-primary)'
    }
  },
  '.cm-panels': {
    backgroundColor: 'var(--color-bg-secondary)',
    color: 'var(--color-text-primary)'
  },
  '.cm-panel-search': {
    padding: '12px',
    borderBottom: '1px solid var(--color-border)'
  },
  '.cm-button': {
    backgroundColor: 'var(--color-bg-tertiary)',
    border: '1px solid var(--color-border)',
    borderRadius: '8px',
    padding: '6px 12px',
    color: 'var(--color-text-primary)',
    cursor: 'pointer'
  },
  '.cm-button:hover': {
    backgroundColor: 'var(--color-surface-hover)'
  },
  '.cm-textfield': {
    backgroundColor: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: '8px',
    padding: '6px 10px',
    color: 'var(--color-text-primary)'
  },
  '.cm-textfield:focus': {
    outline: 'none',
    borderColor: 'var(--color-primary)',
    boxShadow: '0 0 0 3px var(--color-primary-ring)'
  },
  '.cm-spell-error': {
    textDecoration: 'wavy underline var(--state-error)',
    textDecorationThickness: '1.8px',
    textUnderlineOffset: '3px',
    cursor: 'pointer',
    textDecorationSkipInk: 'none',
    background: 'color-mix(in srgb, var(--state-error) 6%, transparent)',
    borderRadius: '3px'
  }
}, { dark: false })

const darkTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    color: 'var(--color-text-body)',
    fontSize: 'calc(var(--font-size-body) * var(--editor-zoom, 1))',
    fontFamily: "var(--font-body), 'Segoe UI', system-ui, sans-serif",
    lineHeight: '1.72'
  },
  '.cm-content': {
    caretColor: 'var(--color-primary)',
    padding: '40px 32px',
    minHeight: '100%',
    fontFamily: "var(--font-body), 'Segoe UI', system-ui, sans-serif",
    fontSize: 'calc(var(--font-size-body) * var(--editor-zoom, 1))',
    lineHeight: '1.72',
    maxWidth: '780px',
    margin: '0 auto'
  },
  '.cm-cursor': {
    borderLeftColor: 'var(--color-primary)',
    borderLeftWidth: '2px'
  },
  '.cm-line': {
    padding: '2px 4px',
    fontSize: 'calc(var(--font-size-body) * var(--editor-zoom, 1))',
    lineHeight: '1.72'
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'rgba(74, 144, 217, 0.35) !important'
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'var(--color-text-tertiary)',
    border: 'none',
    // 折叠箭头只需要一点点呼吸位：原先左右各 20/10px 把正文整体推右约 40px，
    // 切到阅读模式时文字会横向跳一下。收到 8/6px 后偏移只剩折叠槽本身。
    padding: '40px 6px 40px 8px',
    fontSize: 'calc(var(--font-size-sm) * var(--editor-zoom, 1))',
    fontFamily: 'var(--font-mono)'
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent',
    color: 'var(--color-text-secondary)'
  },
  '.cm-activeLine': {
    backgroundColor: 'rgba(255, 255, 255, 0.04)'
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--color-surface-elevated)',
    border: '1px solid var(--color-border)',
    borderRadius: '10px',
    boxShadow: 'var(--shadow-float)',
    padding: '6px'
  },
  '.cm-tooltip-autocomplete': {
    '& > ul > li': {
      padding: '8px 12px',
      borderRadius: '6px'
    },
    '& > ul > li[aria-selected]': {
      backgroundColor: 'var(--color-primary-surface)',
      color: 'var(--color-primary-light)'
    }
  },
  '.cm-panels': {
    backgroundColor: 'var(--color-bg-secondary)',
    color: 'var(--color-text-primary)'
  },
  '.cm-panel-search': {
    padding: '12px',
    borderBottom: '1px solid var(--color-border)'
  },
  '.cm-button': {
    backgroundColor: 'var(--color-bg-tertiary)',
    border: '1px solid var(--color-border)',
    borderRadius: '8px',
    padding: '6px 12px',
    color: 'var(--color-text-primary)',
    cursor: 'pointer'
  },
  '.cm-button:hover': {
    backgroundColor: 'var(--color-surface-hover)'
  },
  '.cm-textfield': {
    backgroundColor: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: '8px',
    padding: '6px 10px',
    color: 'var(--color-text-primary)'
  },
  '.cm-textfield:focus': {
    outline: 'none',
    borderColor: 'var(--color-primary)',
    boxShadow: '0 0 0 3px var(--color-primary-ring)'
  },
  '.cm-spell-error': {
    textDecoration: 'wavy underline var(--state-error)',
    textDecorationThickness: '1.8px',
    textUnderlineOffset: '3px',
    cursor: 'pointer',
    textDecorationSkipInk: 'none',
    background: 'color-mix(in srgb, var(--state-error) 10%, transparent)',
    borderRadius: '3px'
  }
}, { dark: true })

/**
 * 实时预览装饰层样式（与预览模式 .markdown-body 共用同一套 CSS 变量），
 * 两种模式因此拥有一致的字号 / 间距 / 颜色 —— 「编辑即所得」。
 * 主题无关，light / dark 共用一份。
 */
/** callout 配色：与 style.css 的 .callout-* 分组完全一致 */
const CALLOUT_ACCENTS = [
  [['note', 'info', 'abstract', 'summary', 'tldr'], 'var(--state-info)'],
  [['tip', 'hint', 'important', 'success'], 'var(--state-success)'],
  [['warning', 'caution', 'attention'], 'var(--state-warning)'],
  [['danger', 'error', 'fail', 'failure', 'bug', 'missing'], 'var(--state-error)'],
  [['question', 'example', 'quote', 'todo'], 'var(--color-accent)']
]

/**
 * 展开成 `.cm-md-callout-xxx { --callout-accent }` + 标题同色。
 * 只暴露 CSS 变量，颜色本身统一由 `var(--callout-accent, …)` 消费 ——
 * 与 style.css 的 `.callout-*` 分组写法一致，两种模式算出来的颜色必然相同。
 */
function buildCalloutRules() {
  const rules = {}
  for (const [types, accent] of CALLOUT_ACCENTS) {
    rules[types.map(t => `.cm-line.cm-md-callout-${t}`).join(', ')] = { '--callout-accent': accent }
    rules[types.map(t => `.cm-line.cm-md-callout-${t} .cm-md-callout-title`).join(', ')] = {
      color: 'var(--callout-accent, var(--color-primary))'
    }
  }
  return rules
}

const mdDecorationsTheme = EditorView.theme({
  // ---- 标题（字号与 .markdown-body h1~h6 完全同源）----
  // 间距必须用 padding 而不是 margin：CodeMirror 用元素的 offsetHeight 建立
  // 行高映射，margin 不计入高度，会导致光标定位与滚动位置逐行漂移。
  '.cm-line.cm-md-heading': {
    fontFamily: 'var(--font-title)',
    fontWeight: '600',
    color: 'var(--color-text-primary)',
    lineHeight: '1.3'
  },
  '.cm-line.cm-md-h1': {
    fontSize: '1.86em',
    paddingTop: 'calc(1em * var(--editor-zoom, 1))',
    paddingBottom: 'calc(0.5em * var(--editor-zoom, 1))'
  },
  '.cm-line.cm-md-h2': {
    fontSize: '1.53em',
    paddingTop: 'calc(1em * var(--editor-zoom, 1))',
    paddingBottom: 'calc(0.5em * var(--editor-zoom, 1))'
  },
  '.cm-line.cm-md-h3': {
    fontSize: '1.27em',
    paddingTop: 'calc(1em * var(--editor-zoom, 1))',
    paddingBottom: 'calc(0.5em * var(--editor-zoom, 1))'
  },
  '.cm-line.cm-md-h4': {
    fontSize: '1.07em',
    paddingTop: 'calc(1em * var(--editor-zoom, 1))',
    paddingBottom: 'calc(0.5em * var(--editor-zoom, 1))'
  },
  '.cm-line.cm-md-h5': {
    fontSize: '0.93em',
    paddingTop: 'calc(1em * var(--editor-zoom, 1))',
    paddingBottom: 'calc(0.5em * var(--editor-zoom, 1))'
  },
  '.cm-line.cm-md-h6': {
    fontSize: '0.87em',
    paddingTop: 'calc(1em * var(--editor-zoom, 1))',
    paddingBottom: 'calc(0.5em * var(--editor-zoom, 1))',
    color: 'var(--color-text-secondary)'
  },
  // ---- 空行 ----
  // 阅读视图不渲染空行；编辑器里空行是真实一行。压到 0.45 倍行高既保留
  // 可点击的光标位，又不会在每个段落之间多出一整行。
  '.cm-line.cm-md-blank': { lineHeight: '0.45' },
  // ---- 行内强调 ----
  // 加粗只改字重：颜色继承所在行，才能与阅读视图里 strong 的表现一致
  '.cm-md-strong': { fontWeight: '700' },
  '.cm-md-em': { fontStyle: 'italic' },
  '.cm-md-highlight': {
    background: 'rgba(255, 213, 79, 0.4)',
    color: 'inherit',
    borderRadius: '3px',
    padding: '0 1px'
  },
  '.cm-md-strike': { textDecoration: 'line-through', color: 'var(--color-text-tertiary)' },
  // 行内代码：背景 / 圆角 / 内边距 / 颜色全部对齐 .markdown-body :not(pre) > code
  '.cm-md-inline-code': {
    fontFamily: 'var(--font-mono)',
    fontSize: 'calc(13px * var(--editor-zoom, 1))',
    background: 'var(--color-bg-tertiary)',
    borderRadius: '5px',
    padding: '2px 6px',
    color: 'var(--color-primary-darker)'
  },
  // ---- 链接 / 双链 / 标签 ----
  // 双链对齐 a.wikilink：胶囊底 + 主色
  '.cm-md-wikilink': {
    display: 'inline',
    color: 'var(--color-primary)',
    background: 'var(--color-primary-surface)',
    padding: '1px 6px',
    borderRadius: '5px',
    textDecoration: 'none',
    cursor: 'pointer',
    fontWeight: '500',
    border: '1px solid transparent'
  },
  '.cm-md-wikilink:hover': { background: 'var(--color-primary-lighter)' },
  // 未创建的笔记：与 `a.wikilink.is-unresolved` 完全一致（灰 / 斜体 / 虚线 / 尾部 +）
  '.cm-md-wikilink-missing': {
    color: 'var(--color-text-tertiary)',
    background: 'var(--color-bg-tertiary)',
    borderStyle: 'dashed',
    borderColor: 'var(--color-border)',
    fontStyle: 'italic'
  },
  '.cm-md-wikilink-missing::after': {
    content: "'+'",
    marginLeft: '3px',
    fontWeight: '600',
    opacity: '0.6'
  },
  // 普通链接对齐 .markdown-body a：默认无下划线，hover 才有
  '.cm-md-link, .cm-md-bare-url': {
    color: 'var(--color-primary)',
    textDecoration: 'none',
    cursor: 'pointer'
  },
  '.cm-md-link:hover, .cm-md-bare-url:hover': {
    textDecoration: 'underline',
    textUnderlineOffset: '2px'
  },
  '.cm-md-image': { color: 'var(--color-primary)' },
  '.cm-md-tag': {
    color: 'var(--color-primary)',
    background: 'var(--color-primary-surface)',
    borderRadius: '999px',
    padding: '1px 8px',
    fontSize: '0.86em',
    fontWeight: '500'
  },
  // ---- 列表 / 任务 ----
  // 缩进由行内 style 的 padding-left 承担（按层级 22px 递增），标记符已被
  // widget 替换掉，因此这里只负责颜色与对齐。
  '.cm-line.cm-md-list-line': { color: 'var(--color-text-body)' },
  '.cm-md-list-marker': {
    color: 'var(--color-text-tertiary)',
    fontWeight: '400',
    display: 'inline-block',
    minWidth: '1.1em',
    marginRight: '2px',
    fontVariantNumeric: 'tabular-nums'
  },
  '.cm-line.cm-md-task-line': { color: 'var(--color-text-body)' },
  // 任务行的圆点已被 CheckboxWidget 整体替换，这里只需保证勾选框与文字对齐；
  // 间距对齐阅读视图 input[type=checkbox] 的 margin-right: 6px
  '.cm-md-checkbox-wrap': {
    display: 'inline-flex',
    alignItems: 'center',
    marginRight: '6px',
    verticalAlign: 'middle'
  },
  '.cm-md-checkbox': {
    width: '15px',
    height: '15px',
    margin: '0',
    accentColor: 'var(--color-primary)',
    cursor: 'pointer'
  },
  // ---- 引用：整块拼成一个盒子，对齐 .markdown-body blockquote ----
  // 每行都是独立的 .cm-line，所以上下的呼吸位只在首行 / 末行加，
  // 中间行纵向 0：否则多行引用会变成一格一格的横条，行间露出缝。
  '.cm-line.cm-md-quote-line': {
    padding: '0 14px',
    borderLeft: '3px solid var(--color-primary)',
    background: 'var(--color-primary-surface)',
    color: 'var(--color-text-body)'
  },
  '.cm-line.cm-md-quote-line.cm-md-quote-first': {
    paddingTop: '0.7em',
    borderTopLeftRadius: '10px',
    borderTopRightRadius: '10px'
  },
  '.cm-line.cm-md-quote-line.cm-md-quote-last': {
    paddingBottom: '0.7em',
    borderBottomLeftRadius: '10px',
    borderBottomRightRadius: '10px'
  },
  // ---- callout：对齐 .md-callout（4px accent 左边框 / 10px 圆角 / secondary 底）----
  '.cm-line.cm-md-callout': {
    borderLeftWidth: '4px',
    borderLeftColor: 'var(--callout-accent, var(--color-primary))',
    background: 'var(--color-bg-secondary)'
  },
  // 正文行：对应 .callout-body 的左右 14px（纵向间距交给行高，避免每行都加 padding）
  '.cm-line.cm-md-callout:not(.cm-md-callout-first)': { padding: '0 14px', borderRadius: '0' },
  // 末行：底部圆角 + 收口（对应 .callout-body 的 8px 14px 10px）
  '.cm-line.cm-md-callout:not(.cm-md-callout-first).cm-md-callout-last': {
    borderBottomLeftRadius: '10px',
    borderBottomRightRadius: '10px',
    padding: '0 14px 10px'
  },
  // 首行：标题栏（对应 .callout-header 的 8px 12px / 600 / accent 12% 底 / accent 字色）
  '.cm-line.cm-md-callout-first': {
    borderTopLeftRadius: '10px',
    borderTopRightRadius: '10px',
    padding: '8px 12px',
    fontWeight: '600',
    background: 'color-mix(in srgb, var(--callout-accent, var(--color-primary)) 12%, transparent)',
    color: 'var(--callout-accent, var(--color-primary))'
  },
  '.cm-md-callout-title': { fontWeight: '600' },
  // callout 图标：与阅读视图 .callout-icon 同款（圆形 accent 底 + 白色短横）
  '.cm-md-callout-icon': {
    display: 'inline-block',
    width: '16px',
    height: '16px',
    borderRadius: '50%',
    background: 'var(--callout-accent, var(--color-primary))',
    marginRight: '6px',
    verticalAlign: '-3px'
  },
  '.cm-md-callout-icon::before': {
    content: "''",
    display: 'block',
    width: '8px',
    height: '2px',
    background: '#fff',
    borderRadius: '2px',
    margin: '7px auto'
  },
  ...buildCalloutRules(),
  // ---- 表格：与 .markdown-body table / th / td 逐一对应 ----
  '.cm-md-table': {
    width: '100%',
    borderCollapse: 'collapse',
    borderRadius: '10px',
    overflow: 'hidden',
    fontSize: 'calc(14px * var(--editor-zoom, 1))',
    boxShadow: 'var(--shadow-xs)',
    // 表格是块级 widget，margin 不进 offsetHeight；留白放到外层包裹元素上
    margin: '0',
    color: 'var(--color-text-primary)'
  },
  '.cm-md-table-wrap': {
    display: 'block',
    padding: 'calc(8px * var(--editor-zoom, 1)) 0'
  },
  '.cm-md-table th, .cm-md-table td': {
    padding: '8px 12px',
    border: '1px solid var(--color-border-light)',
    borderTop: 'none',
    borderLeft: 'none'
  },
  '.cm-md-table th': {
    background: 'var(--color-bg-secondary)',
    fontWeight: '600',
    textAlign: 'left',
    color: 'var(--color-text-primary)'
  },
  '.cm-md-table td': { color: 'var(--color-text-body)' },
  '.cm-md-table tr:last-child td': { borderBottom: 'none' },
  '.cm-md-table th:last-child, .cm-md-table td:last-child': { borderRight: 'none' },
  // 光标在表格内时的源码态：等宽 + 表头底色，列结构仍然可见
  '.cm-line.cm-md-table-row': {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.92em'
  },
  '.cm-line.cm-md-table-header': { fontWeight: '600', background: 'var(--color-bg-secondary)' },
  // ---- 代码块：逐行拼成一个盒子，视觉等同 pre.code-block ----
  '.cm-line.cm-md-code-line': {
    fontFamily: 'var(--font-mono)',
    fontSize: 'calc(13px * var(--editor-zoom, 1))',
    lineHeight: '1.6',
    background: 'var(--color-bg-secondary)',
    borderLeft: '1px solid var(--color-border-light)',
    borderRight: '1px solid var(--color-border-light)',
    paddingLeft: '16px',
    paddingRight: '16px'
  },
  '.cm-line.cm-md-code-first': {
    position: 'relative',
    borderTop: '1px solid var(--color-border-light)',
    borderTopLeftRadius: '10px',
    borderTopRightRadius: '10px',
    // 顶部留出工具栏：左侧语言角标、右侧复制按钮（与阅读视图 pre.code-block 一致）
    paddingTop: '30px'
  },
  '.cm-line.cm-md-code-last': {
    borderBottom: '1px solid var(--color-border-light)',
    borderBottomLeftRadius: '10px',
    borderBottomRightRadius: '10px',
    paddingBottom: '14px'
  },
  // 语言角标：与 .markdown-body pre.code-block::before 完全同款（靠左，右侧留给复制按钮）
  '.cm-line.cm-md-code-first::before': {
    content: 'attr(data-code-lang)',
    position: 'absolute',
    top: '9px',
    left: '12px',
    right: 'auto',
    fontSize: '10px',
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: 'var(--color-text-tertiary)',
    fontFamily: 'var(--font-mono)'
  },
  // 光标在块内时围栏行本身就显示 ```lang，角标再显示一次就成了重复信息
  '.cm-line.cm-md-code-first.cm-md-code-editing::before': { content: 'none' },
  '.cm-line.cm-md-code-fence': { fontFamily: 'var(--font-mono)', fontSize: '0.9em' },
  '.cm-md-code-lang': { color: 'var(--color-text-tertiary)', fontStyle: 'italic' },
  // 被隐藏的闭合围栏：整行塌成 0 高，不再在代码盒底部留一条灰带
  '.cm-line.cm-line-hidden-fence': {
    height: '0',
    lineHeight: '0',
    padding: '0',
    border: '0',
    background: 'transparent',
    overflow: 'hidden'
  },
  '.cm-line.cm-md-raw-block': { fontFamily: 'var(--font-mono)', fontSize: '0.9em' },
  // 注：`.cm-md-frontmatter-fence` 已随 buildForLine 里那段 frontmatter 分支一起移除 ——
  // frontmatter 整段现在由 collectFrontmatterLines 负责，统一走 .cm-md-raw-block。
  // 与 .markdown-body hr 同款：1px 实色条。
  // 上下留白必须算进元素自身高度（height），不能用 margin —— 见标题处的说明。
  '.cm-md-hr': {
    border: 'none',
    height: 'calc(20px * var(--editor-zoom, 1))',
    margin: '0',
    background:
      'linear-gradient(to bottom, transparent calc(50% - 0.5px), var(--color-border) calc(50% - 0.5px), var(--color-border) calc(50% + 0.5px), transparent calc(50% + 0.5px))'
  },
  // ---- 嵌入 / 图片 ----
  '.cm-md-embed': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '2px 8px',
    borderRadius: '6px',
    background: 'var(--color-bg-tertiary)',
    border: '1px solid var(--color-border-light)',
    fontSize: '0.9em',
    color: 'var(--color-text-secondary)'
  },
  '.cm-md-image-wrap': { display: 'inline-block', maxWidth: '100%' },
  '.cm-md-image': {
    maxWidth: '100%',
    borderRadius: '10px',
    boxShadow: 'var(--shadow-sm)',
    verticalAlign: 'middle'
  },
  '.cm-md-image-fallback': { color: 'var(--color-text-tertiary)', fontSize: '0.9em' }
}, { dark: false })

/**
 * 深色下的少量差异项（阅读视图用 [data-theme='dark'] 覆盖同一批属性）。
 *
 * ⚠️ CodeMirror 挂载 style module 时传的是
 *    `StyleModule.mount(root, styleModules.concat(baseTheme).reverse())`
 *    —— 数组会被**反转**后再写进样式表（见 @codemirror/view dist 第 8308 行），
 *    所以「想让它生效的覆盖」必须放在数组**更前面**，而不是后面。
 */
const mdDecorationsDarkTheme = EditorView.theme({
  '.cm-md-inline-code': { color: 'var(--color-primary-light)' }
}, { dark: true })

function safeTag(tagExpr) {
  try {
    const result = typeof tagExpr === 'function' ? tagExpr() : tagExpr
    if (result === undefined || result === null) return null
    return result
  } catch (e) {
    return null
  }
}

function buildHighlightStyle(specs) {
  const valid = []
  for (const spec of specs) {
    const tag = safeTag(spec.tag)
    if (tag) {
      valid.push({ ...spec, tag })
    }
  }
  if (valid.length === 0) {
    return HighlightStyle.define([{ tag: t.comment, color: '#888' }])
  }
  return HighlightStyle.define(valid)
}

const LIGHT_HIGHLIGHT_SPECS = [
  { tag: () => t.heading1, color: '#202124', fontWeight: '700', fontSize: '2em' },
  { tag: () => t.heading2, color: '#202124', fontWeight: '700', fontSize: '1.5em' },
  { tag: () => t.heading3, color: '#202124', fontWeight: '600', fontSize: '1.25em' },
  { tag: () => t.heading4, color: '#202124', fontWeight: '600' },
  { tag: () => t.heading5, color: '#202124', fontWeight: '600' },
  { tag: () => t.heading6, color: '#202124', fontWeight: '600' },
  { tag: () => t.strong, fontWeight: '700' },
  { tag: () => t.emphasis, fontStyle: 'italic' },
  { tag: () => t.strikethrough, textDecoration: 'line-through' },
  { tag: () => t.link, color: '#4a90d9', textDecoration: 'underline' },
  { tag: () => t.url, color: '#4a90d9' },
  { tag: () => t.monospace, color: '#ea4335', fontFamily: 'var(--font-mono)' },
  { tag: () => t.codeBlock, color: '#3c4043', fontFamily: 'var(--font-mono)' },
  { tag: () => t.processingInstruction, color: '#5f6368' },
  { tag: () => t.comment, color: '#80868b', fontStyle: 'italic' },
  { tag: () => t.keyword, color: '#a142f4' },
  { tag: () => t.atom, color: '#e53935' },
  { tag: () => t.number, color: '#fbbc04' },
  { tag: () => t.string, color: '#34a853' },
  { tag: () => t.variableName, color: '#4a90d9' },
  { tag: () => t.typeName, color: '#e53935' },
  { tag: () => t.definition && t.definition(t.variableName), color: '#4a90d9' },
  { tag: () => t.bool, color: '#e53935' },
  { tag: () => t.invalid, color: '#ea4335' },
  { tag: () => t.meta, color: '#5f6368' },
  { tag: () => t.documentMeta, color: '#5f6368', fontWeight: '600' },
  { tag: () => t.list, color: '#4a90d9' },
  { tag: () => t.quote, color: '#5f6368', fontStyle: 'italic' },
  { tag: () => t.inserted, color: '#34a853' },
  { tag: () => t.deleted, color: '#ea4335' },
  { tag: () => t.changed, color: '#fbbc04' },
  { tag: () => t.labelName, color: '#a142f4' },
  { tag: () => t.name, color: '#4a90d9' },
  { tag: () => t.contentSeparator, color: '#dadce0' },
  { tag: () => t.macroName, color: '#a142f4' }
]

const DARK_HIGHLIGHT_SPECS = [
  { tag: () => t.heading1, color: '#e8eaed', fontWeight: '700', fontSize: '2em' },
  { tag: () => t.heading2, color: '#e8eaed', fontWeight: '700', fontSize: '1.5em' },
  { tag: () => t.heading3, color: '#e8eaed', fontWeight: '600', fontSize: '1.25em' },
  { tag: () => t.heading4, color: '#e8eaed', fontWeight: '600' },
  { tag: () => t.heading5, color: '#e8eaed', fontWeight: '600' },
  { tag: () => t.heading6, color: '#e8eaed', fontWeight: '600' },
  { tag: () => t.strong, fontWeight: '700' },
  { tag: () => t.emphasis, fontStyle: 'italic' },
  { tag: () => t.strikethrough, textDecoration: 'line-through' },
  { tag: () => t.link, color: '#8ab4f8', textDecoration: 'underline' },
  { tag: () => t.url, color: '#8ab4f8' },
  { tag: () => t.monospace, color: '#f28b82', fontFamily: 'var(--font-mono)' },
  { tag: () => t.codeBlock, color: '#bdc1c6', fontFamily: 'var(--font-mono)' },
  { tag: () => t.processingInstruction, color: '#9aa0a6' },
  { tag: () => t.comment, color: '#80868b', fontStyle: 'italic' },
  { tag: () => t.keyword, color: '#c58af9' },
  { tag: () => t.atom, color: '#f28b82' },
  { tag: () => t.number, color: '#fdd663' },
  { tag: () => t.string, color: '#81c995' },
  { tag: () => t.variableName, color: '#8ab4f8' },
  { tag: () => t.typeName, color: '#f28b82' },
  { tag: () => t.definition && t.definition(t.variableName), color: '#8ab4f8' },
  { tag: () => t.bool, color: '#f28b82' },
  { tag: () => t.invalid, color: '#f28b82' },
  { tag: () => t.meta, color: '#9aa0a6' },
  { tag: () => t.documentMeta, color: '#9aa0a6', fontWeight: '600' },
  { tag: () => t.list, color: '#8ab4f8' },
  { tag: () => t.quote, color: '#9aa0a6', fontStyle: 'italic' },
  { tag: () => t.inserted, color: '#81c995' },
  { tag: () => t.deleted, color: '#f28b82' },
  { tag: () => t.changed, color: '#fdd663' },
  { tag: () => t.labelName, color: '#c58af9' },
  { tag: () => t.name, color: '#8ab4f8' },
  { tag: () => t.contentSeparator, color: '#3c4043' },
  { tag: () => t.macroName, color: '#c58af9' }
]

/**
 * 实时预览里，Markdown 结构本身由装饰层（Decoration + CSS 类）负责呈现，
 * 语法高亮不该再插一层：否则同一段文字会被上两次色、两次字号。
 *
 * 历史表现（都是这一条引起的，改之前先看这里）：
 *   - `t.heading1` 的 2em 叠在 `.cm-md-h1` 的 1.86em 上 → H1 实际放大到 3.7em；
 *   - `t.list` 把整段列表文字染成链接蓝；
 *   - `t.monospace` 把行内代码染红，和阅读视图的主色 code 对不上；
 *   - `t.link` 再叠一层下划线，链接出现双线。
 *
 * 因此实时预览只保留**代码 token** 的高亮（关键字 / 字符串 / 数字…），
 * 结构类 tag 一律不参与。
 */
const MARKDOWN_STRUCTURE_TAGS = [
  t.heading1, t.heading2, t.heading3, t.heading4, t.heading5, t.heading6,
  t.strong, t.emphasis, t.strikethrough,
  t.link, t.url, t.monospace, t.codeBlock,
  t.list, t.quote, t.contentSeparator, t.processingInstruction
]

function buildLiveHighlightStyle (specs) {
  return buildHighlightStyle(specs.filter((spec) => {
    try {
      return !MARKDOWN_STRUCTURE_TAGS.includes(spec.tag())
    } catch {
      return true
    }
  }))
}

const lightHighlightStyle = buildHighlightStyle(LIGHT_HIGHLIGHT_SPECS)
const darkHighlightStyle = buildHighlightStyle(DARK_HIGHLIGHT_SPECS)
const lightLiveHighlightStyle = buildLiveHighlightStyle(LIGHT_HIGHLIGHT_SPECS)
const darkLiveHighlightStyle = buildLiveHighlightStyle(DARK_HIGHLIGHT_SPECS)

export function getEditorTheme(isDark, { livePreview = false } = {}) {
  const highlight = isDark
    ? (livePreview ? darkLiveHighlightStyle : darkHighlightStyle)
    : (livePreview ? lightLiveHighlightStyle : lightHighlightStyle)
  const base = isDark
    ? [darkTheme, syntaxHighlighting(highlight)]
    : [lightTheme, syntaxHighlighting(highlight)]
  // 注意顺序：styleModules 会被 reverse 后写入样式表（见 mdDecorationsDarkTheme 注释），
  // 因此深色覆盖必须排在 mdDecorationsTheme **之前**才能真正覆盖它。
  return isDark
    ? [...base, mdDecorationsDarkTheme, mdDecorationsTheme]
    : [...base, mdDecorationsTheme]
}
