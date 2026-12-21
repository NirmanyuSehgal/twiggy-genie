import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from './db.js';
import { config } from './env.js';
import { seedDatabase } from './seed.js';
import { createApiRouter } from './routes.js';
import { createMcpHttpHandler } from './mcp.js';
import { startOrderSimulator } from './commerce.js';

export interface TwiggyServerHandle {
  app: express.Express;
  server: http.Server;
  db: DatabaseSync;
  port: number;
  close: () => Promise<void>;
}

export async function startTwiggyServer(options?: {
  port?: number;
  dbPath?: string;
  enableSimulator?: boolean;
  simulatorIntervalMs?: number;
}): Promise<TwiggyServerHandle> {
  const db = getDb(options?.dbPath);
  const seedResult = seedDatabase(db);
  if (seedResult.seeded) {
    console.log(`Seeded Twiggy database: ${seedResult.restaurants} restaurants, ${seedResult.dishes} dishes.`);
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  let actualPort = options?.port ?? config.port;
  const getPort = () => actualPort;

  // Remote MCP Server (Streamable HTTP) at /mcp
  const mcpHandler = createMcpHttpHandler(db);
  app.all('/mcp', (req, res) => {
    void mcpHandler(req, res);
  });

  // Commerce API, Auth, Eval Token, Genie Agent Chat, SSE, Group Orders
  app.use('/api', createApiRouter(db, getPort));

  // Serve built React frontend in production
  const webDistDir = path.resolve(process.cwd(), 'dist/web');
  if (fs.existsSync(webDistDir)) {
    app.use(express.static(webDistDir));
    app.get(/^\/(?!api|mcp).*/, (_req, res) => {
      res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  const shouldSimulate = options?.enableSimulator ?? config.enableOrderSimulator;
  const stopSimulator = shouldSimulate
    ? startOrderSimulator(db, options?.simulatorIntervalMs ?? config.orderSimulatorIntervalMs)
    : () => {};

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(options?.port ?? config.port, '0.0.0.0', () => {
      const addr = s.address();
      if (addr && typeof addr === 'object') {
        actualPort = addr.port;
      }
      resolve(s);
    });
  });

  return {
    app,
    server,
    db,
    port: actualPort,
    close: async () => {
      stopSimulator();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

// Run when executed directly (tsx watch or node dist/server/index.js)
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server/index.ts') || process.argv[1].endsWith('server/index.js'));

if (isDirectRun) {
  startTwiggyServer()
    .then(({ port }) => {
      console.log(`Twiggy Genie server running on http://localhost:${port}`);
      console.log(`  MCP endpoint:  http://localhost:${port}/mcp`);
      console.log(`  Eval token:    POST http://localhost:${port}/api/eval/token`);
      console.log(`  LLM mode:      ${config.llm ? `${config.llm.provider} (${config.llm.model})` : 'local deterministic planner over MCP (set GEMINI_API_KEY/GROQ_API_KEY/OPENROUTER_API_KEY to enable LLM)'}`);
    })
    .catch((err) => {
      console.error('Failed to start Twiggy Genie:', err);
      process.exit(1);
    });
}
