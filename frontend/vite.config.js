import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

// Túnel para probar desde internet (npm run tunel): el túnel solo expone el front y Vite
// reenvía /api al backend local → un solo dominio, sin CORS y sin exponer el puerto 4000.
const tunnel = {
  allowedHosts: ['.trycloudflare.com'],
  proxy: { '/api': { target: process.env.API_TARGET ?? 'http://localhost:4000', changeOrigin: true } },
}

export default defineConfig({
  server: tunnel,
  preview: tunnel,
  plugins: [
    react(),
    tailwindcss(),
    // PWA: guarda la app (HTML, JS, CSS, fuentes, logos) en el navegador para que abra
    // aunque se recargue la página sin internet. Solo en el build (npm run build / preview);
    // en `npm run dev` no hay service worker.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'brand/*.svg'],
      manifest: {
        name: 'Industrial Week · Feria de Emprendedores',
        short_name: 'Feria IW',
        description: 'Caja, inventario y reportes de la feria de la Industrial Week',
        lang: 'es',
        start_url: '/',
        display: 'standalone',
        background_color: '#0A1424',
        theme_color: '#0A1424',
        icons: [
          { src: '/favicon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/favicon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/favicon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Rutas de la app (/pos, /stand/slug…) abren el index guardado; la API nunca se cachea
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
})
