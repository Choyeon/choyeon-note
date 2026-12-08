<template>
  <div class="mb-8" data-testid="api-access-section">
    <div class="flex items-center gap-3 mb-4 px-1">
      <div class="w-8 h-8 rounded-lg flex items-center justify-center" :style="{ background: 'var(--color-primary-surface)' }">
        <Plug class="w-4 h-4" :style="{ color: 'var(--color-primary)' }" />
      </div>
      <h2 class="text-[15px] font-semibold tracking-tight" :style="{ color: 'var(--color-text-primary)' }">API 接入</h2>
      <span
        class="text-[11px] px-1.5 py-0.5 rounded"
        data-testid="api-access-status"
        :style="statusStyle"
      >{{ statusLabel }}</span>
    </div>

    <div class="settings-card">
      <div v-if="!supported" class="settings-row">
        <div class="text-[13px]" :style="{ color: 'var(--color-text-tertiary)' }">
          本地 API 只在桌面版可用，浏览器预览下不启动服务。
        </div>
      </div>

      <template v-else>
        <div class="settings-row">
          <div class="flex items-center gap-3">
            <Plug class="w-4 h-4" :style="{ color: 'var(--color-text-tertiary)' }" />
            <div>
              <div class="text-[14px] font-medium" :style="{ color: 'var(--color-text-primary)' }">本地 API</div>
              <div class="text-[12px] mt-0.5" :style="{ color: 'var(--color-text-tertiary)' }">
                允许脚本通过 HTTP 创建、读取、追加笔记；只监听 127.0.0.1，需 API Key
              </div>
            </div>
          </div>
          <button
            class="toggle-switch"
            role="switch"
            aria-label="启用本地 API"
            :aria-checked="config.enabled"
            :disabled="busy"
            @click="toggleEnabled"
          >
            <span class="toggle-knob"></span>
          </button>
        </div>

        <template v-if="config.enabled">
          <div class="settings-row">
            <div class="flex items-center gap-3">
              <Terminal class="w-4 h-4" :style="{ color: 'var(--color-text-tertiary)' }" />
              <div>
                <div class="text-[14px] font-medium" :style="{ color: 'var(--color-text-primary)' }">端口</div>
                <div class="text-[12px] mt-0.5" :style="{ color: 'var(--color-text-tertiary)' }">
                  {{ config.running ? `正在监听 http://127.0.0.1:${config.port}` : '修改后自动重启服务' }}
                </div>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <input
                v-model="portDraft"
                type="number"
                min="1024"
                max="65535"
                aria-label="API 端口"
                class="w-[92px] h-8 px-2.5 rounded-lg text-[13px] font-mono outline-none border transition-colors duration-150"
                :style="{ background: 'var(--color-bg-tertiary)', color: 'var(--color-text-primary)', borderColor: 'var(--color-border)' }"
                @keydown.enter.prevent="applyPort"
              />
              <button
                class="px-3 h-8 rounded-lg text-[12px] font-medium cursor-pointer transition-all duration-150 hover:opacity-80 active:scale-95"
                :style="{ background: 'var(--color-bg-tertiary)', color: 'var(--color-text-secondary)' }"
                :disabled="busy"
                @click="applyPort"
              >应用</button>
            </div>
          </div>

          <div class="settings-row flex-wrap">
            <div class="flex items-center gap-3">
              <KeyRound class="w-4 h-4" :style="{ color: 'var(--color-text-tertiary)' }" />
              <div>
                <div class="text-[14px] font-medium" :style="{ color: 'var(--color-text-primary)' }">API Key</div>
                <div class="text-[12px] mt-0.5" :style="{ color: 'var(--color-text-tertiary)' }">
                  放在请求头 Authorization: Bearer &lt;key&gt; 或 X-API-Key
                </div>
              </div>
            </div>
            <div class="flex items-center gap-2 flex-wrap justify-end">
              <code
                class="font-mono text-[12px] px-2 py-1 rounded select-all"
                data-testid="api-access-key"
                :style="{ background: 'var(--color-bg-tertiary)', color: 'var(--color-text-secondary)' }"
              >{{ revealed ? config.key : maskedKey }}</code>
              <button
                class="px-2.5 h-8 rounded-lg text-[12px] font-medium cursor-pointer transition-all duration-150 hover:opacity-80"
                :style="{ background: 'var(--color-bg-tertiary)', color: 'var(--color-text-secondary)' }"
                :aria-label="revealed ? '隐藏 API Key' : '显示 API Key'"
                @click="revealed = !revealed"
              >
                <component :is="revealed ? EyeOff : Eye" class="w-3.5 h-3.5" />
              </button>
              <button
                class="px-2.5 h-8 rounded-lg text-[12px] font-medium cursor-pointer transition-all duration-150 hover:opacity-80"
                :style="{ background: 'var(--color-bg-tertiary)', color: 'var(--color-text-secondary)' }"
                aria-label="复制 API Key"
                @click="copyKey"
              >{{ copied ? '已复制' : '复制' }}</button>
              <button
                class="px-2.5 h-8 rounded-lg text-[12px] font-medium cursor-pointer transition-all duration-150 hover:opacity-80 active:scale-95"
                :style="{ background: 'var(--color-primary-surface)', color: 'var(--color-primary)' }"
                :disabled="busy"
                @click="regenerateKey"
              >重置</button>
            </div>
          </div>

          <div class="px-5 pb-5 pt-1">
            <div class="flex items-center gap-1.5 mb-2 text-[12px]" :style="{ color: 'var(--color-text-tertiary)' }">
              <ShieldCheck class="w-3.5 h-3.5" />
              <span>删除是「移入回收站」，可在「最近删除」里还原；写入后笔记列表会自动刷新。</span>
            </div>
            <pre
              class="rounded-lg p-3 text-[11.5px] leading-relaxed overflow-x-auto font-mono whitespace-pre"
              :style="{ background: 'var(--color-bg-tertiary)', color: 'var(--color-text-secondary)' }"
            >{{ example }}</pre>
          </div>
        </template>

        <div
          v-if="error"
          class="px-5 pb-4 text-[12px]"
          data-testid="api-access-error"
          :style="{ color: 'var(--state-warning)' }"
        >{{ error }}</div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { Eye, EyeOff, KeyRound, Plug, ShieldCheck, Terminal } from 'lucide-vue-next'

const DEFAULT_PORT = 47821

const supported = typeof window !== 'undefined' &&
  !!window.electronAPI &&
  typeof window.electronAPI.apiGetConfig === 'function'

const config = ref({ enabled: false, port: DEFAULT_PORT, key: '', running: false, url: '' })
const busy = ref(false)
const error = ref('')
const revealed = ref(false)
const copied = ref(false)
const portDraft = ref(String(DEFAULT_PORT))

const maskedKey = computed(() => {
  const key = config.value.key || ''
  if (!key) return '—'
  if (key.length <= 12) return key
  return `${key.slice(0, 8)}${'•'.repeat(12)}${key.slice(-4)}`
})

const statusLabel = computed(() => {
  if (!supported) return '不可用'
  if (!config.value.enabled) return '已关闭'
  return config.value.running ? '运行中' : '未启动'
})

const statusStyle = computed(() => {
  if (supported && config.value.enabled && config.value.running) {
    return { background: 'var(--color-primary-surface)', color: 'var(--color-primary)' }
  }
  return { background: 'var(--color-bg-tertiary)', color: 'var(--color-text-tertiary)' }
})

// 示例里刻意用 $CHOYEON_API_KEY 占位而不是把 Key 打进屏幕：
// 截图/录屏时 Key 泄露等于把本机笔记目录开放给看到截图的人。
const example = computed(() => {
  const base = `http://127.0.0.1:${config.value.port}`
  return [
    '# 列出全部笔记（最新在前）',
    `curl -H "Authorization: Bearer $CHOYEON_API_KEY" "${base}/api/notes"`,
    '',
    '# 新建笔记（tags 会写成 frontmatter）',
    `curl -X POST -H "Authorization: Bearer $CHOYEON_API_KEY" -H "Content-Type: application/json" \\`,
    `  -d '{"title":"会议纪要","content":"# 会议纪要\\n\\n- 结论","tags":["work"]}' "${base}/api/notes"`,
    '',
    '# 在已有笔记末尾追加一行',
    `curl -X POST -H "Authorization: Bearer $CHOYEON_API_KEY" -H "Content-Type: application/json" \\`,
    `  -d '{"content":"- 新增待办"}' "${base}/api/notes/会议纪要.md/append"`
  ].join('\n')
})

function applyResult (result) {
  if (!result || typeof result !== 'object') {
    error.value = '服务没有返回可识别的结果'
    return false
  }
  if (result.config) {
    config.value = result.config
    portDraft.value = String(result.config.port)
  }
  if (result.ok) {
    error.value = ''
    return true
  }
  error.value = result.message || result.error || '操作失败'
  return false
}

async function loadConfig () {
  if (!supported) return
  try {
    applyResult(await window.electronAPI.apiGetConfig())
  } catch (err) {
    error.value = String(err)
  }
}

async function toggleEnabled () {
  if (busy.value) return
  busy.value = true
  try {
    applyResult(await window.electronAPI.apiSetEnabled(!config.value.enabled))
  } catch (err) {
    error.value = String(err)
  } finally {
    busy.value = false
  }
}

async function applyPort () {
  if (busy.value) return
  const port = Number(portDraft.value)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    error.value = '端口需在 1024-65535 之间'
    return
  }
  busy.value = true
  try {
    applyResult(await window.electronAPI.apiSetPort(port))
  } catch (err) {
    error.value = String(err)
  } finally {
    busy.value = false
  }
}

async function regenerateKey () {
  if (busy.value) return
  if (typeof window.confirm === 'function' &&
    !window.confirm('重置后旧 Key 立即失效，已配置的脚本需要更新，继续？')) {
    return
  }
  busy.value = true
  try {
    if (applyResult(await window.electronAPI.apiRegenerateKey())) revealed.value = true
  } catch (err) {
    error.value = String(err)
  } finally {
    busy.value = false
  }
}

async function copyKey () {
  if (!config.value.key) return
  try {
    await navigator.clipboard.writeText(config.value.key)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1600)
  } catch (err) {
    error.value = '复制失败，请手动选中 Key'
  }
}

onMounted(loadConfig)
</script>
