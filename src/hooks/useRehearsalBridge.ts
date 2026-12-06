import { useCallback, useEffect, useRef, useState } from 'react';

export const DEFAULT_REHEARSAL_API_URL = 'http://127.0.0.1:8000';
export const SAFE_CHAOS_DELAY_MS = 3000;
export const RECOVERY_BANNER_DURATION_MS = 4000;
export const HEALTHY_POLL_INTERVAL_MS = 2000;
export const ACTIVE_POLL_INTERVAL_MS = 1000;

export const SAFE_CHAOS_MODES = new Set<string>([
  'lunch_rush',
  'traffic_spike',
  'memory_hang',
  'cache_full',
]);

export const RISKY_CHAOS_MODES = new Set<string>([
  'crash_api',
  'buggy_release',
  'payment_down',
]);

export type ChaosSeverity = 'healthy' | 'safe_chaos' | 'risky_chaos' | 'recovering';
export type ChaosTriggerAction = 'lunch_rush' | 'crash_api' | 'reset_normal';

export interface ChaosState {
  mode: string;
  phase?: string;
  recovery_stage?: number;
  ai_score: number;
  grade: string;
  status_label: string;
  latency_ms?: number;
  error_rate?: number;
  active_orders?: number;
  order_api_down?: boolean;
  banner_text?: string | null;
  logs?: string[];
}

export interface TelemetryPayload {
  latency_ms: number;
  status_code: number;
  active_orders: number;
  message: string;
}

export interface StatusPillMeta {
  severity: ChaosSeverity;
  pulsing: boolean;
  text: string;
}

export interface ChaosBannerMeta {
  variant: 'safe_chaos' | 'risky_chaos' | 'recovering' | 'recovered';
  text: string;
}

export interface TelemetryBarMeta {
  severity: ChaosSeverity;
  recovered: boolean;
  latencyMs: number;
  latencyLabel: string;
}

export interface BridgeStateMeta {
  recoveryActive: boolean;
  usingFallbackEngine: boolean;
}

export interface RehearsalBridgeOptions {
  getActiveOrdersCount?: () => number;
  onStateChange?: (state: ChaosState, meta: BridgeStateMeta) => void;
  healthyPollIntervalMs?: number;
  activePollIntervalMs?: number;
  heartbeatIntervalMs?: number;
}

export interface RehearsalBridgeController {
  getState: () => ChaosState;
  isRecoveryActive: () => boolean;
  waitForChaosDelay: (ms?: number) => Promise<boolean>;
  cancelPendingDelays: () => void;
  triggerChaos: (action: ChaosTriggerAction) => Promise<ChaosState>;
  setOverride: (overrideState: ChaosState | null) => void;
  refresh: () => Promise<ChaosState>;
  sendTelemetry: (payload: TelemetryPayload) => Promise<boolean>;
  stop: () => void;
}

export const OFFLINE_FALLBACK_STATE: ChaosState = {
  mode: 'healthy',
  phase: 'healthy',
  recovery_stage: 0,
  ai_score: 98,
  grade: 'A',
  status_label: 'System Healthy',
  latency_ms: 110,
  error_rate: 0,
  active_orders: 0,
  order_api_down: false,
  banner_text: null,
  logs: [],
};

export function getRehearsalApiUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_REHEARSAL_API_URL
      : undefined;
  const raw = (envUrl && String(envUrl).trim()) || DEFAULT_REHEARSAL_API_URL;
  return raw.replace(/\/+$/, '');
}

export const REHEARSAL_API_URL = getRehearsalApiUrl();

export function getChaosSeverity(
  mode?: string | null,
  state?: Partial<ChaosState> | null
): ChaosSeverity {
  const normalized = (mode || 'healthy').trim().toLowerCase();
  const phase = (state?.phase || '').trim().toLowerCase();
  const stage = typeof state?.recovery_stage === 'number' ? state.recovery_stage : 0;

  if (normalized === 'recovering' || phase === 'recovering' || stage > 0) {
    return 'recovering';
  }
  if (RISKY_CHAOS_MODES.has(normalized) || state?.order_api_down === true) {
    return 'risky_chaos';
  }
  if (SAFE_CHAOS_MODES.has(normalized)) {
    return 'safe_chaos';
  }
  return 'healthy';
}

export function isSafeChaosMode(
  mode?: string | null,
  state?: Partial<ChaosState> | null
): boolean {
  return getChaosSeverity(mode, state) === 'safe_chaos';
}

export function isRiskyChaosMode(
  mode?: string | null,
  state?: Partial<ChaosState> | null
): boolean {
  return getChaosSeverity(mode, state) === 'risky_chaos';
}

export function isRecoveringMode(
  mode?: string | null,
  state?: Partial<ChaosState> | null
): boolean {
  return getChaosSeverity(mode, state) === 'recovering';
}

function formatMs(ms: number): string {
  return `${Math.max(0, Math.round(ms)).toLocaleString('en-US')}ms`;
}

export function getStatusPillMeta(state: ChaosState): StatusPillMeta {
  const severity = getChaosSeverity(state.mode, state);
  const score = typeof state.ai_score === 'number' ? Math.round(state.ai_score) : 98;

  if (severity === 'safe_chaos') {
    const label = state.status_label || 'High Load';
    return {
      severity,
      pulsing: true,
      text: `${label} • AI Score: ${score}/100`,
    };
  }

  if (severity === 'recovering') {
    const stage = state.recovery_stage || 1;
    const label = state.status_label || `Auto-Healing (${stage}/3)`;
    return {
      severity,
      pulsing: true,
      text: `${label} • AI Score: ${score}/100`,
    };
  }

  if (severity === 'risky_chaos') {
    const label = state.status_label || 'Service Degraded';
    return {
      severity,
      pulsing: true,
      text: `${label} • AI Score: ${score}/100`,
    };
  }

  return {
    severity: 'healthy',
    pulsing: false,
    text: `${state.status_label || 'System Healthy'} • AI Score: ${state.ai_score || 98}/100`,
  };
}

export function getTelemetryBarMeta(
  state: ChaosState,
  recoveryActive = false
): TelemetryBarMeta {
  const severity = getChaosSeverity(state.mode, state);
  const liveLatency =
    typeof state.latency_ms === 'number' && Number.isFinite(state.latency_ms)
      ? Math.round(state.latency_ms)
      : null;

  if (severity === 'risky_chaos') {
    const ms = liveLatency ?? 4200;
    const label = state.order_api_down
      ? `🔴 Response: TIMEOUT (${formatMs(ms)} · Order API 503)`
      : `🔴 Response: ${formatMs(ms)} (${state.status_label || 'Service Degraded'})`;
    return {
      severity,
      recovered: false,
      latencyMs: ms,
      latencyLabel: label,
    };
  }

  if (severity === 'safe_chaos') {
    const ms = liveLatency ?? 2450;
    const ordersInfo =
      typeof state.active_orders === 'number' && state.active_orders > 0
        ? ` · ${state.active_orders} Active Orders`
        : '';
    return {
      severity,
      recovered: false,
      latencyMs: ms,
      latencyLabel: `🐢 Response: ${formatMs(ms)} (${state.status_label || 'High Load'}${ordersInfo})`,
    };
  }

  if (severity === 'recovering') {
    const ms = liveLatency ?? 480;
    const stage = state.recovery_stage || 1;
    return {
      severity,
      recovered: false,
      latencyMs: ms,
      latencyLabel: `🔄 Response: ${formatMs(ms)} (Auto-Heal Stage ${stage}/3)`,
    };
  }

  const ms = liveLatency ?? (recoveryActive ? 115 : 110);
  return {
    severity: 'healthy',
    recovered: recoveryActive,
    latencyMs: ms,
    latencyLabel: `⚡ Response: ${formatMs(ms)}`,
  };
}

export function getChaosBannerMeta(
  state: ChaosState,
  recoveryActive = false
): ChaosBannerMeta | null {
  const severity = getChaosSeverity(state.mode, state);
  const customBanner =
    typeof state.banner_text === 'string' && state.banner_text.trim()
      ? state.banner_text.trim()
      : null;

  if (severity === 'recovering') {
    return {
      variant: 'recovering',
      text:
        customBanner ||
        `🔄 Stage ${state.recovery_stage || 1}/3: AI Auto-Scaling & Recovery in progress...`,
    };
  }

  if (severity === 'safe_chaos') {
    return {
      variant: 'safe_chaos',
      text:
        customBanner ||
        '⚠️ High Lunch Rush Load — Kitchen Queue Slowing Down (AI Auto-Scaling in progress...)',
    };
  }

  if (severity === 'risky_chaos') {
    return {
      variant: 'risky_chaos',
      text:
        customBanner ||
        '🚨 Payment/Order Service Disrupted — Order API Circuit Breaker Open (503)',
    };
  }

  if (recoveryActive) {
    const ms = typeof state.latency_ms === 'number' ? Math.round(state.latency_ms) : 115;
    return {
      variant: 'recovered',
      text: `✅ AI Auto-Scaled & Recovered — Speed back to ${ms}ms!`,
    };
  }

  return null;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function normalizeChaosState(data: Partial<ChaosState>): ChaosState {
  const mode = typeof data.mode === 'string' && data.mode ? data.mode : 'healthy';
  const severity = getChaosSeverity(mode, data);
  const defaultLatency =
    severity === 'risky_chaos'
      ? 4200
      : severity === 'safe_chaos'
      ? 2450
      : severity === 'recovering'
      ? 480
      : 110;

  return {
    mode,
    phase: typeof data.phase === 'string' && data.phase ? data.phase : severity,
    recovery_stage:
      typeof data.recovery_stage === 'number' && Number.isFinite(data.recovery_stage)
        ? data.recovery_stage
        : 0,
    ai_score:
      typeof data.ai_score === 'number' && Number.isFinite(data.ai_score)
        ? data.ai_score
        : 98,
    grade: typeof data.grade === 'string' && data.grade ? data.grade : 'A',
    status_label:
      typeof data.status_label === 'string' && data.status_label
        ? data.status_label
        : 'System Healthy',
    latency_ms:
      typeof data.latency_ms === 'number' && Number.isFinite(data.latency_ms)
        ? data.latency_ms
        : defaultLatency,
    error_rate:
      typeof data.error_rate === 'number' && Number.isFinite(data.error_rate)
        ? data.error_rate
        : 0,
    active_orders:
      typeof data.active_orders === 'number' && Number.isFinite(data.active_orders)
        ? data.active_orders
        : 0,
    order_api_down: Boolean(data.order_api_down),
    banner_text: typeof data.banner_text === 'string' ? data.banner_text : null,
    logs: Array.isArray(data.logs) ? data.logs.map((x) => String(x)) : [],
  };
}

export async function fetchChaosState(
  baseUrl: string = getRehearsalApiUrl()
): Promise<ChaosState | null> {
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/canteen/chaos-state`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      },
      1400
    );

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as Partial<ChaosState> | null;
    if (!data || typeof data !== 'object') {
      return null;
    }

    return normalizeChaosState(data);
  } catch {
    return null;
  }
}

export async function postChaosTrigger(
  action: ChaosTriggerAction,
  baseUrl: string = getRehearsalApiUrl()
): Promise<ChaosState | null> {
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/canteen/chaos/trigger`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action }),
      },
      2000
    );

    if (!res.ok) {
      return null;
    }

    const data = (await res.json().catch(() => null)) as Partial<ChaosState> | null;
    if (data && typeof data === 'object' && typeof data.mode === 'string') {
      return normalizeChaosState(data);
    }

    // Backend accepted the trigger; fetch the resulting chaos state immediately.
    return await fetchChaosState(baseUrl);
  } catch {
    return null;
  }
}

export async function sendTelemetry(
  payload: TelemetryPayload,
  baseUrl: string = getRehearsalApiUrl()
): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/canteen/telemetry`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latency_ms: Math.max(0, Math.round(payload.latency_ms)),
          status_code: payload.status_code,
          active_orders: Math.max(0, Math.round(payload.active_orders)),
          message: payload.message,
        }),
      },
      3000
    );
    return res.ok;
  } catch {
    return false;
  }
}

type FallbackPhase = 'healthy' | 'lunch_rush' | 'crash_api' | 'recovering';

function lerp(start: number, end: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return start + (end - start) * clamped;
}

/**
 * Starts REHEARSAL AI adaptive chaos-state polling (1s during active chaos/recovery, 2s when healthy),
 * kitchen telemetry heartbeat (5s), interruptible UI delays, and a client-side progressive fallback
 * state machine when the backend at REHEARSAL_API_URL is offline or lacks /canteen/chaos/* endpoints.
 */
export function startRehearsalBridge(
  options: RehearsalBridgeOptions = {}
): RehearsalBridgeController {
  const {
    getActiveOrdersCount = () => 0,
    onStateChange,
    healthyPollIntervalMs = HEALTHY_POLL_INTERVAL_MS,
    activePollIntervalMs = ACTIVE_POLL_INTERVAL_MS,
    heartbeatIntervalMs = 5000,
  } = options;

  const baseUrl = getRehearsalApiUrl();
  let currentState: ChaosState = { ...OFFLINE_FALLBACK_STATE };
  let manualOverride: ChaosState | null = null;
  let lastSeverity: ChaosSeverity = 'healthy';
  let recoveryActive = false;
  let recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let fallbackTickTimer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  // Client-side progressive fallback state machine
  let fallbackEngineActive = false;
  let fallbackPhase: FallbackPhase = 'healthy';
  let fallbackStartedAt = 0;
  let recoveryStartLatency = 2450;
  let recoveryHadOutage = false;
  const fallbackLogs: string[] = [];

  const pendingDelayResolvers = new Set<() => void>();

  const cancelPendingDelays = () => {
    for (const resolveNow of Array.from(pendingDelayResolvers)) {
      resolveNow();
    }
    pendingDelayResolvers.clear();
  };

  const clearRecoveryTimer = () => {
    if (recoveryTimer !== null) {
      globalThis.clearTimeout(recoveryTimer);
      recoveryTimer = null;
    }
  };

  const stopFallbackTicker = () => {
    if (fallbackTickTimer !== null) {
      globalThis.clearInterval(fallbackTickTimer);
      fallbackTickTimer = null;
    }
  };

  const appendFallbackLog = (msg: string) => {
    const stamp = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fallbackLogs.push(`[${stamp}] ${msg}`);
    if (fallbackLogs.length > 30) fallbackLogs.shift();
  };

  const notify = () => {
    if (stopped) return;
    onStateChange?.(currentState, {
      recoveryActive,
      usingFallbackEngine: fallbackEngineActive,
    });
  };

  const applyState = (next: ChaosState) => {
    if (stopped) return;

    const nextSeverity = getChaosSeverity(next.mode, next);
    currentState = next;

    if (
      (lastSeverity === 'safe_chaos' ||
        lastSeverity === 'risky_chaos' ||
        lastSeverity === 'recovering') &&
      nextSeverity === 'healthy'
    ) {
      cancelPendingDelays();
      recoveryActive = true;
      clearRecoveryTimer();
      recoveryTimer = globalThis.setTimeout(() => {
        recoveryTimer = null;
        recoveryActive = false;
        notify();
      }, RECOVERY_BANNER_DURATION_MS);
    } else if (nextSeverity !== 'healthy') {
      clearRecoveryTimer();
      recoveryActive = false;
      if (nextSeverity === 'risky_chaos') {
        cancelPendingDelays();
      }
    }

    lastSeverity = nextSeverity;
    notify();
  };

  const computeFallbackState = (): ChaosState => {
    const elapsedSec = Math.max(0, (Date.now() - fallbackStartedAt) / 1000);

    if (fallbackPhase === 'lunch_rush') {
      // 12-second progressive degradation: 180ms -> 850ms -> 2450ms; ai_score 98 -> 54
      const t = Math.min(1, elapsedSec / 12);
      const latencyMs =
        elapsedSec <= 6
          ? Math.round(lerp(180, 850, elapsedSec / 6))
          : Math.round(lerp(850, 2450, (elapsedSec - 6) / 6));
      const activeOrders = Math.round(lerp(12, 100, t));
      const aiScore = Math.round(lerp(98, 54, t));
      const statusLabel =
        elapsedSec < 3 ? 'System Healthy' : elapsedSec < 8 ? 'Elevated Load' : 'High Load';
      const grade = aiScore >= 85 ? 'A' : aiScore >= 70 ? 'B' : 'C';

      return {
        mode: 'traffic_spike',
        phase: t < 1 ? 'degrading' : 'peak_load',
        recovery_stage: 0,
        ai_score: aiScore,
        grade,
        status_label: statusLabel,
        latency_ms: latencyMs,
        error_rate: 0,
        active_orders: activeOrders,
        order_api_down: false,
        banner_text: `⚠️ High Lunch Rush Load (${latencyMs}ms · ${activeOrders} active orders) — AI Auto-Scaling in progress...`,
        logs: [...fallbackLogs],
      };
    }

    if (fallbackPhase === 'crash_api') {
      // 5-second cascade into Order API outage (503)
      const t = Math.min(1, elapsedSec / 5);
      const latencyMs = Math.round(lerp(450, 4200, t));
      const aiScore = Math.round(lerp(72, 18, t));
      const apiDown = elapsedSec >= 1.5;
      const errorRate = apiDown ? Number(lerp(0.55, 1.0, (elapsedSec - 1.5) / 3.5).toFixed(2)) : 0.15;

      return {
        mode: 'payment_down',
        phase: t < 1 ? 'cascading' : 'outage',
        recovery_stage: 0,
        ai_score: aiScore,
        grade: aiScore >= 50 ? 'D' : 'F',
        status_label: 'Service Degraded',
        latency_ms: latencyMs,
        error_rate: errorRate,
        active_orders: Math.max(getActiveOrdersCount(), 45),
        order_api_down: apiDown,
        banner_text:
          '🚨 Payment/Order Service Disrupted — Order API returning HTTP 503 (Awaiting Recovery)',
        logs: [...fallbackLogs],
      };
    }

    if (fallbackPhase === 'recovering') {
      // 10-second 3-stage recovery: 0-3.5s (Stage 1), 3.5-7s (Stage 2), 7-10s (Stage 3), >=10s (Healthy)
      if (elapsedSec < 3.5) {
        const t = elapsedSec / 3.5;
        const latencyMs = Math.round(lerp(recoveryStartLatency, 1200, t));
        const aiScore = Math.round(lerp(recoveryHadOutage ? 24 : 54, 62, t));
        return {
          mode: 'recovering',
          phase: 'recovering',
          recovery_stage: 1,
          ai_score: aiScore,
          grade: 'C',
          status_label: 'Recovering (1/3)',
          latency_ms: latencyMs,
          error_rate: recoveryHadOutage ? 0.35 : 0,
          active_orders: Math.round(lerp(100, 42, t)),
          order_api_down: recoveryHadOutage,
          banner_text: 'Stage 1/3: Draining 100-order kitchen backlog...',
          logs: [...fallbackLogs],
        };
      }

      if (elapsedSec < 7.0) {
        const t = (elapsedSec - 3.5) / 3.5;
        const latencyMs = Math.round(lerp(1200, 480, t));
        const aiScore = Math.round(lerp(62, 82, t));
        return {
          mode: 'recovering',
          phase: 'recovering',
          recovery_stage: 2,
          ai_score: aiScore,
          grade: 'B',
          status_label: 'Recovering (2/3)',
          latency_ms: latencyMs,
          error_rate: 0,
          active_orders: Math.round(lerp(42, 14, t)),
          order_api_down: false,
          banner_text:
            'Stage 2/3: Closing circuit breaker & restoring Order API (clearing 503s)...',
          logs: [...fallbackLogs],
        };
      }

      if (elapsedSec < 10.0) {
        const t = (elapsedSec - 7.0) / 3.0;
        const latencyMs = Math.round(lerp(480, 150, t));
        const aiScore = Math.round(lerp(82, 94, t));
        return {
          mode: 'recovering',
          phase: 'recovering',
          recovery_stage: 3,
          ai_score: aiScore,
          grade: 'A',
          status_label: 'Recovering (3/3)',
          latency_ms: latencyMs,
          error_rate: 0,
          active_orders: getActiveOrdersCount(),
          order_api_down: false,
          banner_text: 'Stage 3/3: Auto-scaling stabilized — verifying baseline health...',
          logs: [...fallbackLogs],
        };
      }

      // Settled into healthy
      fallbackEngineActive = false;
      fallbackPhase = 'healthy';
      stopFallbackTicker();
      appendFallbackLog('Recovery complete — baseline speed restored (115ms, AI Score 98)');
      return {
        ...OFFLINE_FALLBACK_STATE,
        latency_ms: 115,
        ai_score: 98,
        active_orders: getActiveOrdersCount(),
        logs: [...fallbackLogs],
      };
    }

    return {
      ...OFFLINE_FALLBACK_STATE,
      active_orders: getActiveOrdersCount(),
      logs: [...fallbackLogs],
    };
  };

  const startFallbackPhase = (phase: FallbackPhase) => {
    fallbackEngineActive = true;
    fallbackPhase = phase;
    fallbackStartedAt = Date.now();
    stopFallbackTicker();

    if (phase === 'lunch_rush') {
      appendFallbackLog('Triggered Lunch Rush: progressive 12s load ramp started');
    } else if (phase === 'crash_api') {
      appendFallbackLog('Triggered Order API Crash: 5s failure cascade started');
    } else if (phase === 'recovering') {
      appendFallbackLog('Triggered Step-by-Step Recovery: 10s 3-stage auto-heal started');
    }

    applyState(computeFallbackState());

    if (phase !== 'healthy') {
      fallbackTickTimer = globalThis.setInterval(() => {
        if (stopped || !fallbackEngineActive) {
          stopFallbackTicker();
          return;
        }
        applyState(computeFallbackState());
      }, 500);
    } else {
      fallbackEngineActive = false;
    }
  };

  const scheduleNextPoll = () => {
    if (stopped) return;
    if (pollTimer !== null) {
      globalThis.clearTimeout(pollTimer);
      pollTimer = null;
    }
    const severity = getChaosSeverity(currentState.mode, currentState);
    const delay =
      severity === 'healthy' && !recoveryActive
        ? healthyPollIntervalMs
        : activePollIntervalMs;

    pollTimer = globalThis.setTimeout(() => {
      void refresh();
    }, delay);
  };

  const refresh = async (): Promise<ChaosState> => {
    if (stopped) return currentState;

    if (manualOverride) {
      scheduleNextPoll();
      return manualOverride;
    }

    if (fallbackEngineActive) {
      const next = computeFallbackState();
      applyState(next);
      scheduleNextPoll();
      return next;
    }

    const remote = await fetchChaosState(baseUrl);
    if (remote) {
      applyState(remote);
    } else {
      applyState({
        ...OFFLINE_FALLBACK_STATE,
        active_orders: getActiveOrdersCount(),
      });
    }

    scheduleNextPoll();
    return currentState;
  };

  const triggerChaos = async (action: ChaosTriggerAction): Promise<ChaosState> => {
    if (stopped) return currentState;
    manualOverride = null;

    const remoteState = await postChaosTrigger(action, baseUrl);
    if (remoteState) {
      fallbackEngineActive = false;
      fallbackPhase = 'healthy';
      stopFallbackTicker();
      applyState(remoteState);
      scheduleNextPoll();
      return remoteState;
    }

    // Backend unreachable or lacks /canteen/chaos/trigger: run local progressive state machine
    if (action === 'lunch_rush') {
      startFallbackPhase('lunch_rush');
    } else if (action === 'crash_api') {
      startFallbackPhase('crash_api');
    } else {
      const currentlyHealthy =
        getChaosSeverity(currentState.mode, currentState) === 'healthy' &&
        !fallbackEngineActive;
      if (currentlyHealthy) {
        fallbackEngineActive = false;
        fallbackPhase = 'healthy';
        stopFallbackTicker();
        applyState({
          ...OFFLINE_FALLBACK_STATE,
          active_orders: getActiveOrdersCount(),
        });
      } else {
        recoveryStartLatency = Math.max(
          800,
          typeof currentState.latency_ms === 'number' ? currentState.latency_ms : 2450
        );
        recoveryHadOutage =
          Boolean(currentState.order_api_down) ||
          getChaosSeverity(currentState.mode, currentState) === 'risky_chaos';
        startFallbackPhase('recovering');
      }
    }

    scheduleNextPoll();
    return currentState;
  };

  const waitForChaosDelay = (ms?: number): Promise<boolean> => {
    const severity = getChaosSeverity(currentState.mode, currentState);
    if (stopped || (severity !== 'safe_chaos' && severity !== 'recovering')) {
      return Promise.resolve(false);
    }

    const effectiveMs =
      typeof ms === 'number'
        ? ms
        : Math.min(
            SAFE_CHAOS_DELAY_MS,
            Math.max(400, currentState.latency_ms ?? SAFE_CHAOS_DELAY_MS)
          );

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (completedFullDelay: boolean) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        pendingDelayResolvers.delete(cancelEarly);
        resolve(completedFullDelay);
      };

      const cancelEarly = () => finish(false);
      pendingDelayResolvers.add(cancelEarly);
      const timer = globalThis.setTimeout(() => finish(true), effectiveMs);
    });
  };

  const setOverride = (overrideState: ChaosState | null) => {
    if (stopped) return;
    manualOverride = overrideState;
    fallbackEngineActive = false;
    stopFallbackTicker();
    if (overrideState) {
      clearRecoveryTimer();
      recoveryActive = false;
      currentState = overrideState;
      lastSeverity = getChaosSeverity(overrideState.mode, overrideState);
      if (lastSeverity !== 'safe_chaos' && lastSeverity !== 'recovering') {
        cancelPendingDelays();
      }
      notify();
      scheduleNextPoll();
      return;
    }

    cancelPendingDelays();
    clearRecoveryTimer();
    recoveryActive = false;
    currentState = { ...OFFLINE_FALLBACK_STATE };
    lastSeverity = 'healthy';
    notify();
    scheduleNextPoll();
  };

  const emitHeartbeat = () => {
    if (stopped) return;
    const activeOrders = Math.max(0, getActiveOrdersCount());
    const barMeta = getTelemetryBarMeta(currentState, recoveryActive);
    void sendTelemetry(
      {
        latency_ms: barMeta.latencyMs,
        status_code: currentState.order_api_down ? 503 : 200,
        active_orders: activeOrders,
        message: 'Canteen kitchen heartbeat',
      },
      baseUrl
    );
  };

  void refresh();
  emitHeartbeat();

  const heartbeatTimer = globalThis.setInterval(() => {
    emitHeartbeat();
  }, heartbeatIntervalMs);

  return {
    getState: () => currentState,
    isRecoveryActive: () => recoveryActive,
    waitForChaosDelay,
    cancelPendingDelays,
    triggerChaos,
    setOverride,
    refresh,
    sendTelemetry: (payload: TelemetryPayload) => sendTelemetry(payload, baseUrl),
    stop: () => {
      stopped = true;
      cancelPendingDelays();
      clearRecoveryTimer();
      stopFallbackTicker();
      if (pollTimer !== null) {
        globalThis.clearTimeout(pollTimer);
        pollTimer = null;
      }
      globalThis.clearInterval(heartbeatTimer);
    },
  };
}

/**
 * React hook wrapper around the REHEARSAL AI monitoring & chaos bridge.
 */
export function useRehearsalBridge(getActiveOrdersCount?: () => number) {
  const [chaosState, setChaosState] = useState<ChaosState>(OFFLINE_FALLBACK_STATE);
  const [recoveryActive, setRecoveryActive] = useState<boolean>(false);
  const activeOrdersFnRef = useRef(getActiveOrdersCount);
  const controllerRef = useRef<RehearsalBridgeController | null>(null);
  activeOrdersFnRef.current = getActiveOrdersCount;

  useEffect(() => {
    const controller = startRehearsalBridge({
      getActiveOrdersCount: () => activeOrdersFnRef.current?.() ?? 0,
      onStateChange: (next, meta) => {
        setChaosState(next);
        setRecoveryActive(meta.recoveryActive);
      },
    });
    controllerRef.current = controller;
    return () => {
      controller.stop();
      controllerRef.current = null;
    };
  }, []);

  const reportTelemetry = useCallback((payload: TelemetryPayload) => {
    return sendTelemetry(payload);
  }, []);

  const triggerChaos = useCallback((action: ChaosTriggerAction) => {
    if (controllerRef.current) {
      return controllerRef.current.triggerChaos(action);
    }
    return Promise.resolve(OFFLINE_FALLBACK_STATE);
  }, []);

  const waitForChaosDelay = useCallback((ms?: number) => {
    return controllerRef.current
      ? controllerRef.current.waitForChaosDelay(ms)
      : Promise.resolve(false);
  }, []);

  const severity = getChaosSeverity(chaosState.mode, chaosState);
  const pillMeta = getStatusPillMeta(chaosState);
  const bannerMeta = getChaosBannerMeta(chaosState, recoveryActive);
  const telemetryBarMeta = getTelemetryBarMeta(chaosState, recoveryActive);

  return {
    chaosState,
    severity,
    recoveryActive,
    pillMeta,
    bannerMeta,
    telemetryBarMeta,
    isSafeChaos: severity === 'safe_chaos',
    isRiskyChaos: severity === 'risky_chaos',
    isRecovering: severity === 'recovering',
    orderApiDown: Boolean(chaosState.order_api_down),
    triggerChaos,
    waitForChaosDelay,
    sendTelemetry: reportTelemetry,
  };
}

export default useRehearsalBridge;
