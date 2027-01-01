import fs from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// PDF 화면이 쓰는 글꼴표 등을 부품과 같은 판으로 맞춰 public/pdfjs 에 둔다(깃에는 넣지 않음)
const pdfjs = { name: 'pdfjs', buildStart() { for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) fs.cpSync(`node_modules/pdfjs-dist/${d}`, `public/pdfjs/${d}`, { recursive: true }) } }

export default defineConfig({
  plugins: [react(), pdfjs],
  worker: { format: 'es' },
  server: { port: 5180, strictPort: true },
  preview: { port: 5181, strictPort: true },
})
