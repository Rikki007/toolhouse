import { defineConfig } from 'vite'

// На Cloudflare (Pages выставляет CF_PAGES, Workers Builds — WORKERS_CI)
// сайт живёт в корне домена, на GitHub Pages — в подпапке /toolhouse/
const isCloudflare = Boolean(process.env.CF_PAGES || process.env.WORKERS_CI)
const base = isCloudflare ? '/' : '/toolhouse/'

export default defineConfig({
  base,
  assetsInclude: ['**/*.mp3'],
})
