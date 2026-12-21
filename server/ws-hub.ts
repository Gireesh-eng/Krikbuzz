import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { WsServerEvent } from '../src/shared/types';
import { registerViewerCountGetter } from './ai';
import { WS_HEARTBEAT_INTERVAL_MS } from './config';
import { getDb } from './db';
import { pubsub } from './pubsub';

interface ClientState {
  ws: WebSocket;
  matchId: string;
  isAlive: boolean;
  mode: 'replaying' | 'live';
  lastSentSeq: number;
  liveBuffer: WsServerEvent[];
  unsubscribe: () => void;
}

export class WsHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<ClientState>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private replayCache = new Map<
    string,
    { expiresAt: number; promise: Promise<import('../src/shared/types').BallRecord[]> }
  >();

  private getReplayBalls(matchId: string): Promise<import('../src/shared/types').BallRecord[]> {
    const now = Date.now();
    const existing = this.replayCache.get(matchId);
    if (existing && existing.expiresAt > now) {
      return existing.promise;
    }
    const promise = getDb()
      .getAllBallsForMatch(matchId)
      .catch((err) => {
        this.replayCache.delete(matchId);
        throw err;
      });
    this.replayCache.set(matchId, { expiresAt: now + 600, promise });
    return promise;
  }

  getActiveClientCount(): number {
    return this.clients.size;
  }

  attach(httpServer: Server): void {
    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws',
    });

    registerViewerCountGetter(() => this.clients.size);

    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const matchId = url.searchParams.get('matchId') || 'demo';
      const sinceParam = Number(url.searchParams.get('since') || '0');
      const since = Number.isFinite(sinceParam) && sinceParam >= 0 ? Math.floor(sinceParam) : 0;

      const client: ClientState = {
        ws,
        matchId,
        isAlive: true,
        mode: 'replaying',
        lastSentSeq: since,
        liveBuffer: [],
        unsubscribe: () => undefined,
      };

      // Step 1: Subscribe immediately in `replaying` state with a per-connection liveBuffer
      client.unsubscribe = pubsub.subscribe(matchId, (event) => {
        if (event.type === 'ball' || event.type === 'match_reset') {
          this.replayCache.delete(matchId);
        }
        if (client.mode === 'replaying') {
          client.liveBuffer.push(event);
          return;
        }
        this.sendEvent(client, event);
      });

      this.clients.add(client);

      ws.on('pong', () => {
        client.isAlive = true;
      });

      ws.on('close', () => {
        this.cleanupClient(client);
      });

      ws.on('error', () => {
        this.cleanupClient(client);
      });

      // Step 2–5: Query historical balls > since, stream tracking lastSentSeq, drain liveBuffer deduplicated, transition to live
      this.performReplay(client, matchId, since).catch(() => {
        client.mode = 'live';
      });
    });

    // 25-second ping/pong heartbeat to prevent idle proxy drops
    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          this.cleanupClient(client);
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }, WS_HEARTBEAT_INTERVAL_MS);
  }

  private async performReplay(client: ClientState, matchId: string, since: number): Promise<void> {
    try {
      const allBalls = await this.getReplayBalls(matchId);
      const currentLastSeq = allBalls.length > 0 ? allBalls[allBalls.length - 1].seq : 0;
      // If a match reset occurred while this client was disconnected, its `since` may exceed the new match's seq
      const effectiveSince = since > currentLastSeq ? 0 : since;
      client.lastSentSeq = effectiveSince;

      const historicalBalls = allBalls.filter((b) => b.seq > effectiveSince);
      for (const ball of historicalBalls) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        const payload: WsServerEvent = {
          type: 'ball',
          seq: ball.seq,
          matchId,
          ball,
          scoreboard: ball.scoreboard,
        };
        this.safeWrite(client.ws, payload);
        client.lastSentSeq = ball.seq;
      }

      // Drain buffered live events strictly deduplicating by seq > lastSentSeq for ball events
      const buffer = client.liveBuffer;
      client.liveBuffer = [];
      for (const event of buffer) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        if (event.type === 'match_reset') {
          client.lastSentSeq = 0;
          this.safeWrite(client.ws, event);
          continue;
        }
        if (event.type === 'ball') {
          if (event.seq <= client.lastSentSeq) continue;
          client.lastSentSeq = event.seq;
        }
        this.safeWrite(client.ws, event);
      }

      client.mode = 'live';
    } catch {
      client.mode = 'live';
    }
  }

  private sendEvent(client: ClientState, event: WsServerEvent): void {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    if (event.type === 'match_reset') {
      client.lastSentSeq = 0;
      this.safeWrite(client.ws, event);
      return;
    }
    if (event.type === 'ball') {
      if (event.seq <= client.lastSentSeq) return;
      client.lastSentSeq = event.seq;
    }
    this.safeWrite(client.ws, event);
  }

  private safeWrite(ws: WebSocket, payload: WsServerEvent): void {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket race
    }
  }

  private cleanupClient(client: ClientState): void {
    client.unsubscribe();
    this.clients.delete(client);
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const client of this.clients) {
      client.unsubscribe();
      client.ws.close();
    }
    this.clients.clear();
    this.wss?.close();
  }
}

export const wsHub = new WsHub();
