<template>
  <div
    class="folder-node group relative"
    :data-folder-path="folder.path"
    :data-depth="depth"
  >
    <!-- =============== Folder Row =============== -->
    <div
      class="folder-row flex items-center gap-1.5 h-8 pr-1 rounded-md cursor-pointer transition-colors duration-150 ease-out relative"
      :class="{
        'is-selected': isSelected,
        'is-drop-target': dropState.kind === 'folder' && dropState.path === folder.path
      }"
      :style="{ paddingLeft: `${indentPx}px` }"
      role="button"
      :aria-expanded="hasChildren ? isExpanded : undefined"
      :aria-current="isSelected ? 'location' : undefined"
      draggable="true"
      tabindex="0"
      @keydown.enter.prevent="onFolderClick"
      @keydown.space.prevent="onFolderClick"
      @click.stop="onFolderClick"
      @dblclick.stop="startRename(folder.path, 'folder')"
      @contextmenu="openContextMenu($event, 'folder', folder.path)"
      @dragstart="onFolderDragStart($event)"
      @dragover.prevent="onDragOver($event, 'folder')"
      @dragleave="onDragLeave"
      @drop.prevent.stop="onDrop($event, 'folder', folder.path)"
      @dragend="onDragEnd"
    >
      <!-- 垂直缩进线 -->
      <template v-for="i in depth" :key="'vl'+i">
        <span
          class="indent-line"
          :style="{ left: `${i * 16 + 4}px` }"
        ></span>
      </template>

      <!-- 折叠箭头：空目录不显示箭头，但保留同宽占位，
           否则同一层的文件夹名会一个左一个右、竖向对不齐。 -->
      <span
        class="chevron flex items-center justify-center rounded transition-all duration-200 shrink-0"
        :class="{ 'is-open': isExpanded, 'is-empty': !hasChildren }"
        @click.stop="toggleOnly"
      >
        <ChevronRight
          v-if="hasChildren"
          class="w-3 h-3"
          :style="{ color: 'var(--color-text-tertiary)' }"
        />
      </span>

      <component
        :is="isExpanded && hasChildren ? FolderOpen : Folder"
        class="w-4 h-4 shrink-0 transition-colors"
        :style="{ color: isSelected ? 'var(--color-primary)' : 'var(--color-text-tertiary)' }"
      />

      <span
        v-if="!editing.active || editing.target !== folder.path"
        class="text-[13px] flex-1 whitespace-nowrap overflow-hidden text-ellipsis transition-colors select-none"
        :style="{
          color: isSelected ? 'var(--color-primary)' : 'var(--color-text-primary)',
          fontWeight: isSelected ? '600' : '500'
        }"
      >{{ folder.name }}</span>
      <input
        v-else
        ref="renameInputRef"
        v-model="editing.value"
        type="text"
        class="text-[13px] flex-1 rounded px-1.5 py-0.5 outline-none bg-transparent"
        :style="{
          color: 'var(--color-text-primary)',
          border: '1px solid var(--color-primary)',
          boxShadow: '0 0 0 3px var(--color-primary-ring)'
        }"
        @keydown.enter.prevent="commitRename"
        @keydown.escape.prevent="cancelRename"
        @blur="commitRename"
        @click.stop
        @mousedown.stop
      />

      <!-- 计数始终用三级文字色：选中态已由底色 + 主色标题表达，
           再把计数也染成主色会让整行变成一块蓝，层级反而更糊。 -->
      <span
        class="text-[11px] tabular-nums shrink-0"
        :style="{ color: 'var(--color-text-tertiary)' }"
      >{{ totalNoteCount }}</span>

      <!-- Hover Actions -->
      <span class="row-actions flex items-center gap-0.5 ml-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <!-- 与 Sidebar .tree-note 里的行内操作按钮同一条规则：
             父级 .folder-row 整行是 draggable="true"（拖文件夹改层级要用），
             按钮不阻断拖拽的话，按住这颗 20px 的按钮手一抖就会变成「拖整行」，
             触发行上的 @dragstart 把文件夹拖走，而本该执行的点击动作不会发生。 -->
        <button
          class="w-5 h-5 rounded flex items-center justify-center hover:bg-[var(--color-surface-hover)]"
          title="在文件夹内新建笔记"
          draggable="false"
          @click.stop="createNoteInFolder(folder.path)"
          @dragstart.stop.prevent
        >
          <Plus class="w-3 h-3" :style="{ color: 'var(--color-text-tertiary)' }" />
        </button>
        <button
          class="w-5 h-5 rounded flex items-center justify-center hover:bg-[var(--color-surface-hover)]"
          title="新建子文件夹"
          draggable="false"
          @click.stop="createSubfolder(folder.path)"
          @dragstart.stop.prevent
        >
          <FolderPlus class="w-3 h-3" :style="{ color: 'var(--color-text-tertiary)' }" />
        </button>
      </span>

      <!-- DnD 插入指示器 -->
      <span
        v-if="dropState.kind === 'before' && dropState.path === folder.path && dropState.parentPath === parentPath"
        class="drop-indicator drop-indicator--before"
      ></span>
      <span
        v-if="dropState.kind === 'after' && dropState.path === folder.path && dropState.parentPath === parentPath"
        class="drop-indicator drop-indicator--after"
      ></span>
    </div>

    <!-- =============== Children (expand/collapse with height animation) =============== -->
    <Transition name="folder-expand">
      <div v-show="isExpanded" class="folder-children overflow-hidden">
        <!-- Child notes -->
        <template v-for="note in folderNotes" :key="note.id">
          <div
            class="note-row flex items-center gap-1.5 h-8 pr-1 rounded-md cursor-pointer transition-colors duration-150 relative"
            :class="{
              'is-selected': currentNoteId === note.id,
              'is-drop-target': dropState.kind === 'note' && dropState.path === note.id
            }"
            :style="{ paddingLeft: `${indentPx + 40}px` }"
            role="button"
            :aria-current="currentNoteId === note.id ? 'page' : undefined"
            draggable="true"
            tabindex="0"
            @keydown.enter.prevent="$emit('open-note', note.id)"
            @keydown.space.prevent="$emit('open-note', note.id)"
            @click.stop="$emit('open-note', note.id)"
            @dblclick.stop="startRename(note.id, 'note')"
            @contextmenu="openContextMenu($event, 'note', note.id)"
            @dragstart="onNoteDragStart($event, note)"
            @dragover.prevent="onDragOver($event, 'note', note.id)"
            @dragleave="onDragLeave"
            @drop.prevent.stop="onDrop($event, 'note', note.id)"
            @dragend="onDragEnd"
          >
            <!-- 缩进参考线：笔记是叶子节点，层级比所在文件夹深一级，
                 所以画 depth+2 条，和下一层文件夹行（i ≤ depth+2）对齐。 -->
            <template v-for="i in (depth + 2)" :key="'vnl'+i">
              <span
                class="indent-line"
                :style="{ left: `${i * 16 + 4}px` }"
              ></span>
            </template>

            <FileText
              class="w-3.5 h-3.5 shrink-0 transition-colors"
              :style="{ color: currentNoteId === note.id ? 'var(--color-primary)' : 'var(--color-text-tertiary)' }"
            />
            <span
              v-if="!(editing.active && editing.target === note.id)"
              class="text-[13px] flex-1 whitespace-nowrap overflow-hidden text-ellipsis transition-colors select-none"
              :style="{
                color: currentNoteId === note.id ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                fontWeight: currentNoteId === note.id ? '500' : '400'
              }"
            >{{ note.title }}</span>
            <input
              v-else
              ref="renameInputRef"
              v-model="editing.value"
              type="text"
              class="text-[13px] flex-1 rounded px-1.5 py-0.5 outline-none bg-transparent"
              :style="{
                color: 'var(--color-text-primary)',
                border: '1px solid var(--color-primary)',
                boxShadow: '0 0 0 3px var(--color-primary-ring)'
              }"
              @keydown.enter.prevent="commitRename"
              @keydown.escape.prevent="cancelRename"
              @blur="commitRename"
              @click.stop
              @mousedown.stop
            />

            <span
              v-if="dropState.kind === 'before' && dropState.path === note.id"
              class="drop-indicator drop-indicator--before"
            ></span>
            <span
              v-if="dropState.kind === 'after' && dropState.path === note.id"
              class="drop-indicator drop-indicator--after"
            ></span>
          </div>
        </template>

        <!-- Child folders -->
        <FolderNode
          v-for="child in sortedChildren"
          :key="child.path"
          :folder="child"
          :depth="depth + 1"
          :parent-path="folder.path"
          :expanded-folders="expandedFolders"
          :selected-folder="selectedFolder"
          :notes="notes"
          :current-note-id="currentNoteId"
          @open-note="(id) => $emit('open-note', id)"
        />
      </div>
    </Transition>

    <PromptDialog
      v-if="dialog"
      :mode="dialog.mode"
      :title="dialog.title"
      :message="dialog.message"
      :placeholder="dialog.placeholder"
      :default-value="dialog.defaultValue"
      :danger="dialog.danger"
      :confirm-text="dialog.confirmText"
      @confirm="onDialogConfirm"
      @cancel="onDialogCancel"
    />
  </div>
</template>

<script setup>
import { computed, reactive, ref, nextTick, provide, inject, h, watch } from 'vue'
import {
  ChevronRight, Folder, FolderOpen, FileText, Plus, FolderPlus
} from 'lucide-vue-next'
import { useNoteStore } from '@/stores/note'
import { dndCtxKey, createDndCtx } from '@/composables/folderDnd.js'
import PromptDialog from './common/PromptDialog.vue'

const props = defineProps({
  folder: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  parentPath: { type: String, default: '' },
  expandedFolders: { type: Array, default: () => [] },
  selectedFolder: { type: String, default: '' },
  notes: { type: Array, default: () => [] },
  currentNoteId: { type: [String, null], default: null }
})

/**
 * 只保留 open-note 这一个纯事件型出口。
 * 其余动作（展开/选中/右键/拖放/新建/删除/重命名）统一走注入的 ctx.request 一条
 * 通道 —— 两边都发会让 Sidebar 处理两次：展开互相抵消、新建笔记变两篇。
 */
const emit = defineEmits(['open-note'])

// 注：dndCtxKey / createDndCtx 统一从 folderDnd 共享模块导入
//   这样 Sidebar 能用同一 key provide 真实回调，否则 FolderNode 顶层将退回 stub，
//   导致 ctx.request.move / createNote / onRenameComplete 全部空转。

// 顶层是 Sidebar 注入的 ctx；递归子节点复用
let ctx = inject(dndCtxKey, null)
if (!ctx) {
  ctx = createDndCtx()
  provide(dndCtxKey, ctx)
}

const dropState = ctx.dropState
const editing = ctx.editing
const renameInputRef = ctx.renameInputRef

const indentPx = computed(() => props.depth * 16 + 8)
const isExpanded = computed(() => props.expandedFolders.includes(props.folder.path))
/**
 * 文件夹行的高亮。
 *
 * 当前笔记就在这个目录里时**不再**给文件夹行上底色：否则「目录 + 笔记」两行同时
 * 被染成同一块色，反而看不出当前到底停在哪一篇。此时由笔记行单独表达位置，
 * 文件夹只靠展开态（⌄ / 打开图标）表明它是容器。
 */
const isSelected = computed(() => {
  if (props.selectedFolder !== props.folder.path) return false
  const active = props.notes.find(n => n.id === props.currentNoteId)
  return !active || active.folder !== props.folder.path
})
const folderNotes = computed(() => {
  const list = props.notes.filter(n => n.folder === props.folder.path)
  return [...list].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
})
const sortedChildren = computed(() => {
  const list = [...(props.folder.children || [])]
  return list.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
})
/**
 * 目录下（含所有子目录）的笔记总数。
 *
 * 之前显示的是 folderNotes.length —— 只算「直接躺在本层」的笔记，于是父目录明明
 * 有子目录、子目录里也有笔记，父行右侧却显示 0。侧边栏里这个数字是「里面有多少
 * 内容」的唯一提示，必须递归统计。
 */
const totalNoteCount = computed(() => {
  const self = props.folder.path
  const prefix = self + '/'
  return props.notes.filter(n => {
    const folder = n.folder || ''
    return folder === self || folder.startsWith(prefix)
  }).length
})
// 空文件夹不显示折叠箭头：箭头代表「这里能展开」，点了没反应最容易被当成 bug。
const hasChildren = computed(() => totalNoteCount.value > 0 || sortedChildren.value.length > 0)

function toggleOnly() {
  if (!hasChildren.value) return
  ctx.request.toggleFolder(props.folder.path)
}
/**
 * 单击文件夹行 = 选中 + 展开/折叠一次完成。
 *
 * 旧实现是「未选中时只选中、已选中才切换」，于是第一次点击行没有任何可见变化，
 * 只能靠右键菜单里的「打开文件夹」，或者先点一次选中、再点一次展开 ——
 * 文件树里点一下就该开，这是最基本的手感。
 * 双击重命名仍是两次 click，展开态会来回切换一次后回到原状，不影响结果。
 */
function onFolderClick() {
  ctx.request.selectFolder(props.folder.path)
  toggleOnly()
}

// ====== 右键菜单（冒泡给 Sidebar 统一渲染）======
function openContextMenu(e, kind, target) {
  // 重命名输入框应使用文本菜单，不能被所在文件行的菜单截走。
  if (e.target?.closest?.('input, textarea, [contenteditable="true"]')) return
  e.preventDefault()
  e.stopPropagation()
  const payload = {
    clientX: e.clientX,
    clientY: e.clientY,
    kind, // 'folder' | 'note'
    target, // folder.path | note.id
    name: kind === 'folder' ? props.folder.name : (props.notes.find(n => n.id === target)?.title || ''),
    sourceFolder: props.folder.path
  }
  ctx.request.contextMenu(payload)
}

// ====== 重命名 ======
function startRename(target, type) {
  editing.active = true
  editing.type = type
  editing.target = target
  if (type === 'folder') editing.value = props.folder.name
  else {
    const n = props.notes.find(x => x.id === target)
    editing.value = n ? n.title : ''
  }
  nextTick(() => {
    const el = renameInputRef && (Array.isArray(renameInputRef) ? renameInputRef[0] || renameInputRef.value : renameInputRef.value)
    const input = el || document.querySelector('.folder-node input:focus') || (typeof renameInputRef === 'object' && renameInputRef.value?.$el ? renameInputRef.value.$el : null)
    // Fallback: find nearest input
    const fallback = document.querySelector(`.folder-node[data-depth="${props.depth}"] input`)
    ;(fallback || input)?.focus?.()
    ;(fallback || input)?.select?.()
  })
}
function commitRename() {
  if (!editing.active) return
  const v = (editing.value || '').trim()
  if (v && v !== (editing.type === 'folder' ? props.folder.name : (props.notes.find(n => n.id === editing.target)?.title || ''))) {
    const payload = { type: editing.type, target: editing.target, value: v }
    ctx.onRenameComplete(payload)
  }
  cancelRename()
}
function cancelRename() {
  editing.active = false
  editing.type = ''
  editing.target = ''
  editing.value = ''
}

// ====== 动作 ======
const dialog = ref(null)

/**
 * 与 Sidebar 的 askDialog 保持相同契约：确认返回输入值，取消返回 null。
 * 不能把取消映射为空字符串，否则调用方无法区分取消和用户确认了空内容。
 */
function askDialog (options = {}) {
  return new Promise((resolve) => {
    dialog.value = { mode: 'confirm', danger: false, ...options, resolve }
  })
}

function onDialogConfirm (value) {
  dialog.value?.resolve?.(value)
  dialog.value = null
}

function onDialogCancel () {
  dialog.value?.resolve?.(null)
  dialog.value = null
}

function createNoteInFolder(folderPath) {
  const payload = { folder: folderPath }
  ctx.request.createNote(payload)
}
async function createSubfolder(folderPath) {
  const name = await askDialog({
    mode: 'prompt',
    title: '新建子文件夹名称',
    defaultValue: '新文件夹'
  })
  if (typeof name !== 'string') return

  const normalizedName = name.trim()
  if (!normalizedName) return

  const path = folderPath ? `${folderPath}/${normalizedName}` : normalizedName
  const payload = { path }
  ctx.request.createFolder(payload)
}

// ====== HTML5 DnD ======
function clearDropState() {
  dropState.kind = ''
  dropState.path = ''
  dropState.parentPath = ''
}
function onFolderDragStart(e) {
  try {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('application/x-choyeon-folder', JSON.stringify({
      type: 'folder',
      path: props.folder.path,
      parent: props.parentPath
    }))
  } catch {}
}
function onNoteDragStart(e, note) {
  try {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('application/x-choyeon-note', JSON.stringify({
      type: 'note',
      id: note.id,
      folder: note.folder || ''
    }))
  } catch {}
}
function onDragOver(e, kind, pathOrId) {
  // 根据 y 位置在当前 row 内判断是 before / on / after
  const rect = e.currentTarget.getBoundingClientRect()
  const y = e.clientY - rect.top
  const h = rect.height
  let zone = 'on'
  if (y < h * 0.25) zone = 'before'
  else if (y > h * 0.75) zone = 'after'
  if (kind === 'folder') {
    if (zone === 'on') { dropState.kind = 'folder'; dropState.path = props.folder.path; dropState.parentPath = props.parentPath }
    else { dropState.kind = zone; dropState.path = props.folder.path; dropState.parentPath = props.parentPath }
  } else {
    dropState.kind = zone === 'on' ? 'note' : zone
    dropState.path = pathOrId
    dropState.parentPath = props.folder.path
  }
}
function onDragLeave() { /* leave 太频繁，交给 drop/end 清理 */ }
function onDragEnd() { clearDropState() }

function onDrop(e, kind, pathOrId) {
  let data = null
  try { data = JSON.parse(e.dataTransfer.getData('application/x-choyeon-note') || 'null') } catch {}
  if (!data) try { data = JSON.parse(e.dataTransfer.getData('application/x-choyeon-folder') || 'null') } catch {}
  if (!data) { clearDropState(); return }

  const rect = e.currentTarget.getBoundingClientRect()
  const y = e.clientY - rect.top
  const h = rect.height
  const zone = y < h * 0.25 ? 'before' : (y > h * 0.75 ? 'after' : 'on')

  const payload = {
    source: data,
    targetKind: kind, // 'folder' | 'note'
    targetPath: pathOrId, // folder.path | note.id
    targetFolderContainer: props.folder.path,
    zone, // 'before' | 'on' | 'after'
    parentPath: props.parentPath
  }
  ctx.request.move(payload)
  clearDropState()
}
</script>

<style scoped>
.folder-node {
  position: relative;
}

.folder-row:hover,
.note-row:hover {
  background: var(--color-surface-hover);
}

/* 选中态只保留底色 + 主色标题，不再画左侧竖条。
   竖条虽然醒目，但每层文件夹各一根、还会被缩进线打断，视觉上像第二套缩进参考线，
   在窄侧栏里比「选中」本身更抢眼。 */
.folder-row.is-selected,
.note-row.is-selected {
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.folder-row:focus-visible,
.note-row:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.indent-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--color-border);
  opacity: 0.55;
  pointer-events: none;
}
[data-theme='dark'] .indent-line { opacity: 0.18; }

.chevron {
  width: 18px;
  height: 18px;
}
/* 空文件夹：保留 18px 占位，只有箭头本身隐藏 —— 去掉占位会让同层名字左右错位 */
.chevron.is-empty { cursor: default; }
.chevron.is-open svg { transform: rotate(90deg); }
.chevron svg { transition: transform 0.2s ease; }

.row-actions { transition: opacity 0.15s ease; }

.folder-row.is-drop-target,
.note-row.is-drop-target {
  background: color-mix(in srgb, var(--color-primary) 15%, transparent);
  /* 用 outline 而不是 border：border 会占 1px 盒模型，拖到行上时整棵树跟着抖动 */
  outline: 1px dashed var(--color-primary);
  outline-offset: -1px;
}

.drop-indicator {
  position: absolute;
  left: 8px;
  right: 6px;
  height: 2px;
  background: var(--color-primary);
  border-radius: 2px;
  pointer-events: none;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-primary) 20%, transparent);
  z-index: 2;
}
.drop-indicator--before { top: -1px; }
.drop-indicator--after  { bottom: -1px; }

/* 展开只改变内容可见性，不用虚构的 5000px 高度拖慢树操作。 */
.folder-expand-enter-active,
.folder-expand-leave-active {
  transition: opacity var(--transition-micro);
}
.folder-expand-enter-from,
.folder-expand-leave-to {
  opacity: 0;
}
.folder-expand-enter-to,
.folder-expand-leave-from {
  opacity: 1;
}
</style>
