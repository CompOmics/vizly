import { resolve } from 'path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.js'),
      name: 'Vizly',
      fileName: 'vizly'
    },
    rollupOptions: {
      external: ['vue', 'd3'],
      output: {
        globals: {
          vue: 'Vue',
          d3: 'd3'
        }
      }
    }
  }
})
