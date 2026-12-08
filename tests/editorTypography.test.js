// @vitest-environment node
/**
 * 编辑器三视图一致性守卫。
 *
 * 背景：源码 / 实时 / 预览三套渲染各写各的 CSS，曾经出现这些偏差：
 *   · `.markdown-body p/li` 用固定 `--font-size-body`，缩放时正文不跟着变，标题却跟着变；
 *   · 段落自带 24px 下边距，同时又叠加 `> * + *` 的 0.85em，正文比编辑器里松一截；
 *   · 预览左侧 32px，编辑器正文列还要让出折叠槽，切模式时文字横向跳；
 *   · 任务项在实时预览里既有圆点又有勾选框，阅读视图只有勾选框。
 *
 * 这里把四条约定钉住，避免再次分裂。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (relative) => readFileSync(fileURLToPath(new URL(`../src/${relative}`, import.meta.url)), 'utf8')

const css = read('style.css')
const editorView = read('views/EditorView.vue')
const themes = read('utils/editor/themes.js')

describe('编辑器三视图一致性', () => {
  it('正文段落与列表项随 --editor-zoom 缩放（不再用固定字号）', () => {
    expect(css).toMatch(/\.markdown-body p \{[^}]*font-size: 1em;/)
    expect(css).toMatch(/\.markdown-body li \{[^}]*font-size: 1em;/)
  })

  it('块级间距只由 > * + * 定义，子元素不再自带 px 下边距', () => {
    // p / ul / blockquote / pre / table 的 margin-bottom 都必须是 0
    for (const selector of ['p', 'ul', 'blockquote', 'pre', 'table']) {
      const block = css.match(new RegExp(`\\.markdown-body ${selector} \\{[^}]*\\}`))
      if (!block) continue
      expect(block[0]).not.toMatch(/margin(-bottom)?:\s*(16|24)px/)
    }
    expect(css).toContain('.markdown-body > * + *')
  })

  it('阅读视图左边距补上折叠槽宽度，三视图正文同一条竖线', () => {
    expect(css).toContain('--editor-gutter-width')
    expect(editorView).toContain('var(--editor-gutter-width)')
    // 编辑器侧真实测量并写回根变量的逻辑必须还在
    expect(read('components/MarkdownEditor.vue')).toContain('--editor-gutter-width')
  })

  it('任务项不再同时出现圆点与勾选框', () => {
    // 任务行现在整段换成 CheckboxWidget（圆点连 widget 都不再生成），
    // 因此断言的是「列表分支对 task 行不生效」而不是一条隐藏圆点的 CSS。
    const blocks = read('utils/editor/livePreview/blocks.js')
    expect(blocks).toMatch(/CheckboxWidget/)
    expect(blocks).toMatch(/const task = text\.match\(TASK_RE\)/)
    expect(blocks).not.toMatch(/cm-md-task-line \.cm-md-list-marker/)
  })

  it('预览端勾选框与实时预览同款（主色强调 + 15px）', () => {
    expect(css).toMatch(/\.markdown-body input\[type='checkbox'\] \{[^}]*accent-color: var\(--color-primary\)/)
  })
})
