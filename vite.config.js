import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  base: './',
  build: {
    rollupOptions: {
      output: {
        // 把框架运行时单独切出来：入口 chunk 只保留应用代码，
        // 既降低首屏解析量，也让升级依赖时不必重下整包。
        advancedChunks: {
          groups: [
            { name: 'vue-vendor', test: /[\\/]node_modules[\\/](vue|@vue|pinia|vue-router)[\\/]/ }
          ]
        }
      }
    }
  },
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
