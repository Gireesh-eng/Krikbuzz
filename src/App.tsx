import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bell,
  BellRinging,
  Broadcast,
  ChatCircleText,
  ClipboardText,
  SignIn,
  SignOut,
  Sparkle,
  Trophy,
} from '@phosphor-icons/react';
import { AskAiView, type AskThreadItem } from './components/AskAiView';
import { AuthModal } from './components/AuthModal';
import { ChatPanel } from './components/ChatPanel';
import { FeedView } from './components/FeedView';
import { PredictView } from './components/PredictView';
import { ScoreboardHero, type ConnectionState } from './components/ScoreboardHero';
import { ScorecardView, type ScorecardSection } from './components/ScorecardView';
import { SplashScreen } from './components/SplashScreen';
import { api, ApiError } from './lib/api';
import { useModalFocusTrap } from './lib/useModalFocusTrap';
import {
  appendMatchTransitionDivider,
  appendOptimisticMessage,
  confirmOptimisticMessage,
  mergeHydratedChatMessages,
  mergeIncomingChatMessage,
  removeOptimisticMessage,
} from './shared/chat-sync';
import type { TournamentState } from './shared/tournament';
import type {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchContext,
  MatchStatus,
  PredictionRecord,
  PublicUser,
  WsServerEvent,
} from './shared/types';

type TabKey = 'feed' | 'scorecard' | 'predict' | 'chat' | 'ask';

const MATCH_ID = 'demo';
const OFFLINE_CACHE_KEY = 'krikbuzz_offline_match_v1';

interface ToastState {
  message: string;
  tone: 'success' | 'error' | 'info';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('feed');
  const [scorecardSection, setScorecardSection] = useState<ScorecardSection>('card');
  const [tournament, setTournament] = useState<TournamentState | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Auth JWT kept strictly in JS memory
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);

  // Match & live stream state
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [context, setContext] = useState<MatchContext | null>(null);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummary[]>([]);
  const [matchStatus, setMatchStatus] = useState<MatchStatus>('live');
  const [currentInnings, setCurrentInnings] = useState(1);
  const [maxOvers, setMaxOvers] = useState(5);
  const [loopCount, setLoopCount] = useState(1);
  const [simulatorRunning, setSimulatorRunning] = useState(true);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [liveRailOpen, setLiveRailOpen] = useState(true);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);

  // Lifted Ask AI state persists across tab switches and match transitions
  const [askItems, setAskItems] = useState<AskThreadItem[]>([]);
  const [askDraft, setAskDraft] = useState('');
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [askLastFailed, setAskLastFailed] = useState<string | null>(null);
  const [askTransitionNotice, setAskTransitionNotice] = useState<string | null>(null);

  const [connectionState, setConnectionState] = useState<ConnectionState>('reconnecting');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  // Visual snapshot held calm behind the sign-in modal while WebSocket keeps syncing silently
  const [frozenView, setFrozenView] = useState<{
    context: MatchContext | null;
    balls: BallRecord[];
    status: MatchStatus;
    summaries: InningsSummary[];
  } | null>(null);
  const heroWrapRef = useRef<HTMLDivElement | null>(null);
  const bgShellRef = useRef<HTMLDivElement | null>(null);
  const miniBarRef = useRef<HTMLButtonElement | null>(null);
  const miniBarDotRef = useRef<HTMLSpanElement | null>(null);
  const showMiniBarRef = useRef(false);

  useEffect(() => {
    const el = heroWrapRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const applyVisibility = (visible: boolean) => {
      showMiniBarRef.current = visible;
      const bar = miniBarRef.current;
      if (bar) {
        if (!visible && document.activeElement === bar) {
          bar.blur();
        }
        bar.dataset.visible = visible ? 'true' : 'false';
        bar.setAttribute('aria-hidden', String(!visible));
        bar.tabIndex = visible ? 0 : -1;
      }
      const dot = miniBarDotRef.current;
      if (dot) {
        dot.classList.toggle('animate-kb-live-dot', visible);
      }
    };
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextVisible = !entry.isIntersecting && entry.boundingClientRect.bottom < 58;
        if (nextVisible !== showMiniBarRef.current) {
          applyVisibility(nextVisible);
        }
      },
      { threshold: 0, rootMargin: '-58px 0px 0px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const lastSeqRef = useRef(0);
  const highestSeenSeqRef = useRef(0);
  const pendingBallsRef = useRef<Array<{ ball: BallRecord; context?: MatchContext }>>([]);
  const ballDrainTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAppliedBallAtRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const alertsEnabledRef = useRef(false);
  const tokenRef = useRef<string | null>(null);
  const userRef = useRef<PublicUser | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const chatDrawerRef = useRef<HTMLDivElement | null>(null);
  const authModalOpenRef = useRef(false);
  const accountMenuOpenRef = useRef(false);
  const askDraftRef = useRef('');
  const askLoadingRef = useRef(false);
  const askHasQaRef = useRef(false);
  const askEpochRef = useRef(0);
  const askAbortRef = useRef<AbortController | null>(null);
  const seenChatIdsRef = useRef<Set<number>>(new Set());
  const liveAskContextRef = useRef<{ title: string | null; snapshot: string | null }>({
    title: null,
    snapshot: null,
  });

  // Track lg (1024px) for single ChatPanel mounting & md (768px) to match Tailwind md:hidden account sheet
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isMdUp, setIsMdUp] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  useEffect(() => {
    const mqLg = window.matchMedia('(min-width: 1024px)');
    const mqMd = window.matchMedia('(min-width: 768px)');
    const handleChange = () => {
      setIsDesktop(mqLg.matches);
      setIsMdUp(mqMd.matches);
    };
    handleChange();
    mqLg.addEventListener('change', handleChange);
    mqMd.addEventListener('change', handleChange);
    return () => {
      mqLg.removeEventListener('change', handleChange);
      mqMd.removeEventListener('change', handleChange);
    };
  }, []);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Close desktop slide-over drawer if resizing below lg breakpoint
  useEffect(() => {
    if (!isDesktop && chatDrawerOpen) {
      setChatDrawerOpen(false);
    }
  }, [isDesktop, chatDrawerOpen]);

  const activeTabRef = useRef<TabKey>('feed');
  const chatVisibleRef = useRef(true);
  useEffect(() => {
    activeTabRef.current = activeTab;
    const chatIsShown = isDesktop
      ? chatDrawerOpen || ((activeTab === 'feed' || activeTab === 'chat') && liveRailOpen)
      : activeTab === 'chat';
    chatVisibleRef.current = chatIsShown;
    if (chatIsShown) setUnreadChatCount(0);
  }, [activeTab, chatDrawerOpen, liveRailOpen, isDesktop]);

  // Shared focus trap, scroll lock, Escape, and focus return for chat drawer & mobile account sheet
  const closeChatDrawer = useCallback(() => setChatDrawerOpen(false), []);
  const closeMobileAccountMenu = useCallback(() => setAccountMenuOpen(false), []);
  useModalFocusTrap(chatDrawerOpen && isDesktop, chatDrawerRef, closeChatDrawer);
  useModalFocusTrap(
    Boolean(user && accountMenuOpen && !isMdUp),
    mobileSheetRef,
    closeMobileAccountMenu
  );

  // Automatically close the slide-over drawer if switching back to Live with rail open
  useEffect(() => {
    if (activeTab === 'feed' && liveRailOpen && chatDrawerOpen) {
      setChatDrawerOpen(false);
    }
  }, [activeTab, liveRailOpen, chatDrawerOpen]);

  useEffect(() => {
    askDraftRef.current = askDraft;
  }, [askDraft]);

  useEffect(() => {
    askLoadingRef.current = askLoading;
  }, [askLoading]);

  useEffect(() => {
    askHasQaRef.current = askItems.some((item) => item.kind === 'qa');
  }, [askItems]);

  useEffect(() => {
    liveAskContextRef.current = {
      title: context?.teamA && context?.teamB ? `${context.teamA} vs ${context.teamB}` : null,
      snapshot: context?.scoreboard
        ? `${context.scoreboard.battingTeam} ${context.scoreboard.runs}/${context.scoreboard.wickets} (${context.scoreboard.overs} ov)`
        : null,
    };
  }, [context]);

  useEffect(() => {
    authModalOpenRef.current = authModalOpen;
    const el = bgShellRef.current;
    if (el) {
      el.inert =
        authModalOpen ||
        (chatDrawerOpen && isDesktop) ||
        Boolean(user && accountMenuOpen && !isMdUp);
    }
  }, [authModalOpen, chatDrawerOpen, isDesktop, isMdUp, user, accountMenuOpen]);

  useEffect(() => {
    accountMenuOpenRef.current = accountMenuOpen;
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = accountMenuRef.current?.contains(target) ?? false;
      const inMobileSheet = mobileSheetRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobileSheet) {
        setAccountMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    alertsEnabledRef.current = alertsEnabled;
  }, [alertsEnabled]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'info') => {
    setToast({ message, tone });
  }, []);

  const openAuthModal = useCallback(() => {
    setAccountMenuOpen(false);
    setToast(null);
    setFrozenView({
      context,
      balls,
      status: matchStatus,
      summaries: inningsSummaries,
    });
    setAuthModalOpen(true);
  }, [context, balls, matchStatus, inningsSummaries]);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setFrozenView(null);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Register Service Worker for PWA offline caching & Web Push
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      setAlertsEnabled(true);
    }
  }, []);

  // Load cached offline scorecard snapshot immediately if present
  useEffect(() => {
    try {
      const cached = localStorage.getItem(OFFLINE_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as {
          context?: MatchContext;
          balls?: BallRecord[];
          inningsSummaries?: InningsSummary[];
        };
        if (parsed.context) setContext(parsed.context);
        if (Array.isArray(parsed.balls) && parsed.balls.length > 0) {
          setBalls(parsed.balls);
          const cachedSeq = parsed.balls[parsed.balls.length - 1].seq;
          lastSeqRef.current = cachedSeq;
          highestSeenSeqRef.current = cachedSeq;
        }
        if (Array.isArray(parsed.inningsSummaries)) {
          setInningsSummaries(parsed.inningsSummaries);
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }, []);

  // Persist latest scorecard snapshot for offline rendering
  useEffect(() => {
    if (!context) return;
    try {
      localStorage.setItem(
        OFFLINE_CACHE_KEY,
        JSON.stringify({
          context,
          balls: balls.slice(-40),
          inningsSummaries,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [context, balls, inningsSummaries]);

  const hydrateMatch = useCallback(async () => {
    setLoadError(null);
    try {
      const [detailRes, ballsRes, chatRes, lbRes, tourneyRes] = await Promise.all([
        api.getMatchDetail(MATCH_ID),
        api.getBalls(MATCH_ID, 0),
        api.getChat(MATCH_ID, 50),
        api.getLeaderboard(MATCH_ID),
        api.getTournament().catch(() => null),
      ]);

      setContext(detailRes.context);
      setInningsSummaries(detailRes.inningsSummaries);
      setMatchStatus(detailRes.match.status);
      setCurrentInnings(detailRes.match.currentInnings);
      setMaxOvers(detailRes.match.maxOvers);
      setLoopCount(detailRes.match.loopCount);
      setSimulatorRunning(detailRes.match.simulatorRunning);
      if (tourneyRes?.tournament) setTournament(tourneyRes.tournament);

      if (ballDrainTimerRef.current) {
        clearTimeout(ballDrainTimerRef.current);
        ballDrainTimerRef.current = null;
      }
      pendingBallsRef.current = [];
      setBalls(ballsRes.balls);
      if (ballsRes.balls.length > 0) {
        const latestSeq = ballsRes.balls[ballsRes.balls.length - 1].seq;
        lastSeqRef.current = latestSeq;
        highestSeenSeqRef.current = latestSeq;
      } else {
        lastSeqRef.current = 0;
        highestSeenSeqRef.current = 0;
      }

      setChatMessages((prev) => mergeHydratedChatMessages(prev, chatRes.messages));
      setLeaderboard(lbRes.leaderboard);
      setLoading(false);
    } catch (err) {
      setLoading(false);
      setLoadError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reach match server. Showing last cached scorecard if available.'
      );
    }
  }, []);

  useEffect(() => {
    hydrateMatch();
  }, [hydrateMatch]);

  const refreshStandings = useCallback(() => {
    api
      .getLeaderboard(MATCH_ID)
      .then((res) => setLeaderboard(res.leaderboard))
      .catch(() => undefined);
    const currentToken = tokenRef.current;
    if (currentToken) {
      api
        .getPredictions(MATCH_ID, currentToken)
        .then((res) => {
          if (tokenRef.current === currentToken) setPredictions(res.predictions);
        })
        .catch(() => undefined);
    }
  }, []);

  // Fetch user's predictions whenever user signs in, match resets, or user opens Predict tab
  useEffect(() => {
    if (!token || !user) {
      setPredictions([]);
      return;
    }
    refreshStandings();
  }, [token, user, loopCount, refreshStandings]);

  useEffect(() => {
    if (activeTab === 'predict') {
      refreshStandings();
    }
  }, [activeTab, refreshStandings]);

  // Connect WebSocket with gapless reconnect replay (?since=<lastSeq>) and smooth ball-by-ball pacing
  useEffect(() => {
    let unmounted = false;
    const MIN_BALL_GAP_MS = 950;
    const DRAIN_STEP_MS = 850;

    function clearBallQueue() {
      if (ballDrainTimerRef.current) {
        clearTimeout(ballDrainTimerRef.current);
        ballDrainTimerRef.current = null;
      }
      pendingBallsRef.current = [];
    }

    function applySingleBall(incoming: BallRecord, incomingContext?: MatchContext) {
      if (incoming.seq <= lastSeqRef.current) return;
      lastSeqRef.current = incoming.seq;
      lastAppliedBallAtRef.current = Date.now();

      setBalls((prev) => {
        if (prev.some((b) => b.seq === incoming.seq)) return prev;
        return [...prev, incoming].sort((a, b) => a.seq - b.seq);
      });

      setCurrentInnings(incoming.innings);
      if (incomingContext) {
        setContext(incomingContext);
      } else {
        setContext((prevCtx) =>
          prevCtx ? { ...prevCtx, scoreboard: incoming.scoreboard } : prevCtx
        );
      }

      // Immediately refresh standings right after the 6th legal ball completes an over
      if (incoming.isLegal && incoming.ballInOver === 6) {
        window.setTimeout(() => {
          if (!unmounted) refreshStandings();
        }, 650);
      }

      if (incoming.isWicket) {
        const modalBlocking = authModalOpenRef.current || accountMenuOpenRef.current;
        if (!modalBlocking && alertsEnabledRef.current) {
          showToast(
            `Wicket! ${incoming.batter} out (${incoming.wicketType || 'wicket'}) b ${incoming.bowler}.`,
            'info'
          );
        }
        if (
          !modalBlocking &&
          alertsEnabledRef.current &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            navigator.serviceWorker.ready
              .then((reg) =>
                reg.showNotification('Wicket Alert - Krikbuzz Live', {
                  body: `${incoming.batter} out (${incoming.wicketType || 'out'})! ${incoming.scoreboard.battingTeam} ${incoming.scoreboard.runs}/${incoming.scoreboard.wickets} (${incoming.scoreboard.overs})`,
                  tag: 'krikbuzz-wicket',
                })
              )
              .catch(() => undefined);
          } catch {
            // Ignore notification display error
          }
        }
      }
    }

    function scheduleDrain() {
      if (unmounted || ballDrainTimerRef.current || pendingBallsRef.current.length === 0) return;
      ballDrainTimerRef.current = setTimeout(() => {
        ballDrainTimerRef.current = null;
        if (unmounted) return;
        const next = pendingBallsRef.current.shift();
        if (next) {
          applySingleBall(next.ball, next.context);
        }
        if (pendingBallsRef.current.length > 0) {
          scheduleDrain();
        }
      }, DRAIN_STEP_MS);
    }

    function enqueueLiveBall(incoming: BallRecord, incomingContext?: MatchContext) {
      if (incoming.seq <= highestSeenSeqRef.current) return;
      highestSeenSeqRef.current = incoming.seq;

      const elapsed = Date.now() - lastAppliedBallAtRef.current;
      if (pendingBallsRef.current.length === 0 && elapsed >= MIN_BALL_GAP_MS) {
        applySingleBall(incoming, incomingContext);
        return;
      }

      pendingBallsRef.current.push({ ball: incoming, context: incomingContext });
      pendingBallsRef.current.sort((a, b) => a.ball.seq - b.ball.seq);
      scheduleDrain();
    }

    function connect() {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws?matchId=${MATCH_ID}&since=${Math.max(lastSeqRef.current, highestSeenSeqRef.current)}`;

      setConnectionState('reconnecting');
      const ws = new WebSocket(url);
      wsRef.current = ws;
      let lastMessageAt = Date.now();

      const stallTimer = window.setInterval(() => {
        if (unmounted || document.hidden) return;
        if (pendingBallsRef.current.length > 0) return;
        const idleMs = Date.now() - lastMessageAt;
        if (idleMs < 12000) return;
        // Pull any missed balls via REST and drain them smoothly ball-by-ball
        const sinceSeq = Math.max(lastSeqRef.current, highestSeenSeqRef.current);
        api
          .getBalls(MATCH_ID, sinceSeq)
          .then((res) => {
            if (unmounted || res.balls.length === 0) return;
            lastMessageAt = Date.now();
            const fresh = [...res.balls].sort((a, b) => a.seq - b.seq);
            for (const b of fresh) {
              enqueueLiveBall(b);
            }
          })
          .catch(() => undefined);
      }, 4000);

      ws.onopen = () => {
        if (unmounted) return;
        lastMessageAt = Date.now();
        reconnectAttemptRef.current = 0;
        setConnectionState('live');
        // Catch up any leaderboard/prediction updates missed while disconnected
        refreshStandings();
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        lastMessageAt = Date.now();
        let payload: WsServerEvent;
        try {
          payload = JSON.parse(event.data) as WsServerEvent;
        } catch {
          return;
        }

        if (payload.type === 'ball') {
          enqueueLiveBall(payload.ball, payload.context);
          return;
        }

        if (payload.type === 'commentary_update') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === payload.seq ? { ...b, commentary: payload.commentary } : b
            )
          );
          return;
        }

        if (payload.type === 'chat') {
          setChatMessages((prev) => mergeIncomingChatMessage(prev, payload.message));
          const msgId = payload.message.id;
          const isNew = !seenChatIdsRef.current.has(msgId);
          seenChatIdsRef.current.add(msgId);
          const isOwnMsg = Boolean(userRef.current?.id && payload.message.userId === userRef.current.id);
          if (isNew && !isOwnMsg && !chatVisibleRef.current && payload.message.kind !== 'system') {
            setUnreadChatCount((prev) => prev + 1);
          }
          return;
        }

        if (payload.type === 'leaderboard_update') {
          setLeaderboard(payload.leaderboard);
          // Refresh user's scored predictions when an over finishes (guarded by active session token)
          const currentToken = tokenRef.current;
          if (currentToken) {
            api
              .getPredictions(MATCH_ID, currentToken)
              .then((res) => {
                if (tokenRef.current === currentToken) setPredictions(res.predictions);
              })
              .catch(() => undefined);
          }
          return;
        }

        if (payload.type === 'innings_summary') {
          setInningsSummaries((prev) => {
            const filtered = prev.filter((s) => s.innings !== payload.innings);
            return [
              ...filtered,
              {
                innings: payload.innings,
                highlights: payload.highlights,
                createdAt: payload.createdAt,
              },
            ].sort((a, b) => a.innings - b.innings);
          });
          return;
        }

        if (payload.type === 'match_status') {
          setMatchStatus(payload.status);
          setSimulatorRunning(payload.simulatorRunning);
          setContext((prev) =>
            prev ? { ...prev, status: payload.status, resultText: payload.resultText } : prev
          );
          return;
        }

        if (payload.type === 'tournament_update') {
          setTournament(payload.tournament);
          return;
        }

        if (payload.type === 'match_reset') {
          clearBallQueue();
          lastSeqRef.current = 0;
          highestSeenSeqRef.current = 0;
          const label =
            payload.title ||
            (payload.teamA && payload.teamB
              ? `${payload.teamA} vs ${payload.teamB}`
              : `Match ${payload.loopCount}`);
          setLoopCount(payload.loopCount);
          setContext(null);
          setBalls([]);
          setInningsSummaries([]);
          // Preserve chat history and drafts across match transitions using an inline system divider
          setChatMessages((prev) =>
            appendMatchTransitionDivider(prev, MATCH_ID, `New match live: ${label}`)
          );
          // Preserve Ask AI history and drafts across match transitions, replacing any leading divider so quiet tabs never stack dividers
          if (askHasQaRef.current) {
            const dividerId = `divider-${Date.now()}-${payload.loopCount}`;
            setAskItems((prev) => {
              if (!prev.some((item) => item.kind === 'qa')) return prev;
              const newest = prev[0];
              if (newest?.kind === 'divider' && newest.label === `New match live: ${label}`) {
                return prev;
              }
              const rest = prev.filter((item, idx) => !(idx === 0 && item.kind === 'divider'));
              return [
                {
                  kind: 'divider',
                  id: dividerId,
                  label: `New match live: ${label}`,
                  createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                },
                ...rest,
              ];
            });
            setAskTransitionNotice(
              askDraftRef.current.trim()
                ? `New match live: ${label}. Your draft and previous answers are kept.`
                : `New match live: ${label}. Previous answers are kept below.`
            );
          } else if (askDraftRef.current.trim()) {
            setAskTransitionNotice(`New match live: ${label}. Your draft was kept.`);
          }
          setLeaderboard([]);
          setPredictions([]);
          hydrateMatch();
          if (!authModalOpenRef.current && !accountMenuOpenRef.current) {
            showToast(`Next match live: ${label}.`, 'info');
          }
        }
      };

      ws.onerror = () => {
        ws.close();
      };

      ws.onclose = () => {
        window.clearInterval(stallTimer);
        if (unmounted) return;
        const attempt = Math.min(reconnectAttemptRef.current + 1, 6);
        reconnectAttemptRef.current = attempt;
        setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
        const delay = Math.min(1000 * Math.pow(1.6, attempt), 12000);
        reconnectTimerRef.current = setTimeout(connect, delay);
      };
    }

    connect();

    const handleOnline = () => {
      const state = wsRef.current?.readyState;
      if (state === WebSocket.OPEN || state === WebSocket.CONNECTING) return;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      reconnectAttemptRef.current = 0;
      connect();
    };
    const handleOffline = () => setConnectionState('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unmounted = true;
      clearBallQueue();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [hydrateMatch, refreshStandings, showToast]);

  const handleAskSubmit = useCallback(async (qText: string, opts?: { fromChip?: boolean }) => {
    const trimmed = qText.trim();
    if (trimmed.length < 2 || askLoadingRef.current) return;
    askAbortRef.current?.abort();
    const controller = new AbortController();
    askAbortRef.current = controller;
    const reqEpoch = ++askEpochRef.current;
    askLoadingRef.current = true;
    setAskLoading(true);
    setAskError(null);
    setAskLastFailed(null);
    const meta = liveAskContextRef.current;
    try {
      const res = await api.askMatch(MATCH_ID, trimmed, controller.signal);
      if (askEpochRef.current !== reqEpoch) return;
      setAskItems((prev) => [
        {
          kind: 'qa',
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          question: trimmed,
          answer: res.answer,
          structured: res.structured,
          source: res.source,
          matchTitle: res.matchTitle ?? meta.title,
          snapshot: res.snapshot ?? meta.snapshot,
          scope: res.scope ?? 'match',
          clarifyingOptions: res.clarifyingOptions,
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev,
      ]);
      // Only clear the draft if the user hasn't already started typing a new follow-up
      if (!opts?.fromChip) {
        setAskDraft((current) => (current.trim() === trimmed ? '' : current));
      }
    } catch (err) {
      if (askEpochRef.current !== reqEpoch || controller.signal.aborted) return;
      setAskLastFailed(trimmed);
      setAskError(err instanceof ApiError ? err.message : 'Unable to check match stats right now.');
    } finally {
      if (askEpochRef.current === reqEpoch) {
        askLoadingRef.current = false;
        setAskLoading(false);
      }
    }
  }, []);

  async function handleEnableAlerts() {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      showToast('Wicket alerts turned off.', 'info');
      return;
    }

    // Always enable in-app wicket alerts immediately so sandboxed iframes never break with scary errors
    setAlertsEnabled(true);

    if (typeof Notification === 'undefined') {
      showToast('Wicket alerts on (in-app)', 'success');
      return;
    }

    if (Notification.permission === 'granted') {
      showToast('Wicket alerts enabled', 'success');
      return;
    }

    if (Notification.permission === 'denied') {
      showToast('Wicket alerts on (in-app)', 'info');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        showToast('Wicket push alerts enabled', 'success');
      } else {
        showToast('Wicket alerts on (in-app)', 'info');
      }
    } catch {
      showToast('Wicket alerts on (in-app)', 'info');
    }
  }

  async function handleAdminAction(action: 'step' | 'start' | 'stop' | 'reset') {
    if (!token) return;
    setAdminBusy(true);
    try {
      const res = await api.simulate(MATCH_ID, action, token);
      if (typeof res.simulatorRunning === 'boolean') {
        setSimulatorRunning(res.simulatorRunning);
      }
      if (action === 'step') showToast('Bowled next delivery.', 'success');
      if (action === 'stop') showToast('Simulator paused.', 'info');
      if (action === 'start') showToast('Simulator resumed.', 'success');
      if (action === 'reset') showToast('Match reset requested.', 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Admin action failed.', 'error');
    } finally {
      setAdminBusy(false);
    }
  }

  function handleAuthenticated(newToken: string, newUser: PublicUser) {
    setToken(newToken);
    setUser(newUser);
    showToast(`Signed in as ${newUser.name}.`, 'success');
  }

  function handleSignOut() {
    setAccountMenuOpen(false);
    setFrozenView(null);
    setToken(null);
    setUser(null);
    setPredictions([]);
    // Clear private/session-bound drafts, errors, and Q&A history on logout;
    // keep confirmed public match chat history (room-scoped) while dropping pending optimistic rows.
    setChatDraft('');
    setUnreadChatCount(0);
    setChatDrawerOpen(false);
    setChatMessages((prev) => prev.filter((m) => m.id >= 0));
    askEpochRef.current += 1;
    askAbortRef.current?.abort();
    askLoadingRef.current = false;
    setAskLoading(false);
    setAskItems([]);
    setAskDraft('');
    setAskError(null);
    setAskLastFailed(null);
    setAskTransitionNotice(null);
    showToast('Signed out.', 'info');
  }

  function getUserInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  const desktopNavItems: Array<{
    id: string;
    label: string;
    tab: Exclude<TabKey, 'chat'>;
    section?: ScorecardSection;
  }> = [
    { id: 'feed', label: 'Live', tab: 'feed' },
    { id: 'scorecard', label: 'Scorecard', tab: 'scorecard', section: 'card' },
    { id: 'squads', label: 'Playing 11', tab: 'scorecard', section: 'squads' },
    { id: 'stats', label: 'Stats', tab: 'scorecard', section: 'stats' },
    { id: 'tournament', label: 'Tournament', tab: 'scorecard', section: 'tournament' },
    { id: 'predict', label: 'Predict', tab: 'predict' },
    { id: 'ask', label: 'Ask AI', tab: 'ask' },
  ];

  const mobileTabs: Array<{
    key: TabKey;
    label: string;
    icon: React.ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'fill' | 'duotone' }>;
  }> = [
    { key: 'feed', label: 'Live', icon: Broadcast },
    { key: 'scorecard', label: 'Score', icon: ClipboardText },
    { key: 'predict', label: 'Predict', icon: Trophy },
    { key: 'chat', label: 'Chat', icon: ChatCircleText },
    { key: 'ask', label: 'Ask AI', icon: Sparkle },
  ];

  const displayContextRaw = authModalOpen && frozenView ? frozenView.context : context;
  const displayStatus = authModalOpen && frozenView ? frozenView.status : matchStatus;
  const displayBalls = authModalOpen && frozenView ? frozenView.balls : balls;
  const displaySummaries = authModalOpen && frozenView ? frozenView.summaries : inningsSummaries;

  const effectiveContext: MatchContext | null = displayContextRaw
    ? { ...displayContextRaw, status: displayStatus }
    : null;

  const showDesktopLiveRail = isDesktop && (activeTab === 'feed' || activeTab === 'chat') && liveRailOpen;
  const compactMobileChatMode =
    !isDesktop &&
    (activeTab === 'chat' ||
      activeTab === 'ask' ||
      activeTab === 'predict' ||
      (activeTab === 'scorecard' &&
        (scorecardSection === 'squads' ||
          scorecardSection === 'stats' ||
          scorecardSection === 'tournament')));
  const drawerMatchSummary = effectiveContext?.scoreboard
    ? `${effectiveContext.scoreboard.battingTeam} ${effectiveContext.scoreboard.runs}/${effectiveContext.scoreboard.wickets} (${effectiveContext.scoreboard.overs})${
        effectiveContext.status !== 'completed' &&
        effectiveContext.scoreboard.runsNeeded !== null &&
        effectiveContext.scoreboard.runsNeeded > 0 &&
        effectiveContext.scoreboard.ballsRemaining !== null
          ? `  Need ${effectiveContext.scoreboard.runsNeeded} off ${effectiveContext.scoreboard.ballsRemaining}`
          : effectiveContext.status === 'completed' || effectiveContext.scoreboard.runsNeeded === 0
          ? '  Final'
          : ''
      }`
    : null;

  return (
    <div className="min-h-screen bg-[#F4F4F6] text-[#1C1C1C] pb-24 lg:pb-12">
      <a
        href="#top"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-[#0D5C3E] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to main content
      </a>
      <SplashScreen />

      <div ref={bgShellRef} aria-hidden={authModalOpen || undefined}>
      {/* Fixed Header — decoupled from scroll container layout so fast scrolling never lags or flashes */}
      <header className="fixed inset-x-0 top-0 z-30 border-b border-black/14 bg-white shadow-[0_1px_2px_rgba(16,24,32,0.05)]">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('feed');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-[#1C1C1C] transition-opacity hover:opacity-80"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0D5C3E] text-white">
              <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M5.5 7.5c3.6 1.5 6.4 4.3 7.9 7.9M10.6 3.5c3.9 2.2 7.1 5.4 9.3 9.3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeDasharray="2 1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="font-display text-[17px] font-extrabold tracking-[-0.03em]">
              Krikbuzz
            </span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden h-full items-center gap-6 lg:flex"
          >
            {desktopNavItems.map((item) => {
              const active =
                item.tab === 'scorecard'
                  ? activeTab === 'scorecard' && scorecardSection === item.section
                  : activeTab === item.tab || (activeTab === 'chat' && item.tab === 'feed');
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (item.section) setScorecardSection(item.section);
                    setActiveTab(item.tab);
                  }}
                  className={`relative flex h-full items-center px-1 text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D5C3E] ${
                    active
                      ? 'text-[#0D5C3E] font-bold'
                      : 'text-[#4A515D] hover:text-[#1A1D21]'
                  }`}
                >
                  {item.label}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] rounded-t-full bg-[#0D5C3E] transition-[opacity,transform] duration-150 ${
                      active ? 'scale-x-100 opacity-100' : 'scale-x-50 opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            {!showDesktopLiveRail && (
              <button
                type="button"
                aria-expanded={chatDrawerOpen}
                aria-label="Open live match chat"
                onClick={() => {
                  setUnreadChatCount(0);
                  setChatDrawerOpen(true);
                }}
                className="hidden h-9 items-center gap-1.5 rounded-full border border-black/14 bg-[#F4F4F6] px-3 text-xs font-bold text-[#0B1F17] transition-[background-color,border-color,transform] hover:border-[#0D5C3E] hover:bg-[#EFF8F3] hover:text-[#0D5C3E] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] lg:inline-flex"
              >
                <span className="h-2 w-2 rounded-full bg-[#10B981] animate-kb-live-dot" aria-hidden="true" />
                <ChatCircleText size={15} weight="fill" aria-hidden="true" />
                <span>Chat</span>
                {unreadChatCount > 0 && (
                  <span className="ml-0.5 rounded-full bg-[#E23744] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </button>
            )}
            {user ? (
              <div className="relative" ref={accountMenuRef}>
                {/* Sleek avatar-only trigger */}
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  aria-label={`Account menu for ${user.name}`}
                  title={user.name}
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-[#0B1F17] font-mono text-[11px] font-bold tracking-wide text-[#74E0A8] transition-[background-color,transform] hover:bg-[#143729] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] focus-visible:ring-offset-2"
                >
                  {getUserInitials(user.name)}
                </button>

                {/* Desktop Popover Menu */}
                {accountMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Account menu"
                    className="kb-menu absolute right-0 top-full z-40 mt-2 hidden w-60 p-1.5 md:block"
                  >
                    <div className="border-b border-black/10 px-3 py-2.5">
                      <div className="truncate text-sm font-extrabold text-[#1A1D21]">
                        {user.name}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-[#5F6672]">
                        {user.email}
                      </div>
                      <div className="mt-1 text-[11px] font-semibold text-[#0D5C3E]">
                        {user.role === 'admin' ? 'Administrator' : 'Fan account'}
                      </div>
                    </div>

                    <div className="py-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setActiveTab('predict');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#1C1C1C] transition-colors hover:bg-[#F4F4F6]"
                      >
                        <Trophy size={15} weight="duotone" className="text-[#B45309]" />
                        My predictions
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          handleEnableAlerts();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#1C1C1C] transition-colors hover:bg-[#F4F4F6]"
                      >
                        {alertsEnabled ? (
                          <BellRinging size={15} weight="fill" className="text-[#0D5C3E]" />
                        ) : (
                          <Bell size={15} weight="regular" className="text-[#696969]" />
                        )}
                        {alertsEnabled ? 'Wicket alerts on' : 'Enable wicket alerts'}
                      </button>
                    </div>

                    <div className="border-t border-black/10 pt-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleSignOut}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-bold text-[#E23744] transition-colors hover:bg-[#FFF1F2]"
                      >
                        <SignOut size={15} weight="bold" />
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                className="kb-btn-ink min-h-[36px] rounded-full px-4 text-xs"
              >
                <SignIn size={14} weight="bold" />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Fixed Mini Live Score Anchor Bar updated directly via DOM ref (zero React re-renders during scroll) */}
      {effectiveContext?.scoreboard && (
        <button
          ref={miniBarRef}
          type="button"
          data-visible={showMiniBarRef.current ? 'true' : 'false'}
          tabIndex={showMiniBarRef.current ? 0 : -1}
          aria-hidden={!showMiniBarRef.current}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="pointer-events-none fixed left-0 right-0 top-14 z-20 flex w-full -translate-y-2 items-center justify-between border-b border-white/15 bg-[#0B1F17] px-4 py-2 text-xs text-white opacity-0 shadow-sm transition-[opacity,transform] duration-150 data-[visible=true]:pointer-events-auto data-[visible=true]:translate-y-0 data-[visible=true]:opacity-100 sm:px-6"
        >
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                ref={miniBarDotRef}
                className={`h-1.5 w-1.5 rounded-full bg-[#E23744]${showMiniBarRef.current ? ' animate-kb-live-dot' : ''}`}
                aria-hidden="true"
              />
              <span className="font-display font-bold">{effectiveContext.scoreboard.battingTeam}</span>
              <span className="font-mono font-bold tabular-nums text-[#74E0A8]">
                {effectiveContext.scoreboard.runs}/{effectiveContext.scoreboard.wickets}
              </span>
              <span className="font-mono text-[#B8C7BF]">({effectiveContext.scoreboard.overs})</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C7D4CD]">
              Top
              <ArrowUp size={13} weight="bold" aria-hidden="true" />
            </span>
          </div>
        </button>
      )}

      {/* Main Content Scaffolding */}
      <main id="top" tabIndex={-1} className="mx-auto max-w-7xl space-y-4 px-4 pt-[72px] sm:px-6 sm:pt-[76px] focus:outline-none">
        {loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F5D0A9] bg-[#FFF8EB] px-4 py-3 text-sm text-[#7C3A06]"
          >
            <span className="min-w-0 flex-1 break-words">{loadError}</span>
            <button
              type="button"
              onClick={hydrateMatch}
              className="kb-btn-ink min-h-[34px] rounded-full px-4 text-xs"
            >
              Retry
            </button>
          </div>
        )}

        <div ref={heroWrapRef}>
          {compactMobileChatMode ? (
            <section
              aria-label="Live Match Scoreboard"
              className="flex h-12 items-center justify-between gap-3 rounded-xl bg-[#0B1F17] px-3.5 text-xs text-white shadow-sm"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#E23744] animate-kb-live-dot" aria-hidden="true" />
                <span className="truncate font-display font-bold">
                  {effectiveContext?.scoreboard?.battingTeam ?? 'Live Match'}
                </span>
                {effectiveContext?.scoreboard && (
                  <span className="shrink-0 font-mono font-bold tabular-nums text-[#74E0A8]">
                    {effectiveContext.scoreboard.runs}/{effectiveContext.scoreboard.wickets} ({effectiveContext.scoreboard.overs})
                  </span>
                )}
              </div>
              {effectiveContext?.scoreboard &&
              effectiveContext.status !== 'completed' &&
              effectiveContext.scoreboard.runsNeeded !== null &&
              effectiveContext.scoreboard.runsNeeded > 0 &&
              effectiveContext.scoreboard.ballsRemaining !== null ? (
                <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-[#FCD34D]">
                  Need {effectiveContext.scoreboard.runsNeeded} off {effectiveContext.scoreboard.ballsRemaining}
                </span>
              ) : effectiveContext?.scoreboard &&
                (effectiveContext.status === 'completed' || effectiveContext.scoreboard.runsNeeded === 0) ? (
                <span className="shrink-0 font-mono text-[11px] font-semibold text-[#FCD34D]">
                  Final
                </span>
              ) : null}
            </section>
          ) : (
            <ScoreboardHero
              context={effectiveContext}
              connectionState={connectionState}
              simulatorRunning={simulatorRunning}
              loopCount={loopCount}
              tournamentSeason={tournament?.season ?? null}
              recentBalls={displayBalls}
              user={user}
              alertsEnabled={alertsEnabled}
              onEnableAlerts={handleEnableAlerts}
              onAdminAction={handleAdminAction}
              adminBusy={adminBusy}
              paused={authModalOpen}
            />
          )}
        </div>

        {/* Context-aware layout: Live shows optional right-rail chat on desktop; data & Ask AI tabs get full 12-col width */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <div className={showDesktopLiveRail ? 'lg:col-span-8' : 'lg:col-span-12'}>
            {activeTab === 'feed' && (
              <FeedView
                balls={displayBalls}
                inningsSummaries={displaySummaries}
                loading={loading}
                rightHeaderSlot={
                  !liveRailOpen ? (
                    <button
                      type="button"
                      onClick={() => setLiveRailOpen(true)}
                      aria-label="Show live chat rail"
                      className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-black/14 bg-white px-3 py-1.5 text-[11px] font-bold text-[#0D5C3E] shadow-[0_1px_2px_rgba(16,24,32,0.05)] transition-colors hover:border-[#0D5C3E] hover:bg-[#EFF8F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
                    >
                      <ChatCircleText size={14} weight="fill" aria-hidden="true" />
                      Show chat
                      {unreadChatCount > 0 && (
                        <span className="ml-0.5 rounded-full bg-[#E23744] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          {unreadChatCount}
                        </span>
                      )}
                    </button>
                  ) : null
                }
              />
            )}
            {activeTab === 'scorecard' && (
              <ScorecardView
                context={effectiveContext}
                allBalls={displayBalls}
                currentInnings={currentInnings}
                maxOvers={maxOvers}
                tournament={tournament}
                section={scorecardSection}
                onSectionChange={setScorecardSection}
              />
            )}
            {activeTab === 'predict' && (
              <PredictView
                matchId={MATCH_ID}
                currentInnings={currentInnings}
                maxOvers={maxOvers}
                balls={displayBalls}
                user={user}
                token={token}
                predictions={predictions}
                leaderboard={leaderboard}
                onRequireAuth={openAuthModal}
                onPredictionCreated={(pred) =>
                  setPredictions((prev) =>
                    prev.some((p) => p.id === pred.id || (p.innings === pred.innings && p.over === pred.over))
                      ? prev
                      : [...prev, pred]
                  )
                }
                onToast={(msg, tone) => showToast(msg, tone)}
              />
            )}
            {activeTab === 'ask' && (
              <AskAiView
                items={askItems}
                draft={askDraft}
                onDraftChange={setAskDraft}
                loading={askLoading}
                error={askError}
                lastFailedQuestion={askLastFailed}
                onSubmitQuestion={handleAskSubmit}
                onClear={() => {
                  askEpochRef.current += 1;
                  askAbortRef.current?.abort();
                  askLoadingRef.current = false;
                  setAskLoading(false);
                  setAskItems([]);
                  setAskError(null);
                  setAskLastFailed(null);
                  setAskTransitionNotice(null);
                }}
                onClearError={() => {
                  setAskError(null);
                  setAskLastFailed(null);
                }}
                transitionNotice={askTransitionNotice}
                onDismissNotice={() => setAskTransitionNotice(null)}
              />
            )}
            {activeTab === 'chat' && !isDesktop && (
              <ChatPanel
                matchId={MATCH_ID}
                messages={chatMessages}
                user={user}
                token={token}
                onRequireAuth={openAuthModal}
                onOptimisticMessage={(msg) =>
                  setChatMessages((prev) => appendOptimisticMessage(prev, msg))
                }
                onMessageConfirmed={(tempId, serverMsg) =>
                  setChatMessages((prev) => confirmOptimisticMessage(prev, tempId, serverMsg))
                }
                onMessageFailed={(tempId) =>
                  setChatMessages((prev) => removeOptimisticMessage(prev, tempId))
                }
                draft={chatDraft}
                onDraftChange={setChatDraft}
                compact
              />
            )}
            {activeTab === 'chat' && isDesktop && (
              <FeedView
                balls={displayBalls}
                inningsSummaries={displaySummaries}
                loading={loading}
                rightHeaderSlot={
                  !liveRailOpen ? (
                    <button
                      type="button"
                      onClick={() => setLiveRailOpen(true)}
                      aria-label="Show live chat rail"
                      className="inline-flex items-center gap-1.5 rounded-full border border-black/14 bg-white px-3 py-1.5 text-[11px] font-bold text-[#0D5C3E] transition-colors hover:border-[#0D5C3E] hover:bg-[#EFF8F3]"
                    >
                      <ChatCircleText size={14} weight="fill" aria-hidden="true" />
                      Show chat
                      {unreadChatCount > 0 && (
                        <span className="ml-0.5 rounded-full bg-[#E23744] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          {unreadChatCount}
                        </span>
                      )}
                    </button>
                  ) : null
                }
              />
            )}
          </div>

          {/* Toggleable Desktop Match Chat Rail — shown ONLY on Live tab (never squeezes data tables or competes with Ask AI) */}
          {showDesktopLiveRail && (
            <aside className="hidden lg:sticky lg:top-[108px] lg:col-span-4 lg:block">
              <ChatPanel
                matchId={MATCH_ID}
                messages={chatMessages}
                user={user}
                token={token}
                onRequireAuth={openAuthModal}
                onOptimisticMessage={(msg) =>
                  setChatMessages((prev) => appendOptimisticMessage(prev, msg))
                }
                onMessageConfirmed={(tempId, serverMsg) =>
                  setChatMessages((prev) => confirmOptimisticMessage(prev, tempId, serverMsg))
                }
                onMessageFailed={(tempId) =>
                  setChatMessages((prev) => removeOptimisticMessage(prev, tempId))
                }
                draft={chatDraft}
                onDraftChange={setChatDraft}
                onClose={() => setLiveRailOpen(false)}
                closeLabel="Hide chat"
              />
            </aside>
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-black/12 bg-white pb-safe shadow-[0_-1px_8px_rgba(16,24,32,0.08)] lg:hidden"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-[color,transform] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D5C3E] ${
                active ? 'text-[#0D5C3E]' : 'text-[#5F6672] hover:text-[#1A1D21]'
              }`}
            >
              <span
                className={`relative flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                  active ? 'bg-[#EAF4EF]' : ''
                }`}
              >
                <Icon size={20} weight={active ? 'fill' : 'regular'} />
                {tab.key === 'chat' && unreadChatCount > 0 && !active && (
                  <span
                    aria-label={`${unreadChatCount} unread chat messages`}
                    className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E23744] px-1 font-mono text-[9px] font-bold tabular-nums text-white"
                  >
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </span>
              <span className="whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </nav>
      </div>

      {/* Mobile Bottom Sheet Account Menu — mounted at root outside backdrop-blur header */}
      {user && accountMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Account menu"
          className="animate-kb-backdrop fixed inset-0 z-[60] flex items-end bg-black/55 md:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAccountMenuOpen(false);
          }}
        >
          <div
            ref={mobileSheetRef}
            className="animate-kb-sheet w-full rounded-t-[24px] border-t border-black/15 bg-white px-5 pb-safe pt-3 shadow-2xl"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-black/20" aria-hidden="true" />
            <div className="flex items-center gap-3 border-b border-black/10 pb-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0B1F17] font-mono text-sm font-bold text-[#74E0A8]">
                {getUserInitials(user.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-extrabold text-[#1A1D21]">{user.name}</div>
                <div className="truncate text-xs text-[#5F6672]">{user.email}</div>
                <div className="mt-1 text-[11px] font-semibold text-[#0D5C3E]">
                  {user.role === 'admin' ? 'Administrator' : 'Fan account'}
                </div>
              </div>
            </div>
            <div className="space-y-1 py-2 pb-5">
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setActiveTab('predict');
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#1C1C1C] active:bg-[#F4F4F6]"
              >
                <Trophy size={18} weight="duotone" className="text-[#B45309]" />
                My predictions
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  handleEnableAlerts();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#1C1C1C] active:bg-[#F4F4F6]"
              >
                {alertsEnabled ? (
                  <BellRinging size={18} weight="fill" className="text-[#0D5C3E]" />
                ) : (
                  <Bell size={18} weight="regular" className="text-[#696969]" />
                )}
                {alertsEnabled ? 'Wicket alerts on' : 'Enable wicket alerts'}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-bold text-[#E23744] active:bg-[#FFF1F2]"
              >
                <SignOut size={18} weight="bold" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Slide-Over Match Chat Drawer */}
      {chatDrawerOpen && isDesktop && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Match chat drawer"
          className="animate-kb-backdrop fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setChatDrawerOpen(false);
          }}
        >
          <div
            ref={chatDrawerRef}
            className="flex h-full w-full max-w-[400px] flex-col border-l border-black/12 bg-white shadow-[-12px_0_36px_-12px_rgba(16,24,32,0.28)]"
          >
            <ChatPanel
              matchId={MATCH_ID}
              messages={chatMessages}
              user={user}
              token={token}
              onRequireAuth={() => {
                setChatDrawerOpen(false);
                openAuthModal();
              }}
              onOptimisticMessage={(msg) =>
                setChatMessages((prev) => appendOptimisticMessage(prev, msg))
              }
              onMessageConfirmed={(tempId, serverMsg) =>
                setChatMessages((prev) => confirmOptimisticMessage(prev, tempId, serverMsg))
              }
              onMessageFailed={(tempId) =>
                setChatMessages((prev) => removeOptimisticMessage(prev, tempId))
              }
              draft={chatDraft}
              onDraftChange={setChatDraft}
              drawer
              matchSummary={drawerMatchSummary}
              onClose={() => setChatDrawerOpen(false)}
              closeLabel="Close chat drawer"
            />
          </div>
        </div>
      )}

      {/* Auth Modal / Bottom Sheet */}
      <AuthModal
        open={authModalOpen}
        onClose={closeAuthModal}
        onAuthenticated={handleAuthenticated}
      />

      {/* Sushi Toast Notification — strictly suppressed while blocking auth dialog or account sheet is open */}
      {toast && !authModalOpen && !accountMenuOpen && (
        <div
          role="status"
          aria-live="polite"
          className={`animate-kb-dialog fixed bottom-[88px] left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full px-4 py-2.5 text-center text-xs font-bold text-white shadow-xl lg:bottom-6 lg:left-auto lg:right-6 lg:translate-x-0 ${
            toast.tone === 'success'
              ? 'bg-[#0D5C3E]'
              : toast.tone === 'error'
              ? 'bg-[#E23744]'
              : 'bg-[#1C1C1C]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
