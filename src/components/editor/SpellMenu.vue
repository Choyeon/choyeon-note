<template>
  <Teleport to="body">
    <Transition name="spell-pop">
      <div
        v-if="show"
        ref="menuRef"
        class="spell-menu"
        :style="menuStyle"
        @mousedown.stop.prevent
        @contextmenu.stop.prevent
      >
        <div class="spell-menu__head">
          <span class="spell-menu__word">{{ word }}</span>
          <button class="spell-menu__close" title="关闭 (Esc)" @click="emit('close')">
            <X class="w-3 h-3" />
          </button>
        </div>

        <div v-if="suggestions.length" class="spell-menu__section">
          <div class="spell-menu__label">建议</div>
          <button
            v-for="s in suggestions"
            :key="'s-' + s"
            class="spell-menu__item"
            @click="emit('replace', s)"
          >
            <CornerDownLeft class="w-3 h-3 opacity-50" />
            <span class="font-medium">{{ s }}</span>
          </button>
        </div>
        <div v-else class="spell-menu__empty">没有找到拼写建议</div>

        <div class="spell-menu__section">
          <button
            v-if="suggestions.length && occurrences > 1"
            class="spell-menu__item"
            @click="emit('replace-all', suggestions[0])"
          >
            <ReplaceAll class="w-3.5 h-3.5" />
            <span>全部替换为「{{ suggestions[0] }}」</span>
            <span class="spell-menu__hint">{{ occurrences }} 处</span>
          </button>
          <button class="spell-menu__item" @click="emit('add-dictionary', word)">
            <BookPlus class="w-3.5 h-3.5" />
            <span>加入词典</span>
            <span class="spell-menu__hint">永久视为正确</span>
          </button>
          <button class="spell-menu__item" @click="emit('ignore', word)">
            <EyeOff class="w-3.5 h-3.5" />
            <span>忽略</span>
            <span class="spell-menu__hint">全局不再提示</span>
          </button>
          <button class="spell-menu__item" @click="emit('copy', word)">
            <Copy class="w-3.5 h-3.5" />
            <span>复制单词</span>
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { X, BookPlus, EyeOff, Copy, CornerDownLeft, ReplaceAll } from 'lucide-vue-next'

const props = defineProps({
  show: { type: Boolean, default: false },
  /** 波浪线自身的屏幕矩形，由编辑器 spellRect() 提供 */
  rect: { type: Object, default: null },
  word: { type: String, default: '' },
  suggestions: { type: Array, default: () => [] },
  hasSelection: { type: Boolean, default: false },
  /** 该单词在文档中的出现次数，>1 时展示「全部替换」 */
  occurrences: { type: Number, default: 1 }
})

const emit = defineEmits(['close', 'replace', 'replace-all', 'ignore', 'ignore-all', 'add-dictionary', 'copy'])

const menuRef = ref(null)
const size = ref({ w: 232, h: 260 })
const viewport = ref({ w: window.innerWidth, h: window.innerHeight })
let measureFrame = null

/**
 * 菜单定位：锚点是波浪线矩形本身，因此无论文章滚动到哪里、字号多大、
 * 单词在不在折行处，菜单都紧贴单词下方；空间不够时翻到上方。
 * 视口边界做二次夹紧，保证菜单永远完整可见。
 */
const menuStyle = computed(() => {
  const r = props.rect
  if (!r) return { left: '-9999px', top: '-9999px', visibility: 'hidden' }

  const margin = 8
  const { w: vw, h: vh } = viewport.value
  const w = Math.min(232, Math.max(0, vw - margin * 2))
  const h = Math.min(size.value.h, Math.max(0, vh - margin * 2))

  let left = r.left
  if (left + w > vw - margin) left = vw - w - margin
  if (left < margin) left = margin

  let top = r.bottom + 6
  let placement = 'bottom'
  if (top + h > vh - margin) {
    const above = r.top - h - 6
    if (above > margin) {
      top = above
      placement = 'top'
    } else {
      top = Math.max(margin, vh - h - margin)
    }
  }

  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    width: `${w}px`,
    '--placement': placement
  }
})

function measure() {
  const el = menuRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width) size.value = { w: rect.width, h: rect.height }
}

function scheduleMeasure() {
  if (measureFrame !== null) cancelAnimationFrame(measureFrame)
  measureFrame = requestAnimationFrame(() => {
    measureFrame = null
    if (props.show) measure()
  })
}

watch(() => [props.show, props.word, props.suggestions, props.occurrences], async () => {
  if (!props.show) return
  await nextTick()
  if (props.show) scheduleMeasure()
}, { immediate: true })

function onKeyDown(e) {
  if (e.key === 'Escape') emit('close')
}

function onContextMenuOpen(event) {
  if (props.show && event.detail?.owner !== 'spell') emit('close')
}

// 关闭逻辑只认「点到菜单外」：不再使用定时器 + pinned 状态机，
// 因此连续点击不同波浪线时菜单始终能正常重新打开。
function onDocMouseDown(e) {
  if (!props.show) return
  if (menuRef.value && menuRef.value.contains(e.target)) return
  emit('close')
}

function onScrollOrResize(event) {
  if (!props.show) return
  if (event.type === 'resize') {
    viewport.value = { w: window.innerWidth, h: window.innerHeight }
    scheduleMeasure()
    return
  }
  if (menuRef.value?.contains(event.target)) return
  emit('close')
}

watch(() => props.show, (v) => {
  if (v) {
    viewport.value = { w: window.innerWidth, h: window.innerHeight }
    window.addEventListener('app:contextmenu-open', onContextMenuOpen)
    window.dispatchEvent(new CustomEvent('app:contextmenu-open', { detail: { owner: 'spell' } }))
    window.addEventListener('keydown', onKeyDown, true)
    // capture 阶段监听，确保比编辑器内部的 mousedown 先拿到事件
    document.addEventListener('mousedown', onDocMouseDown, true)
    window.addEventListener('resize', onScrollOrResize)
    window.addEventListener('scroll', onScrollOrResize, true)
  } else {
    teardown()
  }
}, { immediate: true })

function teardown() {
  if (measureFrame !== null) {
    cancelAnimationFrame(measureFrame)
    measureFrame = null
  }
  window.removeEventListener('app:contextmenu-open', onContextMenuOpen)
  window.removeEventListener('keydown', onKeyDown, true)
  document.removeEventListener('mousedown', onDocMouseDown, true)
  window.removeEventListener('resize', onScrollOrResize)
  window.removeEventListener('scroll', onScrollOrResize, true)
}

onBeforeUnmount(teardown)

defineExpose({ menuRef })
</script>

<style scoped>
.spell-menu {
  position: fixed;
  z-index: 10000;
  background: var(--menu-bg);
  border: 1px solid var(--color-border, rgba(0, 0, 0, 0.1));
  border-radius: 10px;
  box-shadow: var(--shadow-md);
  padding: 6px;
  max-width: calc(100vw - 16px);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  overscroll-behavior: none;
  font-size: 13px;
  color: var(--color-text-primary, #1f2328);
  user-select: none;
}

.spell-menu__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px 6px;
  border-bottom: 1px solid var(--color-border-light, rgba(0, 0, 0, 0.06));
  margin-bottom: 4px;
}

.spell-menu__word {
  font-family: var(--font-mono), Consolas, monospace;
  font-weight: 600;
  font-size: 13px;
  word-break: break-all;
  color: var(--state-error, #d1242f);
}

.spell-menu__close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  cursor: pointer;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.spell-menu__close:hover {
  background: var(--color-surface-hover);
  color: var(--color-text-primary);
}

.spell-menu__label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: normal;
  color: var(--color-text-tertiary);
  padding: 4px 8px 2px;
}

.spell-menu__section {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.spell-menu__item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  color: var(--color-text-primary);
  background: transparent;
  border: none;
  font-size: 13px;
}

.spell-menu__item:is(:hover, :focus-visible) {
  background: var(--color-surface-hover);
}

.spell-menu__item > span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.spell-menu__item svg {
  flex-shrink: 0;
}

.spell-menu__item .spell-menu__hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--color-text-tertiary);
  font-family: var(--font-body);
  flex-shrink: 0;
}

.spell-menu__empty {
  padding: 8px 10px;
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.spell-pop-enter-active,
.spell-pop-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.spell-pop-enter-from,
.spell-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
