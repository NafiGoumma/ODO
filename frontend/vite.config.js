import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: Number(process.env.UI_PORT) || 5173,
    // Testler arayüzü ayrı bir API'ye yönlendirmek için API_TARGET kullanır (varsayılan: yerel API)
    proxy: {
      '/api': process.env.API_TARGET || 'http://127.0.0.1:5000',
    },
  },
});
