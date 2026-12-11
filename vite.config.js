import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const cleanEnvUrl = (env.VITE_DIRECTUS_URL || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  const rawTarget = cleanEnvUrl || `http://127.0.0.1:${(env.APP_PORT || '8055').trim()}`;
  const target = rawTarget.replace(/^(https?:\/\/)localhost(?=[:/]|$)/i, '$1127.0.0.1');

  const makeProxyEntry = (extra = {}) => ({
    target,
    changeOrigin: true,
    cookieDomainRewrite: '',
    configure(proxy) {
      proxy.on('error', (err, req, res) => {
        const msg = err?.code || err?.message || 'Proxy error';
        console.error(`[vite-proxy] ${req?.method || 'REQ'} ${req?.url || ''} -> ${target} failed: ${msg}`);
        if (res && !res.headersSent && typeof res.writeHead === 'function') {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            errors: [{
              message: `Cannot reach Directus at ${target} (${msg}). Ensure Docker is running and VITE_DIRECTUS_URL / APP_PORT match.`,
            }],
          }));
        }
      });
      proxy.on('proxyRes', (proxyRes, req) => {
        if (proxyRes.statusCode >= 500) {
          console.error(`[vite-proxy] Upstream Directus returned ${proxyRes.statusCode} for ${req?.method} ${req?.url} (${target})`);
        }
      });
    },
    ...extra,
  });

  const directusRoutes = [
    '/auth', '/items', '/users', '/roles', '/policies', '/permissions',
    '/access', '/files', '/folders', '/collections', '/fields', '/relations',
    '/notifications', '/activity', '/server', '/settings', '/utils', '/graphql', '/extensions',
  ];
  const proxy = Object.fromEntries(directusRoutes.map((p) => [p, makeProxyEntry()]));
  proxy['/assets'] = makeProxyEntry({
    bypass(req) {
      if (req.url?.startsWith('/assets/aistudio/')) return req.url;
    },
  });
  const logTargetPlugin = {
    name: 'sb-proxy-log',
    configureServer() {
      console.log(`[vite-proxy] Forwarding Directus API routes -> ${target}`);
    },
  };
  return {
    plugins: [react(), logTargetPlugin],
    server: { host: '0.0.0.0', port: 3000, proxy },
    build: { assetsDir: 'app-assets' },
  };
});
