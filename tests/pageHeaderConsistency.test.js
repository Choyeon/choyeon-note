// @vitest-environment node
/**
 * 页头一致性守卫。
 *
 * 为什么需要它：各页面头部是分别写的，历史上同一位置出现过 18px / 20px / 24px
 * 三种标题字号、52px / 56px 两种高度、px-6 / px-8 两种内边距，还有页面直接拿
 * `--color-bg` 当背景（桌面亚克力模式下它是 0.55 透明，会透出壁纸）。
 * 这些都不是渲染层能自动纠正的，只能靠约定 + 守卫。
 *
 * 约定（首页外壳统一标准）：
 *   - 头部容器：min-h-[52px] px-6 py-2.5 + acrylic-content
 *   - 页标题：text-[20px] font-semibold tracking-tight
 *
 * 例外：SearchView 的头部是一个搜索框（结构不同，不是页面标题栏），不参与本守卫；
 * CalendarView 的标题是日期区间而非页面名 —— 只要求 52px 高度与 acrylic-content。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const view = (name) => readFileSync(fileURLToPath(new URL(`../src/views/${name}.vue`, import.meta.url)), 'utf8')

const TITLE_PAGES = ['NotesListView', 'TagsView', 'TrashView', 'GraphView', 'VaultView', 'SettingsView']
const HEIGHT_ONLY_PAGES = ['CalendarView']

describe('页头规范', () => {
  it.each(TITLE_PAGES)('%s 使用统一的头部容器与标题字号', (name) => {
    const source = view(name)
    expect(source).toContain('min-h-[52px] px-6 py-2.5')
    expect(source).toContain('text-[20px] font-semibold')
    expect(source).toMatch(/acrylic-content/)
  })

  it.each(HEIGHT_ONLY_PAGES)('%s 至少保持 52px 高度与亚克力内容背景', (name) => {
    const source = view(name)
    expect(source).toContain('min-h-[52px]')
    expect(source).toMatch(/acrylic-content/)
  })

  it('没有页面再用 24px 粗体的页标题', () => {
    for (const name of TITLE_PAGES) {
      expect(view(name)).not.toMatch(/text-2xl font-bold[^>]*>\s*(全部笔记|标签|最近删除|知识图谱|密码本|设置)/)
    }
  })

  it('页头不再直接拿 --color-bg 当背景', () => {
    // .electron-mode 下 --color-bg 是 rgba(...,.55)，会透出壁纸；
    // 页头必须走 .acrylic-content（--content-bg 0.93 + 模糊）。
    for (const name of [...TITLE_PAGES, ...HEIGHT_ONLY_PAGES]) {
      expect(view(name)).not.toMatch(/note-list-header\s*\{[^}]*background:\s*var\(--color-bg\)/)
    }
  })
})
