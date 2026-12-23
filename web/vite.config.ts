import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Not the Vite default (5173) so DIMS can run beside Lodging Ops. strictPort fails loudly instead of silently moving to another port.
  server: { port: 5273, strictPort: true },
  preview: { port: 5273, strictPort: true },
})
