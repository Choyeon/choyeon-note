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
