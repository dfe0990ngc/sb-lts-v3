import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = (env.VITE_DIRECTUS_URL || `http://localhost:${env.APP_PORT || 8055}`).replace(/\/+$/, '');
  const proxyEntry = { target, changeOrigin: true };
  const directusRoutes = [
    '/auth', '/items', '/users', '/roles', '/policies', '/permissions',
    '/access', '/files', '/folders', '/collections', '/fields', '/relations',
    '/notifications', '/activity', '/server', '/settings', '/utils', '/graphql', '/extensions',
  ];
  const proxy = Object.fromEntries(directusRoutes.map((p) => [p, proxyEntry]));
  proxy['/assets'] = {
    ...proxyEntry,
    bypass(req) {
      if (req.url?.startsWith('/assets/aistudio/')) return req.url;
    },
  };
  return {
    plugins: [react()],
    server: { host: '0.0.0.0', port: 3000, proxy },
    build: { assetsDir: 'app-assets' },
  };
});
