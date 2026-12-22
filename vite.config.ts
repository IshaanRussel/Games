import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/Games/',
  plugins: [react()],
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        /* Keep the initial JS honest: supabase + query split from the
           React shell. Budget: ≤ 120 KB gz total. */
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
          /* query chunk stays with the app shell: TanStack Query is
             used by every authed screen; splitting it lazily would
             flicker on first navigation. */
        },
      },
    },
  },
});
