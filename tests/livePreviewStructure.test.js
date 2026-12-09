// @vitest-environment node
/**
 * 实时预览的结构性守卫。
 *
 * 这一层修的都是「渲染出来才发现」的问题，靠肉眼看每屏都能过，但一改就退：
 *   1. 语法高亮把 Markdown 结构再染一遍（列表变蓝、H1 叠成 3.7em、链接双下划线）；
 *   2. 标题/分隔线用 margin 做间距 —— CodeMirror 按 offsetHeight 建行高映射，
 *      margin 不计入高度，光标与滚动会逐行漂移；
 *   3. 空行在阅读视图不占位、在编辑器里占一整行，段落间距因此比预览松一大截；
 *   4. 列表缩进靠保留源码空格，宽度随字体变化，和阅读视图对不齐；
 *   5. 多行引用按行各自加背景，盒子被切成一格一格。
 *
 * 这里只钉「实现形态」，不测渲染像素；像素级由真机截图核对。
 */
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')

const themes = read('../src/utils/editor/themes.js')
const blocks = read('../src/utils/editor/livePreview/blocks.js')
const scan = read('../src/utils/editor/livePreview/scan.js')
const widgets = read('../src/utils/editor/livePreview/widgets.js')
const useEditor = read('../src/composables/useEditor.js')
const editorView = read('../src/views/EditorView.vue')
const css = read('../src/style.css')

const SRC_DIR = fileURLToPath(new URL('../src', import.meta.url))

function collectSources (dir = SRC_DIR) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) out.push(...collectSources(path))
    else if (/\.(js|vue|css)$/.test(entry.name)) out.push(path)
  }
  return out
}

describe('实时预览 · 语法高亮只负责代码', () => {
  it('实时预览使用独立的高亮表，剔除 Markdown 结构 tag', () => {
    expect(themes).toContain('MARKDOWN_STRUCTURE_TAGS')
    expect(themes).toContain('buildLiveHighlightStyle')
    // 结构类 tag 必须在剔除名单里
    for (const tag of ['t.heading1', 't.list', 't.monospace', 't.link', 't.quote']) {
      expect(themes).toContain(tag)
    }
  })

  it('编辑器在切换实时预览时重配置主题 compartment', () => {
    expect(useEditor).toContain('getEditorTheme(isDark, { livePreview: livePreview.value })')
    expect(useEditor).toMatch(/watch\(livePreview[\s\S]*themeCompartment\.reconfigure/)
  })
})

describe('实时预览 · 垂直节奏用 padding', () => {
  it('标题不再用 margin 撑间距', () => {
    const heading = themes.slice(themes.indexOf(".cm-line.cm-md-h1'"), themes.indexOf(".cm-line.cm-md-h2'"))
    expect(heading).toContain('paddingTop')
    expect(heading).not.toContain('marginTop')
  })

  it('空行折叠成半行高', () => {
    expect(themes).toMatch(/\.cm-line\.cm-md-blank'?:?\s*\{[^}]*lineHeight: '0\.45'/)
    expect(blocks).toContain('cm-md-blank')
  })

  it('分隔线的高度由自身 height 承担，不靠 margin', () => {
    const hr = themes.slice(themes.indexOf(".cm-md-hr'"), themes.indexOf('// ---- 嵌入'))
    expect(hr).toContain('height:')
    expect(hr).toContain("margin: '0'")
  })
})

describe('实时预览 · 列表与任务', () => {
  it('缩进按层级写进 inline padding，不再保留源码空格', () => {
    expect(blocks).toContain('blockIndent(level)')
    expect(blocks).toContain('attributes: { style: `padding-left:')
    // 缩进 + 标记一起被替换掉：range 从行首开始
    expect(blocks).toMatch(/\.range\(from, markerEnd\)/)
  })

  it('有序列表保留原始分隔符', () => {
    expect(blocks).toContain("endsWith(')')")
    expect(widgets).toContain('this.delimiter')
  })

  it('任务项整段换成复选框，不再生成圆点', () => {
    expect(blocks).toMatch(/const task = text\.match\(TASK_RE\)[\s\S]*CheckboxWidget[\s\S]*\.range\(from, boxEnd\)/)
    expect(blocks).not.toContain("new ListBulletWidget('bullet', 0)")
  })

  it('有序任务也能点击切换（正则覆盖 1. / 1)）', () => {
    expect(widgets).toMatch(/\[-\*\+\]\|\\d\{1,9\}\[\.\)\]/)
  })
})

describe('实时预览 · 引用与 callout', () => {
  it('引用分块扫描存在并被装饰层使用', () => {
    expect(scan).toContain('collectQuoteBlocks')
    const index = read('../src/utils/editor/livePreview/index.js')
    expect(index).toContain('quoteByLine')
    expect(index).toMatch(/buildForLine\([\s\S]*quoteByLine\.get/)
  })

  it('引用整块拼盒子：首末行各负责上下留白与圆角', () => {
    expect(themes).toContain(".cm-line.cm-md-quote-line.cm-md-quote-first'")
    expect(themes).toContain(".cm-line.cm-md-quote-line.cm-md-quote-last'")
    expect(themes).toContain("borderLeft: '3px solid var(--color-primary)'")
  })

  it('callout 头行隐藏 `[!type]`，替换成图标 + 默认标题', () => {
    expect(blocks).toContain('CalloutHeadWidget')
    // 替换必须从行首开始，否则会残留 `>` 符号
    expect(blocks).toMatch(/new CalloutHeadWidget\([\s\S]*?\)\.range\(from, markerEnd\)/)
    expect(widgets).toContain('cm-md-callout-icon')
    expect(themes).toContain('.cm-md-callout-icon')
  })
})

describe('实时预览 · 代码块与表格', () => {
  it('光标在代码块内时隐藏语言角标（围栏本身已显示语言）', () => {
    expect(blocks).toContain('cm-md-code-editing')
    expect(themes).toContain('.cm-line.cm-md-code-first.cm-md-code-editing::before')
  })

  it('表格留白放在包裹层，避免 widget margin 不计入行高', () => {
    expect(widgets).toContain('cm-md-table-wrap')
    expect(themes).toContain('.cm-md-table-wrap')
    expect(themes).toMatch(/\.cm-md-table'?:?\s*\{[^}]*margin: '0'/)
  })
})

describe('阅读视图对齐', () => {
  it('补回被 preflight 清掉的列表符号，任务项排除', () => {
    expect(css).toMatch(/\.markdown-body ul \{ list-style: disc; \}/)
    expect(css).toMatch(/\.markdown-body ol \{ list-style: decimal; \}/)
    expect(css).toMatch(/li:has\(> input\[type='checkbox'\]\) \{ list-style: none; \}/)
  })

  it('引用统一成主色左侧强调条（不再有第二条覆盖规则）', () => {
    expect(css).toMatch(/\.markdown-body blockquote \{[^}]*border-left: 3px solid var\(--color-primary\)/)
  })
})

describe('不再出现竞品名称', () => {
  it('src 下（词典词表除外）不出现 Obsidian 字样', () => {
    const files = collectSources()
    const offenders = []
    for (const file of files) {
      if (file.endsWith('dictionary.js')) continue
      if (/obsidian/i.test(readFileSync(file, 'utf8'))) offenders.push(file.replace(SRC_DIR, 'src'))
    }
    expect(offenders).toEqual([])
  })

  it('编辑器模式标题不带风格后缀', () => {
    expect(editorView).toContain('title="实时预览模式"')
    expect(editorView).not.toMatch(/实时预览模式（/)
  })
})

describe('实时预览 · 光标行保留块级样式（选择不再位移）', () => {
  const index = read('../src/utils/editor/livePreview/index.js')

  it('活动行只看光标（selection.head），不看整段选区', () => {
    // 拖选跨过标题/列表时，整段选区若都被当成「编辑行」，字号与缩进会集体消失
    expect(scan).toMatch(/export function collectCursorLines[\s\S]*?range\.head/)
    expect(scan).not.toMatch(/range\.from\.\.\.|lineAt\(range\.to\)/)
    expect(index).toContain('collectCursorLines')
  })

  it('标题 / 列表 / 引用 / callout 的行装饰先于「编辑态 return」', () => {
    const heading = blocks.slice(blocks.indexOf('const heading = text.match'), blocks.indexOf('// --- 任务项'))
    expect(heading.indexOf('Decoration.line({ class: `cm-md-heading')).toBeGreaterThan(-1)
    expect(heading.indexOf('if (editing) return')).toBeGreaterThan(
      heading.indexOf('Decoration.line({ class: `cm-md-heading')
    )
    const list = blocks.slice(blocks.indexOf('const list = text.match'), blocks.indexOf('// --- callout'))
    expect(list.indexOf('cm-md-list-line')).toBeGreaterThan(-1)
    expect(list.indexOf('if (editing) return')).toBeGreaterThan(list.indexOf('cm-md-list-line'))
    const quote = blocks.slice(blocks.indexOf('const quote = text.match'))
    expect(quote.indexOf('cm-md-quote-line')).toBeGreaterThan(-1)
    expect(quote.indexOf('if (editing) return')).toBeGreaterThan(quote.indexOf('cm-md-quote-line'))
  })

  it('空行只在光标真正落上去时恢复满高', () => {
    expect(blocks).toMatch(/if \(!text\.trim\(\)\) \{\s*if \(!editing\) decos\.push/)
  })
})

describe('代码块复制 · 两种模式同一套按钮', () => {
  const copyUtil = read('../src/utils/codeBlockCopy.js')
  const reading = read('../src/utils/editor/livePreview/widgets.js')

  it('阅读视图渲染后补按钮，并走容器事件委托', () => {
    expect(copyUtil).toContain('enhanceCodeBlocks')
    expect(copyUtil).toContain('handleCodeBlockCopyClick')
    expect(editorView).toContain('enhanceCodeBlocks')
    expect(editorView).toContain('handleCodeBlockCopyClick')
  })

  it('实时预览用 CodeCopyWidget 复刻同一个按钮', () => {
    expect(reading).toContain('class CodeCopyWidget')
    expect(reading).toContain('copyCodeText')
    expect(blocks).toContain('new CodeCopyWidget')
  })

  it('按钮外观由全局 .code-copy-btn 定义，语言角标让到左上角', () => {
    expect(css).toContain('.code-copy-btn')
    const pre = css.slice(css.indexOf('.markdown-body pre.code-block {'), css.indexOf('.markdown-body pre.code-block code.hljs'))
    expect(pre).toContain('padding: 30px 16px 14px')
    const badge = css.slice(css.indexOf('.markdown-body pre.code-block::before'), css.indexOf('.code-copy-btn {'))
    expect(badge).toContain('left: 12px')
    expect(themes).toContain('paddingTop: \'30px\'')
  })
})

describe('代码块 · 长行自动换行，不出现横向滚动条', () => {
  it('阅读视图的 pre 改为折行且不再横向滚动', () => {
    const pre = css.slice(
      css.indexOf('.markdown-body pre.code-block {'),
      css.indexOf('.markdown-body pre.code-block::before')
    )
    expect(pre).toContain('white-space: pre-wrap')
    expect(pre).toContain('overflow-wrap: anywhere')
    expect(pre).not.toContain('overflow: auto')
    expect(pre).not.toContain('overflow-x: auto')
    // 裸 pre 也不能横向滚动
    const base = css.slice(css.indexOf('.markdown-body pre {'), css.indexOf("[data-theme='dark'] .markdown-body pre {"))
    expect(base).toContain('white-space: pre-wrap')
    expect(base).not.toContain('overflow-x: auto')
  })

  it('实时预览隐藏闭合围栏后整行塌成 0 高，盒底不再留灰带', () => {
    expect(blocks).toContain('cm-line-hidden-fence')
    expect(blocks).toContain('lastVisible')
    expect(themes).toContain("'.cm-line.cm-line-hidden-fence'")
    expect(themes).toMatch(/cm-line-hidden-fence[\s\S]{0,120}height: '0'/)
  })
})
