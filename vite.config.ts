/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/wedding-planner/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        invite: 'invite/index.html',
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    globals: true,
    css: false,
  },
})
