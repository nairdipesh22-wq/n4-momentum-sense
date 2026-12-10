import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'NXT24_');
  const target = env.NXT24_PROXY_TARGET || 'http://127.0.0.1:8088';
  const proxy = { '/api': target, '/health': target, '/docs': target, '/openapi.json': target };
  return { plugins: [react()], server: { proxy }, preview: { proxy } };
});
