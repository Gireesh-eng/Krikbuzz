import type {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchContext,
  MatchListItem,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from '../shared/types';
import type { TournamentState } from '../shared/tournament';
import type { AskScope, AskStructuredContent } from '../shared/tournament-qa';

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((headers as Record<string, string>) || {}),
  };
  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...rest,
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiError(
      'Cannot reach the server. Check your internet connection or refresh the page and try again.',
      0
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const baseMsg =
      typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    const message =
      typeof data.reason === 'string' && data.reason.trim()
        ? `${baseMsg}: ${data.reason}`
        : baseMsg;
    const retryAfter =
      typeof data.retryAfterSeconds === 'number'
        ? data.retryAfterSeconds
        : undefined;
    throw new ApiError(message, res.status, retryAfter);
  }

  return data as T;
}

export const api = {
  getTournament(): Promise<{ tournament: TournamentState }> {
    return request('/api/tournament');
  },

  getMatches(): Promise<{ matches: MatchListItem[] }> {
    return request('/api/matches');
  },

  getMatchDetail(
    matchId: string,
    innings?: number
  ): Promise<{ match: MatchListItem; context: MatchContext; inningsSummaries: InningsSummary[] }> {
    const qs = innings ? `?innings=${innings}` : '';
    return request(`/api/matches/${encodeURIComponent(matchId)}${qs}`);
  },

  getBalls(matchId: string, since = 0): Promise<{ balls: BallRecord[] }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`);
  },

  signup(body: { email: string; password: string; name: string }): Promise<{ token: string; user: PublicUser }> {
    return request('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  login(body: { email: string; password: string }): Promise<{ token: string; user: PublicUser }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  simulate(
    matchId: string,
    action: 'step' | 'start' | 'stop' | 'reset',
    token: string
  ): Promise<{ ok: boolean; action: string; simulatorRunning?: boolean }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      token,
      body: JSON.stringify({ action }),
    });
  },

  getPredictions(matchId: string, token: string): Promise<{ predictions: PredictionRecord[] }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, { token });
  },

  submitPrediction(
    matchId: string,
    body: { innings: number; over: number; bucket: PredictionBucket },
    token: string
  ): Promise<{ prediction: PredictionRecord }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    });
  },

  getLeaderboard(matchId: string): Promise<{ leaderboard: LeaderboardEntry[] }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`);
  },

  getChat(matchId: string, limit = 50): Promise<{ messages: ChatMessage[] }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/chat?limit=${limit}`);
  },

  sendChat(
    matchId: string,
    text: string,
    token: string
  ): Promise<{ message: ChatMessage }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      token,
      body: JSON.stringify({ text }),
    });
  },

  askMatch(
    matchId: string,
    question: string,
    signal?: AbortSignal
  ): Promise<{
    answer: string;
    grounded: boolean;
    scope?: AskScope;
    clarifyingOptions?: string[];
    structured?: AskStructuredContent;
    source?: 'instant' | 'ai';
    matchTitle?: string;
    snapshot?: string;
  }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
      signal,
    });
  },

  getPushPublicKey(): Promise<{ publicKey: string | null; subscribedCount: number }> {
    return request('/api/push/public-key');
  },

  subscribePush(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    token?: string | null
  ): Promise<{ subscribed: boolean; id: string }> {
    return request('/api/push/subscribe', {
      method: 'POST',
      token,
      body: JSON.stringify(subscription),
    });
  },
};
