<template>
  <aside class="acrylic-sidebar w-[260px] min-w-[260px] h-full flex flex-col overflow-hidden">
    <!-- 品牌区（图标 + 「Choyeon Notes」）已移除：品牌统一由 Electron 标题栏承载
         （App.vue 的 .titlebar-electron，只在 isElectron 下渲染）。原先两者上下只差
         9px，图标一个是 /icon.png 一个是 PenLine，文案还不一致（Note / Notes），
         属于同一件事说两遍。

         取舍说明（不是 bug，别改回去）：isElectron === false 时标题栏整块不渲染，
         因此浏览器（dev 调试）模式下侧边栏顶部没有品牌标识。这是刻意接受的 ——
         浏览器模式只用于开发调试，不是发布形态，而重复品牌区是用户明确要去掉的。 -->
    <!-- 头部拆成两行：第一行只有「收起侧边栏」，第二行是搜索框独占整行。
         ① 按钮**左对齐**而不是右对齐（几何账，改动前先算）：
            展开态：侧边栏行内 px-2(pt-2) → 按钮左边缘 8px、上边缘 8px；
            收起态：窄栏 w-12(48px) 里居中放 w-9(36px) → 左边缘 6px、上边缘 8px。
            Δ=2px、上边缘完全重合，视觉上就是「侧边栏只是变窄了」，按钮不跳位。
            若放右侧，收起后按钮要从 x≈212px 跳到 x≈6px，那正是用户抱怨的乱跑。
         ② 「收起」是窗口级操作，不该和搜索框（内容级控件）挤在同一行抢宽度 ——
            260px 侧栏里搜索框原本只剩 192px（260 - px-3×2 - 按钮 36 - gap 8），
            现在独占整行恢复到 244px（260 - px-2×2）。
         ③ 两个按钮是同一个 flex-col 容器里的**同级兄弟**，不是嵌套：button 套
            button 是非法 HTML，浏览器会把外层拆开，事件与布局都会失控。 -->
    <div class="sidebar-header px-2 pt-2 pb-2 shrink-0 flex flex-col gap-2">
      <button
        class="sidebar-collapse-btn w-9 h-9 self-start rounded-lg flex items-center justify-center cursor-pointer transition-all duration-200"
        title="收起侧边栏"
        @click="$emit('toggle-sidebar')"
      >
        <PanelLeft class="w-4 h-4" :style="{ color: 'var(--color-text-secondary)' }" />
      </button>
      <button
        class="sidebar-search-btn w-full flex items-center gap-2 h-9 px-3 rounded-lg cursor-text transition-all text-left hover:bg-[var(--color-surface-hover)]"
        :style="{ background: 'var(--color-bg-tertiary)' }"
        @click="$router.push('/search')"
      >
        <Search class="w-4 h-4 flex-shrink-0" :style="{ color: 'var(--color-text-tertiary)' }" />
        <span class="text-[13px] flex-1 truncate" :style="{ color: 'var(--color-text-tertiary)' }">搜索笔记...</span>
        <kbd class="text-[10px] px-1.5 py-0.5 rounded shrink-0" :style="{ background: 'var(--color-bg-secondary)', color: 'var(--color-text-tertiary)', border: '1px solid var(--color-border-light)' }">{{ quickSwitcherHint }}</kbd>
      </button>
    </div>

    <div class="flex-1 min-h-0 overflow-y-auto cho-scrollbar px-2 pb-2">
      <!-- 分区标题：两个分区用**同一组 class**（sidebar-section-title + 同一 span 规格），
           只有上间距不同（首个 mt-1、后续 mt-4），下方统一 mb-1。
           之前「视图」是 mt-2 且没有下间距、「文件」是 mt-4，两级标题的疏密不一致，
           看起来像两个各自为政的模块。 -->
      <div class="sidebar-section-title mt-1 px-2 mb-1">
        <span class="text-[11px] font-semibold uppercase tracking-wider" :style="{ color: 'var(--color-text-tertiary)' }">视图</span>
      </div>

      <RouterLink
        v-for="item in viewItems"
        :key="item.id"
        :to="item.route"
        custom
        v-slot="{ navigate }"
      >
        <a
          :href="item.route"
          class="nav-item flex items-center gap-2 h-9 px-2 mt-0.5 rounded-md cursor-pointer transition-colors relative"
          :class="{ 'is-active': isActiveRoute(item.route) }"
          role="link"
          tabindex="0"
          :aria-current="isActiveRoute(item.route) ? 'page' : undefined"
          @click="navigate"
        >
        <component 
          :is="item.icon" 
          class="w-4 h-4 flex-shrink-0 transition-colors" 
          :style="{ color: isActiveRoute(item.route) ? 'var(--color-primary)' : 'var(--color-text-tertiary)' }" 
        />
        <span 
          class="text-[13px] font-medium flex-1 whitespace-nowrap transition-colors"
          :style="{ color: isActiveRoute(item.route) ? 'var(--color-primary)' : 'var(--color-text-secondary)' }"
        >{{ item.label }}</span>
        </a>
      </RouterLink>

      <div class="sidebar-section-title mt-4 px-2 mb-1 flex items-center justify-between">
        <span class="text-[11px] font-semibold uppercase tracking-wider" :style="{ color: 'var(--color-text-tertiary)' }">文件</span>
        <div class="flex items-center gap-1">
          <button
            class="text-[10px] px-1.5 py-0.5 rounded transition-colors hover:bg-[var(--color-surface-hover)]"
            :style="{ color: 'var(--color-text-tertiary)' }"
            title="新建文件夹"
            @click="createFolderAtRoot"
          >
            <FolderPlus class="w-3.5 h-3.5" />
          </button>
          <button 
            v-if="(allFolderPaths.length + rootNotes.length) > 0"
            class="text-[10px] transition-colors hover:text-[var(--color-text-secondary)] px-1.5"
            :style="{ color: 'var(--color-text-tertiary)' }"
            @click="toggleAllFolders"
            :title="allExpanded ? '全部折叠' : '全部展开'"
          >
            {{ allExpanded ? '折叠' : '展开' }}
          </button>
        </div>
      </div>

      <div class="mt-1" @dragover.prevent="onRootDragOver" @dragleave="clearDropState" @drop.prevent="onRootDrop" @contextmenu="openRootContextMenu">
        <div 
          class="root-folder-row flex items-center gap-1.5 h-8 px-2 rounded-md cursor-pointer transition-colors hover:bg-[var(--color-surface-hover)] relative" 
          :class="{ 'is-drop-target': rootDrop, 'is-active': !noteStore.selectedFolder }"
          role="button"
          :aria-pressed="!noteStore.selectedFolder"
          tabindex="0"
          @keydown.enter.prevent="selectRootFolder"
          @keydown.space.prevent="selectRootFolder"
          @keydown="onRowContextKey($event, 'root', '')"
          @click="selectRootFolder"
        >
          <FolderOpen 
            class="w-4 h-4 flex-shrink-0 transition-colors" 
            :style="{ color: !noteStore.selectedFolder ? 'var(--color-primary)' : 'var(--color-text-tertiary)' }" 
          />
          <span 
            class="text-[13px] flex-1 whitespace-nowrap transition-colors" 
            :style="{ 
              color: !noteStore.selectedFolder ? 'var(--color-primary)' : 'var(--color-text-primary)',
              fontWeight: !noteStore.selectedFolder ? '600' : '500'
            }"
          >全部笔记</span>
          <span 
            class="text-[11px] transition-colors tabular-nums" 
            :style="{ color: 'var(--color-text-tertiary)' }"
          >{{ noteStore.notes.length }}</span>
        </div>

        <div class="tree-container mt-0.5">
          <div
            v-for="note in sortedRootNotes"
            :key="note.id"
            class="tree-note group flex items-center gap-1.5 h-8 px-2 pr-2 rounded-md cursor-pointer transition-colors duration-150 hover:bg-[var(--color-surface-hover)] relative"
            :class="{ 'is-selected': noteStore.currentNoteId === note.id }"
            role="button"
            :aria-current="noteStore.currentNoteId === note.id ? 'page' : undefined"
            :style="{ paddingLeft: '32px' }"
            draggable="true"
            @click="openNote(note.id)"
            @keydown.enter.prevent="openNote(note.id)"
            @keydown.space.prevent="openNote(note.id)"
            @dblclick.stop="startRenameRootNote(note.id)"
            tabindex="0"
            @keydown="onRowContextKey($event, 'note', note.id)"
            @contextmenu="openContextMenuForItem($event, 'note', note.id)"
            @dragstart="(e) => onNoteDragStart(e, note)"
            @dragover.prevent="(e) => onSiblingDragOver(e, note.id, 'note', '')"
            @drop.prevent.stop="(e) => onSiblingDrop(e, note.id, 'note', '')"
          >
            <FileText
              class="w-3.5 h-3.5 flex-shrink-0"
              :style="{ color: noteStore.currentNoteId === note.id ? 'var(--color-primary)' : 'var(--color-text-tertiary)' }"
            />
            <span
              v-if="!(renameState.active && renameState.target === note.id)"
              class="text-[13px] flex-1 whitespace-nowrap overflow-hidden text-ellipsis"
              :style="{
                color: noteStore.currentNoteId === note.id ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                fontWeight: noteStore.currentNoteId === note.id ? '500' : '400'
              }"
            >{{ note.title }}</span>
            <input
              v-else
              v-model="renameState.value"
              type="text"
              class="text-[13px] flex-1 rounded px-1.5 py-0.5 outline-none bg-transparent"
              ref="rootRenameInputRef"
              :style="{
                border: '1px solid var(--color-primary)',
                boxShadow: '0 0 0 3px var(--color-primary-ring)',
                color: 'var(--color-text-primary)'
              }"
              @keydown.enter.prevent="commitRootRename"
              @keydown.escape.prevent="cancelRootRename"
              @blur="commitRootRename"
              @click.stop
            />
            <!-- 悬停操作区：与 FolderNode 的 .row-actions 同一套范式
                 （group-hover 显隐 + w-5 h-5 小按钮 + @click.stop）。
                 之前根级笔记行没有任何行内操作，只能右键或双击 —— 文件夹行有、
                 笔记行没有，同一棵树里两种交互口径。
                 用 ml-1 shrink-0 在正常流里占位，**不用 absolute**：absolute 会压住
                 标题文字，长标题直接被盖掉一截。
                 内联重命名时整块隐藏：输入框已经在编辑了，再挂一排按钮既挤又容易误点。 -->
            <span
              v-if="!(renameState.active && renameState.target === note.id)"
              class="row-actions flex items-center gap-0.5 ml-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <!-- 这两个按钮必须同时带 draggable="false" 和 @dragstart.stop.prevent：
                   父级 .tree-note 整行是 draggable="true"（拖笔记进文件夹要用）。
                   HTML5 DnD 里拖拽会从 mousedown 的那层往上冒泡找可拖拽祖先，
                   按钮不阻断的话，按住这颗 20px 的删除键手一抖就会被判定成「拖行」，
                   于是触发行上的 @dragstart 把笔记拖去别处，而删除确认弹窗根本不会弹 ——
                   想删除、结果笔记被搬走了。与 FolderNode 的 .row-actions 保持同一口径。 -->
              <button
                class="w-5 h-5 rounded flex items-center justify-center hover:bg-[var(--color-surface-hover)]"
                title="重命名"
                draggable="false"
                @click.stop="startRenameRootNote(note.id)"
                @dragstart.stop.prevent
              >
                <Pencil class="w-3 h-3" :style="{ color: 'var(--color-text-tertiary)' }" />
              </button>
              <button
                class="w-5 h-5 rounded flex items-center justify-center hover:bg-[var(--color-surface-hover)]"
                title="移到废纸篓"
                draggable="false"
                @click.stop="requestDeleteRootNote(note.id)"
                @dragstart.stop.prevent
              >
                <Trash2 class="w-3 h-3" :style="{ color: 'var(--color-text-tertiary)' }" />
              </button>
            </span>
            <!-- before/after indicator -->
            <span v-if="siblingDrop.kind==='before' && siblingDrop.path===note.id && siblingDrop.folder===''" class="drop-indicator drop-indicator--before"></span>
            <span v-if="siblingDrop.kind==='after' && siblingDrop.path===note.id && siblingDrop.folder===''" class="drop-indicator drop-indicator--after"></span>
          </div>

          <!-- 动作只走 ctx 一条通道（下方 provide 的 folderDndCtx.request）。
               之前同时绑了 @toggle-folder / @create-note 等事件，而 FolderNode 里
               每个动作既调 ctx.request 又 emit —— 同一动作被处理两遍：
               展开/折叠互相抵消（点箭头、点文件夹都打不开，只能走右键菜单），
               新建笔记直接建出两篇。这里只保留纯事件型的 open-note。 -->
          <FolderNode
            v-for="folder in sortedTreeFolders"
            :key="folder.path"
            :folder="folder"
            :depth="0"
            parent-path=""
            :expanded-folders="noteStore.expandedFolders"
            :selected-folder="noteStore.selectedFolder"
            :notes="noteStore.notes"
            :current-note-id="noteStore.currentNoteId"
            @open-note="openNote"
          />
        </div>
      </div>
    </div>

    <div class="p-2 border-t flex items-center gap-1 shrink-0" :style="{ borderColor: 'var(--color-border)' }">
      <button 
        class="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--color-surface-hover)]"
        :title="`新建笔记 (${newNoteHint})`"
        @click="createNewNote"
      >
        <Plus class="w-5 h-5" :style="{ color: 'var(--color-text-secondary)' }" />
      </button>
      <button
        class="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--color-surface-hover)]"
        title="新建文件夹"
        @click="createFolderAtRoot"
      >
        <FolderPlus class="w-5 h-5" :style="{ color: 'var(--color-text-secondary)' }" />
      </button>
      <div class="flex-1"></div>
      <button 
        class="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--color-surface-hover)]"
        :class="{ 'text-primary': isActiveRoute('/settings') }"
        title="设置"
        @click="$router.push('/settings')"
      >
        <Settings class="w-5 h-5" :style="{ color: isActiveRoute('/settings') ? 'var(--color-primary)' : 'var(--color-text-secondary)' }" />
      </button>
    </div>

    <!-- =============== 全局上下文菜单 (Sidebar 内部) =============== -->
    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="ctxMenu.show"
          class="fixed inset-0 z-[1000]"
          @click="closeContextMenu"
          @contextmenu.prevent.stop="closeContextMenu"
        >
          <div
            ref="menuRef"
            role="menu"
            aria-label="文件操作"
            tabindex="-1"
            class="context-menu absolute rounded-lg shadow-xl"
            @mousedown="preserveSelection"
            @click.capture="onMenuAction"
            :style="{
              ...menuStyle,
              background: 'var(--color-surface-elevated)',
              border: '1px solid var(--color-border)',
              padding: '6px',
              zIndex: 1001
            }"
            @click.stop
          >
            <div class="context-menu-label" v-if="ctxMenu.name" :title="ctxMenu.name">{{ ctxMenu.name }}</div>
            <button role="menuitem" tabindex="-1" v-if="ctxMenu.kind === 'folder'" class="context-menu-item" @click="openFolderOnly">
              <FolderOpen class="w-3.5 h-3.5" />
              <span>打开/收起</span>
              <span class="context-menu-shortcut">点击</span>
            </button>
            <button role="menuitem" tabindex="-1" v-if="ctxMenu.kind === 'note'" class="context-menu-item" @click="openContextNote">
              <FileText class="w-3.5 h-3.5" />
              <span>打开笔记</span>
              <span class="context-menu-shortcut">Enter</span>
            </button>
            <div v-if="ctxMenu.kind !== 'root'" class="context-menu-divider"></div>
            <button role="menuitem" tabindex="-1" class="context-menu-item" @click="createNoteHere">
              <Plus class="w-3.5 h-3.5" />
              <span>新建笔记</span>
              <span class="context-menu-shortcut">{{ newNoteHint }}</span>
            </button>
            <button role="menuitem" tabindex="-1" v-if="ctxMenu.kind === 'folder'" class="context-menu-item" @click="createSubfolderHere">
              <FolderPlus class="w-3.5 h-3.5" />
              <span>新建子文件夹</span>
            </button>
            <button role="menuitem" tabindex="-1" v-if="ctxMenu.kind === 'root'" class="context-menu-item" @click="createRootFolderHere">
              <FolderPlus class="w-3.5 h-3.5" /><span>新建文件夹</span>
            </button>
            <div v-if="ctxMenu.kind !== 'root'" class="context-menu-divider"></div>
            <button role="menuitem" tabindex="-1" v-if="ctxMenu.kind !== 'root'" class="context-menu-item" @click="renameItemHere">
              <Pencil class="w-3.5 h-3.5" />
              <span>重命名</span>
              <span class="context-menu-shortcut">F2</span>
            </button>
            <button role="menuitem" tabindex="-1" v-if="ctxMenu.kind !== 'root'" class="context-menu-item" :disabled="ctxMenu.kind === 'folder'" :title="ctxMenu.kind === 'folder' ? '暂不支持复制整个文件夹，请复制其中的笔记' : ''" @click="duplicateItem">
              <Copy class="w-3.5 h-3.5" />
              <span>复制</span>
            </button>
            <div v-if="ctxMenu.kind !== 'root'" class="context-menu-divider"></div>
            <button role="menuitem" tabindex="-1" v-if="ctxMenu.kind !== 'root'" class="context-menu-item" style="color:var(--state-error);" @click="deleteItemHere">
              <Trash2 class="w-3.5 h-3.5" />
              <span style="color:inherit;">移到废纸篓</span>
              <span class="context-menu-shortcut">Del</span>
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
    <!-- =============== 应用内弹窗（替代 window.prompt / alert / confirm） =============== -->
    <!-- 原生弹窗不跟随主题（深色模式下是系统白框）、阻塞主线程、在 Electron 下
         window.prompt 可能被禁用直接返回 null 导致功能静默失效，这里统一换成
         主题化的 PromptDialog，由 askDialog() 以 Promise 形式串起原有流程。 -->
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
  </aside>
</template>

<script setup>
import { computed, reactive, ref, nextTick, provide, onMounted, onBeforeUnmount } from 'vue'
import { useContextMenuSurface } from '@/composables/useContextMenuSurface'
import { useRoute, useRouter } from 'vue-router'
import { useNoteStore } from '@/stores/note'
// PenLine 原先只用在侧边栏品牌行的图标上；品牌行去重后已随其删除，
// 这里同步摘掉 —— 留着会让 lucide 在构建期报 MISSING_EXPORT。
// Folder 同样是死 import（viewItems 用的是 FolderOpen / FolderPlus），顺手一并摘掉。
import {
  Search, CalendarDays, GitBranch, Tag, KeyRound,
  FolderOpen, FileText,
  Plus, Settings, PanelLeft, FolderPlus,
  Pencil, Copy, Trash2
} from 'lucide-vue-next'
import FolderNode from './FolderNode.vue'
import PromptDialog from './common/PromptDialog.vue'
import { dndCtxKey, createDndCtx } from '@/composables/folderDnd.js'
import { formatBinding } from '@/constants/shortcuts'
import { useAppStore } from '@/stores/app'
// ⚠️ 上报内核必须从零依赖 util 引入，**不能**从 '@/views/TrashView.vue' 引入：
// /trash 是懒加载路由，那样会把 1000+ 行的 TrashView 整块拖进首屏主 chunk。
import { reportTrashMethod } from '@/utils/trashState.js'

defineEmits(['toggle-sidebar'])

const route = useRoute()
const router = useRouter()
const noteStore = useNoteStore()
const appStore = useAppStore()

/**
 * 快捷键提示必须是 computed：setup 期求值一次的话，用户在设置页改完快捷键，
 * 侧边栏这里的提示会永远是旧值。
 * （<script setup> 里模板访问 ref/computed 会自动解包，无需写 .value）
 */
const quickSwitcherHint = computed(() => formatBinding(appStore.getBinding('app.quickSwitcher')))
const newNoteHint = computed(() => formatBinding(appStore.getBinding('app.newNote')))

// =====================================================================
// 给 FolderNode 递归树注入真实 DnD/Rename 上下文。
// 之前：dndCtxKey 在 FolderNode 内部声明，Sidebar 无法 provide 对应 key，
// 导致 ctx.request.move/createNote/onRenameComplete 全是空 stub，
// 表现为：拖放 / 新建 / 重命名 静默失败。
// 现在：从共享模块 dndCtxKey 取相同 Symbol，Sidebar 先 provide 真实实现。
// =====================================================================
const folderDndCtx = createDndCtx()
folderDndCtx.onRenameComplete = (payload) => receiveRename(payload)
folderDndCtx.request.move = (p) => receiveDnd(p)
folderDndCtx.request.contextMenu = (p) => receiveChildContextMenu(p)
folderDndCtx.request.createNote = (p) => receiveCreateNote(p)
folderDndCtx.request.createFolder = (p) => receiveCreateFolder(p)
folderDndCtx.request.deleteItem = (p) => receiveDeleteItem(p)
folderDndCtx.request.toggleFolder = (p) => toggleFolder(p)
folderDndCtx.request.selectFolder = (p) => selectFolderOnly(p)
provide(dndCtxKey, folderDndCtx)

const rootDrop = ref(false)
const siblingDrop = reactive({ kind: '', path: '', folder: '' })

const ctxMenu = reactive({ show: false, x: 0, y: 0, kind: 'folder', target: '', name: '', sourceFolder: '' })
const { menuRef, menuStyle, onMenuAction, preserveSelection } = useContextMenuSurface({
  owner: 'sidebar', visible: () => ctxMenu.show, x: () => ctxMenu.x, y: () => ctxMenu.y,
  close: closeContextMenu, route: () => route.fullPath
})
function onNoteContextMenu(event) {
  const detail = event.detail
  if (!detail || !noteStore.notes.some(note => note.id === detail.id)) return
  openContextMenuForItem(detail, 'note', detail.id)
}
onMounted(() => window.addEventListener('app:note-contextmenu', onNoteContextMenu))
onBeforeUnmount(() => window.removeEventListener('app:note-contextmenu', onNoteContextMenu))

const renameState = reactive({ active: false, target: '', value: '' })
const rootRenameInputRef = ref(null)

// =====================================================================
// 应用内弹窗（替代 window.prompt / alert / confirm）
// 为什么不用原生弹窗：
//   1. 不跟随主题 —— 深色模式下弹的是系统白框，视觉直接割裂；
//   2. 阻塞 JS 主线程，且拿不到焦点/无障碍/键盘控制；
//   3. 部分 Chromium/Electron 配置会禁用 window.prompt，直接返回 null，
//      新建文件夹/重命名会变成"点了没反应"。
// 用法：const v = await askDialog({ mode: 'prompt', title: '...' })
//      prompt 返回字符串或 null；alert/confirm 返回 true 或 null（falsy 即放弃）。
// =====================================================================
const dialog = ref(null) // { mode, title, message, placeholder, defaultValue, danger, confirmText, resolve }

/**
 * 打开一个弹窗并返回 Promise。
 * @param {{ mode?: string, title?: string, message?: string, placeholder?: string,
 *           defaultValue?: string, danger?: boolean, confirmText?: string }} options
 * @returns {Promise<string|boolean|null>} confirm 的结果，或 null（取消）
 */
function askDialog (options = {}) {
  return new Promise((resolve) => {
    dialog.value = { mode: 'confirm', danger: false, ...options, resolve }
  })
}

/** 弹窗确认：prompt 回传输入框内容，alert/confirm 回传 true */
function onDialogConfirm (value) {
  dialog.value?.resolve?.(value)
  dialog.value = null
}

/** 弹窗取消 / 遮罩点击 / Escape：统一回传 null，调用方 `if (!v) return` 即可放弃 */
function onDialogCancel () {
  dialog.value?.resolve?.(null)
  dialog.value = null
}

// =====================================================================
// OpResult → 用户可见提示（移动 / 重命名）
//
// T03 之后 moveNote / renameNote 都改成了 async，返回 { ok, code, message, failed }。
// 这里必须遵守两条口径：
//   1. **按 code 分支，不要按 ok 分支** —— `rename-partial` 的 ok 是 false，
//      但磁盘上的文件确实已经改名成功了。提示必须是「已改名为 X，但有 N 处没写入」，
//      说成「操作失败」会让用户再改一次，反而可能制造重复文件。
//   2. **不把英文 code 直接抛给用户** —— 由 UI 侧维护这张中文映射表，
//      表里没有的码退回 result.message（T03 已经把它写成中文兜底文案）。
// =====================================================================
const OP_NOTICE_TEXT = {
  'target-exists': '目标位置已存在同名笔记，未做任何改动',
  permission: '磁盘只读或没有权限，未做任何改动',
  'write-failed': '写入磁盘失败，未做任何改动',
  'not-found': '找不到这篇笔记或它的文件',
  'invalid-title': '标题不能为空',
  conflict: '源文件和目标文件同时存在，可能已产生重复文件，请手动确认'
}

/** 成功与「无需变更」都不该打扰用户 */
const OP_SILENT_CODES = ['ok', 'noop']

/**
 * id → 笔记标题；查不到就退回 id，保证提示里不会出现 undefined。
 * @param {string} id 笔记 id
 * @returns {string} 标题或 id
 */
function titleOfNoteId (id) {
  return noteStore.notes.find(n => n.id === id)?.title || id
}

/**
 * 把 OpResult 翻译成一条用户能看懂的提示。
 *
 * @param {object|boolean|undefined} result moveNote / renameNote 的返回值
 * @param {{ verb?: string, title?: string }} [ctx={}] verb 动作名；title 新标题（rename-partial 用）
 * @returns {boolean} 是否成功（ok / noop 都算成功，供调用方决定后续动作，例如展开目标目录）
 */
function reportOpResult (result, ctx = {}) {
  // store 未实现或仍是旧版布尔返回时没有契约可依，保持静默（store 自己会上报）
  if (!result || typeof result !== 'object') return Boolean(result)
  const code = String(result.code || (result.ok ? 'ok' : ''))
  if (OP_SILENT_CODES.indexOf(code) > -1) return true
  const verb = ctx.verb || '操作'

  // rename-partial：文件已经在磁盘上改名了，不能说「失败」，只能说「部分没写进去」
  if (code === 'rename-partial') {
    const failed = Array.isArray(result.failed) ? result.failed : []
    const names = failed.map(f => titleOfNoteId(f.id)).join('、')
    const label = ctx.title ? `「${ctx.title}」` : ''
    appStore.pushToast({
      type: 'error',
      message: `笔记已改名为${label}，但有 ${failed.length} 处内容没能写入磁盘${names ? `：${names}` : ''}。请检查磁盘是否只读后手动保存这几篇。`,
      duration: 8000
    })
    return false
  }

  const text = OP_NOTICE_TEXT[code] || result.message || '操作失败'
  appStore.pushToast({ type: 'error', message: `${verb}失败：${text}`, duration: 6000 })
  return false
}

/**
 * 统计某个文件夹（含全部子文件夹）下的笔记数。
 *
 * 命中范围刻意与 note.js deleteFolder 保持一致（folder 全等，或以「路径 + /」开头）。
 * 为什么在这里再数一遍：store 没有导出 collectFolderNotes，而确认弹窗必须在动手
 * **之前**告诉用户「这一下会带走几篇」，这个数字只能由调用方自己算。
 *
 * @param {string} folderPath 文件夹路径
 * @returns {number} 笔记数
 */
function countNotesUnder (folderPath) {
  if (!folderPath) return 0
  return noteStore.notes.filter(n => {
    const f = n.folder || ''
    return f === folderPath || f.startsWith(folderPath + '/')
  }).length
}

/**
 * 删除文件夹并如实告知结果。
 *
 * 为什么必须看返回值：deleteFolder 在目录删不掉时会走降级分支 —— 笔记被重新挂回
 * **根目录**（folder 置空）。用户点的是「删除文件夹」，看到的却是笔记摊平到根目录，
 * 不说明白就会被当成「数据丢了」或「笔记位置错了」（PRD R-D4）。
 *
 * @param {string} folderPath 文件夹路径
 * @param {string} folderName 用于文案展示的文件夹名
 * @returns {Promise<void>}
 */
/**
 * 删除成功后，把「这次删除实际走了哪种回收站」上报给「最近删除」页。
 *
 * 判成功只能靠 store 的 lastTrashMethod：deleteNote 的契约是 Promise<void>，
 * deleteFolder 的契约是 Promise<boolean>（且布尔是「目录删掉没」，不是「方式」）。
 * lastTrashMethod 在每次删除**开始前**清空、只在成功且主进程回了 detail 时写入，
 * 所以「非空」⇔「本次删除成功且方式已知」，不存在拿上一次旧值误报的可能。
 *
 * 未知（浏览器模式 / 老主进程 / 删除失败）时**不上报** —— 宁可指示条不动，
 * 也不编一个值凑数。
 *
 * @param {string} method noteStore.lastTrashMethod 的当前值
 * @returns {void}
 */
function reportTrashMethodIfKnown (method) {
  if (!method) return
  // notify:false —— 只记状态、不回抛事件。TrashView 自己也监听这个事件，
  // 回抛会形成「事件 → 上报 → 派发 → 事件」的无限递归。
  reportTrashMethod(method, { notify: false })
}

/**
 * 删一篇笔记 + 成功后上报方式（deleteNote 返回 void，只能这样判成功）。
 *
 * 失败时为什么不静默：文件没能从磁盘删掉，但库里若把它摘了，用户以为删掉了 ——
 * 下次启动它「复活」，再建同名笔记还可能把真文件覆盖掉。与 deleteFolderWithNotice
 * 同一规格：删不掉就明说，并且**不**上报 success 态。
 *
 * @param {string} id 笔记 id
 * @returns {Promise<void>}
 */
async function deleteNoteAndReport (id) {
  const target = noteStore.notes.find(n => n.id === id)
  const title = target?.title || '未命名'
  await noteStore.deleteNote?.(id)

  // 判失败靠 lastDeleteError：它在每次删除**开始前**清空，读到非空必然是本次失败。
  const reason = String(noteStore.lastDeleteError || '').trim()
  if (reason) {
    await askDialog({
      mode: 'alert',
      title: `没能删除笔记「${title}」`,
      message: `这篇笔记没能从磁盘删除，它已经留在了笔记列表里，磁盘上的文件也还在原处。\n\n原因：${reason}\n\n请检查后重试。`
    })
    // 失败路径上报 success 就是撒谎，直接返回
    return
  }
  reportTrashMethodIfKnown(noteStore.lastTrashMethod)
}

/**
 * 根级笔记行内「移到废纸篓」按钮的处理器。
 *
 * 为什么先确认再删：这是个 20px 的悬停小按钮，误点成本比右键菜单高得多（菜单要
 * 先右键、再从列表里挑一项）。回收站虽然找得回，但「笔记突然不见了」本身就是惊吓。
 * 文案与右键菜单的 deleteItemHere **逐字一致**，两条入口不会各自漂移。
 *
 * @param {string} id 笔记 id
 * @returns {Promise<void>}
 */
async function requestDeleteRootNote (id) {
  const target = noteStore.notes.find(n => n.id === id)
  const ok = await askDialog({
    mode: 'confirm',
    title: '删除笔记',
    // 与 deleteNoteAndReport 的真实行为一致：进回收站，不是物理删除
    message: `确定删除笔记「${target?.title || '未命名'}」吗？文件会被移入回收站，可以在回收站里找回。`,
    danger: true
  })
  if (!ok) return
  await deleteNoteAndReport(id)
}

async function deleteFolderWithNotice (folderPath, folderName) {
  const count = countNotesUnder(folderPath)
  // 只认显式 false：store 未实现时返回 undefined，不该弹出「删除失败」
  const removed = await noteStore.deleteFolder?.(folderPath)
  if (removed === false) {
    await askDialog({
      mode: 'alert',
      title: `没能删除文件夹「${folderName}」`,
      message: count > 0
        ? `目录没能从磁盘删除（可能已不存在、被其它程序占用，或回收站不可用）。\n\n${count} 篇笔记已放回根目录，磁盘上的文件仍在原来的目录里。请检查后重试。`
        : '目录没能从磁盘删除（可能已不存在、被其它程序占用，或回收站不可用）。请检查后重试。'
    })
    // 降级分支：目录根本没删掉，**不要**上报成功态
    return
  }
  reportTrashMethodIfKnown(noteStore.lastTrashMethod)
}

const viewItems = [
  { id: 'notes', label: '所有笔记', icon: FolderOpen, route: '/notes' },
  { id: 'calendar', label: '日历', icon: CalendarDays, route: '/calendar' },
  { id: 'graph', label: '图谱', icon: GitBranch, route: '/graph' },
  { id: 'tags', label: '标签', icon: Tag, route: '/tags' },
  { id: 'vault', label: '密码本', icon: KeyRound, route: '/vault' },
  { id: 'trash', label: '最近删除', icon: Trash2, route: '/trash' }
]

const rootNotes = computed(() => noteStore.notes.filter(n => !n.folder))
const sortedRootNotes = computed(() =>
  [...rootNotes.value].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
)

const treeFolders = computed(() => {
  const folderMap = new Map()
  const roots = []
  const folderSet = new Set()

  noteStore.notes.forEach(n => {
    if (!n.folder) return
    folderSet.add(n.folder)
    const parts = n.folder.split('/')
    let acc = ''
    for (let i = 0; i < parts.length; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i]
      if (!folderMap.has(acc)) {
        folderMap.set(acc, {
          name: parts[i],
          path: acc,
          children: [],
          count: 0,
          parentPath: i === 0 ? '' : parts.slice(0, i).join('/')
        })
      }
    }
  })
  // 计数：沿路径逐级向上累加 —— 父目录的 count 要包含所有后代目录里的笔记，
  // 否则「上层文件夹显示 0、点开却有一堆」。
  noteStore.notes.forEach(n => {
    if (!n.folder) return
    const parts = n.folder.split('/')
    let acc = ''
    for (let i = 0; i < parts.length; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i]
      const node = folderMap.get(acc)
      if (node) node.count++
    }
  })
  // 挂载 parent-child 关系
  folderMap.forEach(node => {
    if (!node.parentPath) roots.push(node)
    else if (folderMap.has(node.parentPath)) folderMap.get(node.parentPath).children.push(node)
  })
  // 排序
  roots.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  folderMap.forEach(node => {
    node.children.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  })
  return roots
})

const sortedTreeFolders = computed(() => treeFolders.value)

/**
 * path → folder 节点的扁平索引（递归建好，任意深度都能 O(1) 查到名字）。
 * 之前只在两层 concat/flatMap 里找，三级以上嵌套的文件夹显示不出名字。
 */
const folderIndex = computed(() => {
  const map = new Map()
  function walk (list) {
    for (const node of list) {
      map.set(node.path, node)
      if (node.children?.length) walk(node.children)
    }
  }
  walk(treeFolders.value)
  return map
})

const allFolderPaths = computed(() => Array.from(folderIndex.value.keys()))

const allExpanded = computed(() => {
  if (allFolderPaths.value.length === 0) return false
  return allFolderPaths.value.every(p => noteStore.expandedFolders.includes(p))
})

function toggleAllFolders() { noteStore.toggleAllFolders(allFolderPaths.value) }
function isActiveRoute(rp) { return route.path.startsWith(rp) }
function toggleFolder(path) { noteStore.toggleFolder(path) }
function selectFolderOnly(path) { noteStore.setSelectedFolder(path) }
function selectRootFolder() { noteStore.setSelectedFolder('') }

function openNote(id) {
  noteStore.selectNote(id)
  // 打开笔记时把「当前文件夹」同步到它所在的目录。
  // selectedFolder 是 Ctrl+N / 新建按钮的落点，不同步就会出现
  // 「看着某文件夹里的笔记，新建却掉到根目录」这种隐性错位。
  const folder = noteStore.notes.find(n => n.id === id)?.folder || ''
  if (noteStore.selectedFolder !== folder) noteStore.setSelectedFolder(folder)
  router.push(`/editor/${id}`)
}
function createNewNote() {
  const folder = noteStore.selectedFolder || ''
  const note = noteStore.createNote(folder, '新笔记')
  router.push(`/editor/${note.id}`)
}
async function createFolderAtRoot() {
  const name = await askDialog({ mode: 'prompt', title: '新文件夹名称', defaultValue: '新文件夹' })
  if (!name) return
  noteStore.createFolder(name.trim())
}

// ============= 根级重命名 =============
function startRenameRootNote(id) {
  const n = noteStore.notes.find(x => x.id === id)
  if (!n) return
  renameState.active = true
  renameState.target = id
  renameState.value = n.title
  nextTick(() => {
    rootRenameInputRef.value?.focus?.()
    rootRenameInputRef.value?.select?.()
  })
}
async function commitRootRename() {
  if (!renameState.active) return
  const targetId = renameState.target
  const v = renameState.value.trim()
  // 先把输入框复位再 await：等 IPC 的这几十毫秒里 UI 不该停在编辑态，
  // 否则用户看到的是「名字改了但树没动」。复位后 blur 再次触发本函数会被
  // renameState.active 挡住，不会重复提交。
  cancelRootRename()
  // 空标题直接还原即可 —— 输入框弹回原标题本身就是反馈，不必再弹提示
  if (!v) return
  const result = await noteStore.renameNote?.(targetId, v)
  reportOpResult(result, { verb: '重命名', title: v })
}
function cancelRootRename() {
  renameState.active = false
  renameState.target = ''
  renameState.value = ''
}

// ============= 上下文菜单分发点 =============
function onRowContextKey(event, kind, target) {
  if (event.isComposing || event.keyCode === 229 || event.target?.closest?.('input, textarea, [contenteditable]')) return
  if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
  event.preventDefault()
  event.stopPropagation()
  const rect = event.currentTarget.getBoundingClientRect()
  openContextMenuForItem({ clientX: rect.left + 12, clientY: rect.bottom }, kind, target)
}
function openRootContextMenu(e) {
  openContextMenuForItem(e, 'root', '')
}
function openContextMenuForItem(e, kind, target) {
  if (e.target?.closest?.('input, textarea, [contenteditable]')) return
  e.preventDefault?.()
  e.stopPropagation?.()
  if (kind === 'note' && !noteStore.notes.some(note => note.id === target)) return
  let name = ''
  if (kind === 'folder') {
    const node = folderIndex.value.get(target)
    name = node?.name || String(target || '').split('/').pop() || target
  } else if (kind === 'note') {
    name = noteStore.notes.find(n => n.id === target)?.title || ''
  } else {
    name = '全部笔记'
  }
  ctxMenu.x = e.clientX
  ctxMenu.y = e.clientY
  ctxMenu.kind = kind
  ctxMenu.target = target
  ctxMenu.name = name
  ctxMenu.sourceFolder = kind === 'folder' ? target : ''
  ctxMenu.show = true
}
function closeContextMenu() { ctxMenu.show = false }
function receiveChildContextMenu(p) {
  if (!p) return
  openContextMenuForItem({ clientX: p.clientX, clientY: p.clientY }, p.kind, p.target)
}
function folderOfNoteId(id) { return noteStore.notes.find(n => n.id === id)?.folder || '' }

function openFolderOnly() {
  closeContextMenu()
  if (ctxMenu.kind === 'folder') { toggleFolder(ctxMenu.target); selectFolderOnly(ctxMenu.target) }
}
function openContextNote() {
  closeContextMenu()
  if (ctxMenu.kind === 'note') openNote(ctxMenu.target)
}
function createNoteHere() {
  closeContextMenu()
  let folder = ''
  if (ctxMenu.kind === 'folder') folder = ctxMenu.target
  else if (ctxMenu.kind === 'note') folder = folderOfNoteId(ctxMenu.target)
  const note = noteStore.createNote(folder, '新笔记')
  if (folder) noteStore.setExpandedFolders([...noteStore.expandedFolders, folder])
  router.push(`/editor/${note.id}`)
}
function createRootFolderHere() {
  closeContextMenu()
  createFolderAtRoot()
}
async function createSubfolderHere() {
  closeContextMenu()
  if (ctxMenu.kind !== 'folder') return
  const name = await askDialog({ mode: 'prompt', title: '新子文件夹名称', defaultValue: '新文件夹' })
  if (!name) return
  const path = `${ctxMenu.target}/${name.trim()}`
  noteStore.createFolder(path)
  noteStore.setExpandedFolders([...noteStore.expandedFolders, ctxMenu.target, path])
}
async function renameItemHere() {
  closeContextMenu()
  if (ctxMenu.kind === 'folder') {
    const node = folderIndex.value.get(ctxMenu.target)
    if (!node) return
    const newName = await askDialog({ mode: 'prompt', title: '文件夹新名称', defaultValue: node.name })
    // 原实现里这里误写成 `f.name`（f 未定义，一按确认就抛 ReferenceError），
    // 换弹窗载体时顺手修正为比较该文件夹自己的名字 node.name。
    if (newName && newName.trim() !== node.name) {
      noteStore.renameFolder?.(ctxMenu.target, newName.trim())
    }
  } else if (ctxMenu.kind === 'note') {
    const n = noteStore.notes.find(x => x.id === ctxMenu.target)
    if (!n) return
    const newName = await askDialog({ mode: 'prompt', title: '笔记新标题', defaultValue: n.title })
    if (!newName) return
    const clean = newName.trim()
    if (!clean || clean === n.title) return
    const result = await noteStore.renameNote?.(ctxMenu.target, clean)
    reportOpResult(result, { verb: '重命名', title: clean })
  }
}
async function duplicateItem() {
  closeContextMenu()
  if (ctxMenu.kind === 'note') {
    const n = noteStore.notes.find(x => x.id === ctxMenu.target)
    if (!n) return
    const created = noteStore.createNote(n.folder || '', `${n.title} 副本`)
    noteStore.updateNoteContent(created.id, n.content)
    router.push(`/editor/${created.id}`)
  }
}
async function deleteItemHere() {
  closeContextMenu()
  if (ctxMenu.kind === 'note') {
    const ok = await askDialog({
      mode: 'confirm',
      title: '删除笔记',
      // deleteNote → electronAPI.deleteFile → 主进程 shell.trashItem（失败退化为库内 .trash），
      // 是「进回收站」而不是物理删除，旧文案写「不可恢复」与真实行为相反。
      message: '确定删除这篇笔记吗？文件会被移入回收站，可以在回收站里找回。',
      danger: true
    })
    if (!ok) return
    await deleteNoteAndReport(ctxMenu.target)
  } else if (ctxMenu.kind === 'folder') {
    const count = countNotesUnder(ctxMenu.target)
    const ok = await askDialog({
      mode: 'confirm',
      title: `删除文件夹「${ctxMenu.name}」`,
      // 与 deleteFolder 的真实行为逐条对应：它先把目录内（含子目录）所有笔记
      // 从库中移除，再把整个目录交给 removeDir 进系统回收站（不可用时退化为库内
      // .trash）。笔记**不会**被移到根目录 —— 旧文案正好说反了。
      message: count > 0
        ? `该文件夹及其子文件夹下的 ${count} 篇笔记会随目录一起被删除，文件进入回收站，可以找回。\n\n注意：笔记不会被移到根目录，而是和目录一起被移走。`
        : '该文件夹会被删除，目录内容进入回收站，可以找回。',
      danger: true
    })
    if (!ok) return
    await deleteFolderWithNotice(ctxMenu.target, ctxMenu.name)
  }
}

// ============= 递归组件事件接收器 =============
async function receiveRename(p) {
  if (!p) return
  if (p.type === 'folder') {
    noteStore.renameFolder?.(p.target, p.value)
  } else if (p.type === 'note') {
    // 来自 FolderNode 内联重命名：原来是同步调用，返回值（含失败原因）被丢掉
    const result = await noteStore.renameNote?.(p.target, p.value)
    reportOpResult(result, { verb: '重命名', title: String(p.value || '').trim() })
  }
}
function receiveCreateNote(p) {
  const folder = p?.folder ?? (noteStore.selectedFolder || '')
  const note = noteStore.createNote(folder, '新笔记')
  if (folder) noteStore.setExpandedFolders([...noteStore.expandedFolders, folder])
  router.push(`/editor/${note.id}`)
}
function receiveCreateFolder(p) {
  if (p?.path) noteStore.createFolder(p.path)
}
async function receiveDeleteItem(p) {
  if (!p) return
  if (p.kind === 'note') {
    await deleteNoteAndReport(p.id)
    return
  }
  if (p.kind === 'folder') {
    // 与右键菜单走同一套删除 + 降级告知，两条入口的文案不会各自漂移
    const node = folderIndex.value.get(p.path)
    const name = node?.name || String(p.path || '').split('/').pop() || p.path
    await deleteFolderWithNotice(p.path, name)
  }
}

// ============= DnD 接收器 =============
function clearDropState() { rootDrop.value = false; siblingDrop.kind = ''; siblingDrop.path = ''; siblingDrop.folder = '' }

function onRootDragOver(e) { rootDrop.value = true }

async function onRootDrop(e) {
  clearDropState()
  const payload = readDndPayload(e)
  if (!payload) return
  if (payload.type === 'note') {
    const result = await noteStore.moveNote?.(payload.id, '')
    reportOpResult(result, { verb: '移动' })
  } else if (payload.type === 'folder') {
    // 拖到根：renameFolder 只能改路径最后一段，跨层移动必须走 moveFolder
    if (!payload.parent) return
    await noteStore.moveFolder?.(payload.path, '')
  }
}

function onNoteDragStart(e, note) {
  try {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('application/x-choyeon-note', JSON.stringify({
      type: 'note', id: note.id, folder: note.folder || ''
    }))
  } catch {}
}

function onSiblingDragOver(e, path, kind, folder) {
  const rect = e.currentTarget.getBoundingClientRect()
  const y = e.clientY - rect.top
  siblingDrop.kind = y < rect.height * 0.5 ? 'before' : 'after'
  siblingDrop.path = path
  siblingDrop.folder = folder
}

async function onSiblingDrop(e, path, kind, folder) {
  const payload = readDndPayload(e)
  const zone = siblingDrop.kind || 'after'
  clearDropState()
  if (!payload) return
  await applyDndTarget({ source: payload, targetKind: kind, targetPath: path, zone, parentPath: folder, targetFolderContainer: folder })
}

async function receiveDnd(p) {
  if (!p) return
  await applyDndTarget(p)
}

function readDndPayload(e) {
  let data = null
  try { data = JSON.parse(e.dataTransfer.getData('application/x-choyeon-note') || 'null') } catch {}
  if (!data) try { data = JSON.parse(e.dataTransfer.getData('application/x-choyeon-folder') || 'null') } catch {}
  return data
}

/**
 * 拖放落地。T03 之后 moveNote 是 async 且会返回 OpResult，所以这里必须 async：
 * 树结构要等磁盘搬完才刷新（一次 IPC 往返），换来的是不再出现
 * 「先变过去、失败再弹回」（PRD R-D3）。
 *
 * @param {object} p 拖放描述 { source, targetKind, targetPath, targetFolderContainer, zone, parentPath }
 * @returns {Promise<void>}
 */
async function applyDndTarget({ source, targetKind, targetPath, targetFolderContainer, zone, parentPath }) {
  // 处理笔记移动到文件夹（zone==='on' 且 kind==='folder' 或 kind==='note' 则把 zone==='on' 视作 进入那个 note 所在文件夹）
  if (source.type === 'note') {
    if (targetKind === 'folder' && zone === 'on') {
      const result = await noteStore.moveNote?.(source.id, targetPath)
      // 只在真的落进去之后才展开目标目录：失败时展开会让人以为已经进去了
      if (reportOpResult(result, { verb: '移动' }) && !noteStore.expandedFolders.includes(targetPath)) {
        noteStore.setExpandedFolders([...noteStore.expandedFolders, targetPath])
      }
      return
    }
    if (targetKind === 'note') {
      const targetNote = noteStore.notes.find(n => n.id === targetPath)
      const destFolder = targetNote?.folder || ''
      const result = await noteStore.moveNote?.(source.id, destFolder)
      reportOpResult(result, { verb: '移动' })
      // before/after 目前仅做排序占位（未来可实现真顺序）
      return
    }
    // folder 的 before/after：放进 parent folder (root or targetFolderContainer)
    const result = await noteStore.moveNote?.(source.id, parentPath || targetFolderContainer || '')
    reportOpResult(result, { verb: '移动' })
  } else if (source.type === 'folder') {
    // 禁止把文件夹拖到自己或后代里（简单检测）
    if (targetKind === 'folder' && (targetPath === source.path || targetPath.startsWith(source.path + '/'))) return
    if (targetKind === 'folder' && zone === 'on') {
      // 真正把整棵树搬过去：磁盘目录 + 内存 folder/filePath + 派生索引都一起改。
      // 之前这里连调两次 renameFolder 再补一个只改内存的 hack，跨层移动完全不通，
      // 拖完看着对，重启目录树就"复活"，后续写盘还会留下孤儿文件。
      // moveFolder 返回的是 boolean（不是 OpResult），失败原因由 store 自己上报，
      // 这里只保证「没成功就别展开目标目录」，避免看起来像搬进去了。
      const moved = await noteStore.moveFolder?.(source.path, targetPath)
      if (moved === false) return
      if (!noteStore.expandedFolders.includes(targetPath)) {
        noteStore.setExpandedFolders([...noteStore.expandedFolders, targetPath])
      }
      return
    }
    // 其它情况：保持相同 parent 层级；暂不调整顺序
  }
}
</script>

<style scoped>
.context-menu-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.context-menu-item { min-width: 0; }
.context-menu-item > span:not(.context-menu-shortcut) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.context-menu-item:disabled { opacity: 0.4; cursor: not-allowed; }
.context-menu-item:focus-visible { outline: 1px solid var(--color-primary); outline-offset: -1px; background: var(--color-surface-hover); }
/* 「收起侧边栏」按钮：与 App.vue 里 .sidebar-rail-btn（展开）同一套视觉，
   只有方向图标不同。背景/边框写在这里而不是写内联 style —— 内联 style 的优先级
   高于任何选择器，写成 :style 会让 hover 态永远打不过它（hover 等于没有）。 */
.sidebar-collapse-btn {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  /* 与 App.vue 的 .sidebar-rail-btn 同款 shadow token —— 它在 style.css 里有
     明暗两套值，写死 rgba 会让暗色模式下的投影直接看不见。 */
  box-shadow: var(--shadow-sm);
}

.sidebar-collapse-btn:hover {
  background: var(--color-surface-hover);
  box-shadow: var(--shadow-md);
}

/* ============ 选中态：统一 12% 主色底，不再加左侧色条 ============ */
.nav-item:hover { background: var(--color-surface-hover); }
.nav-item.is-active { background: color-mix(in srgb, var(--color-primary) 12%, transparent); }
.tree-note:hover { background: var(--color-surface-hover); }
.tree-note.is-selected { background: color-mix(in srgb, var(--color-primary) 12%, transparent); }
.root-folder-row.is-active { background: color-mix(in srgb, var(--color-primary) 12%, transparent); }

/* 选中态用「底色 + 主色文字」，不再叠一条 3px 竖条。
   竖条在多层文件夹里会和缩进线形成第二套参考线，窄侧栏里读起来比选中本身更抢眼。 */
.nav-item:focus-visible,
.tree-note:focus-visible,
.root-folder-row:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.tree-note {
  position: relative;
}

/* 悬停操作区：与 FolderNode 的 .row-actions 同一条过渡曲线 */
.row-actions { transition: opacity 0.15s ease; }

.tree-note .drop-indicator {
  position: absolute;
  left: 28px;
  right: 6px;
  height: 2px;
  background: var(--color-primary);
  border-radius: 2px;
  pointer-events: none;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-primary) 20%, transparent);
}
.tree-note .drop-indicator--before { top: -1px; }
.tree-note .drop-indicator--after  { bottom: -1px; }

/* 拖放高亮：全局 style.css 的 .is-drop-target 去掉 !important 之后，
   这条组件级规则（带 scoped data 属性）才能真正生效 —— 以前被它压死，
   根行的拖放底色一直是全局那个更浅的值，改这里看不见。
   选择器刻意写成 .root-folder-row.is-drop-target（0,3,0）而不是裸 .is-drop-target（0,2,0）：
   「全部笔记」行在未选中任何文件夹时同时带 .is-active，后者是 0,3,0，
   裸选择器打不过它，拖到根上就会只显示「选中态」的 12% 而看不出「拖放态」。
   底色与 FolderNode 的 .folder-row.is-drop-target 保持一致（15% + 虚线描边）。 */
.root-folder-row.is-drop-target {
  background: color-mix(in srgb, var(--color-primary) 15%, transparent);
  outline: 1px dashed var(--color-primary);
  outline-offset: -1px;
}
</style>
