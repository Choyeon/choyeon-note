import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

// Windows 下进程 cwd / 懒加载解析可能拿到小写盘符（c:\...），而静态模块路径是
// 大写盘符（C:/...）。同一模块以两个大小写不同的 ID 进入打包图时会被打包两份
// （pinia 的 activePinia 随之分裂 → 打包版启动即白屏）。统一把盘符固定为大写。
const upperDrive = (p) => p.replace(/^[a-z]:/, (m) => m.toUpperCase())
const ROOT = upperDrive(fileURLToPath(new URL('.', import.meta.url)))
const SRC = upperDrive(fileURLToPath(new URL('./src', import.meta.url)))

export default defineConfig({
  root: ROOT,
  plugins: [vue()],
  resolve: {
    alias: {
      '@': SRC
    }
  },
  base: './',
  server: {
    port: 5176,
    strictPort: true
  },
  test: {
    // store 依赖 localStorage / window.matchMedia，组件测试也需要 DOM。
    // 固定为 node 会让这些文件根本没法测。
    environment: 'jsdom',
    include: ['tests/**/*.test.js']
  }
})
