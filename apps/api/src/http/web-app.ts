import { resolve } from 'node:path';
import express, { Router } from 'express';

/** Serves the built web app. Page addresses all get the same file, and React picks the page. */
export function webAppRoutes(folder: string): Router {
  const root = resolve(folder);
  const router = Router();
  // File names in this folder change with their content, so browsers may keep them for good.
  router.use('/assets', express.static(`${root}/assets`, { immutable: true, maxAge: '1y' }));
  router.use(express.static(root, { index: false }));
  router.get(/^\/(?!api\/|assets\/)/, (_req, res) => {
    res.sendFile('index.html', { root, headers: { 'Cache-Control': 'no-cache' } });
  });
  return router;
}
