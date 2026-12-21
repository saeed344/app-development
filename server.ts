import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { requireAuth, ROLE_PERMISSIONS, type AuthRequest } from './src/middleware/auth.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { catalogRouter } from './src/server/api-catalog.ts';
import { txRouter } from './src/server/api-transactions.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(express.json({ limit: '5mb' }));

// Health endpoint (non-sensitive, no DB probe)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'Ahmad Medical Store Management System' });
});

// Session bootstrap — authenticates Firebase user, syncs DB role, seeds initial data idempotently
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded(req.appUser?.id, req.appUser?.email);
    const u = req.appUser!;
    res.json({
      user: {
        ...u,
        permissions: ROLE_PERMISSIONS[u.role] ?? [],
      },
    });
  } catch (err) {
    console.error('Bootstrap /api/me error:', err);
    res.status(500).json({ error: 'Failed to initialize user session' });
  }
});

// Mount domain API routers
app.use('/api', catalogRouter);
app.use('/api', txRouter);

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ahmad Medical Store server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
