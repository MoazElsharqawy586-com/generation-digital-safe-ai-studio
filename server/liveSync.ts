import type { Request, Response } from 'express';

const liveClients = new Set<Response>();
const MAX_LIVE_CLIENTS = 300;
let liveRevision = 1;

export function getLiveRevision(): number {
  return liveRevision;
}

export function addLiveClient(req: Request, res: Response): void {
  if (liveClients.size >= MAX_LIVE_CLIENTS) {
    const oldest = liveClients.values().next().value;
    if (oldest) {
      liveClients.delete(oldest);
      try {
        oldest.end();
      } catch {
        // ignore
      }
    }
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write('retry: 3000\n');
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, rev: liveRevision, ts: Date.now() })}\n\n`);

  liveClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      liveClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    liveClients.delete(res);
  });
}

export function broadcastLiveSync(scope = 'all'): void {
  liveRevision += 1;
  if (liveClients.size === 0) return;
  const json = JSON.stringify({ type: 'sync', scope, rev: liveRevision, ts: Date.now() });
  const payload = `event: sync\ndata: ${json}\n\nevent: change\ndata: ${json}\n\n`;
  for (const client of Array.from(liveClients)) {
    try {
      client.write(payload);
    } catch {
      liveClients.delete(client);
    }
  }
}
