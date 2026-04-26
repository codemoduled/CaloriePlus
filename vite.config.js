import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',  // ← Bu satır kritik. Olmazsa absolute path'lerden CSS/JS yüklenmez.
})