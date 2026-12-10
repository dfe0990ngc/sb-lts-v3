import fs from 'node:fs';
import path from 'node:path';

const FRONTEND_DIR = path.resolve(process.env.FRONTEND_DIR || '/directus/frontend');
const INDEX_FILE = path.join(FRONTEND_DIR, 'index.html');

// Directus 11 API & Data Studio paths that must always pass through to Directus
const DIRECTUS_PREFIXES = [
  '/assets',
  '/auth',
  '/items',
  '/users',
  '/roles',
  '/policies',
  '/permissions',
  '/access',
  '/files',
  '/folders',
  '/collections',
  '/fields',
  '/relations',
  '/notifications',
  '/activity',
  '/server',
  '/settings',
  '/utils',
  '/graphql',
  '/extensions',
  '/flows',
  '/operations',
  '/dashboards',
  '/panels',
  '/presets',
  '/revisions',
  '/shares',
  '/translations',
  '/versions',
  '/webhooks',
  '/admin/assets',
  '/admin/content',
  '/admin/files',
  '/admin/insights',
  '/admin/extensions',
  '/admin/login',
  '/admin/logout',
  '/admin/settings/data-model',
  '/admin/settings/roles',
  '/admin/settings/policies',
  '/admin/settings/flows',
  '/admin/settings/presets',
  '/admin/settings/project',
];

export default ({ init }) => {
  init('middlewares.before', ({ app }) => {
    if (!fs.existsSync(INDEX_FILE)) return;

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();

      const urlPath = req.path || '/';

      // 1. Serve static built frontend assets & public files (e.g. /app-assets/*, /assets/aistudio/*)
      if (urlPath !== '/') {
        const safeRel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
        const candidate = path.join(FRONTEND_DIR, safeRel);
        if (candidate.startsWith(FRONTEND_DIR + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          if (urlPath.startsWith('/app-assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
          return res.sendFile(candidate);
        }
      }

      // 2. Let Directus Studio (/admin) and Directus REST/asset routes handle their requests
      if (urlPath === '/admin' || urlPath === '/admin/') return next();
      if (DIRECTUS_PREFIXES.some((p) => urlPath === p || urlPath.startsWith(`${p}/`))) {
        return next();
      }

      // 3. SPA HTML fallback for all React Router routes (/, /measures, /sessions/:id/live, etc.)
      const accept = req.headers.accept || '';
      if (urlPath === '/' || accept.includes('text/html')) {
        res.setHeader('Cache-Control', 'no-cache');
        return res.sendFile(INDEX_FILE);
      }

      return next();
    });
  });
};
