"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AudioPlayerBar, type ActivePlayback } from "./AudioPlayerBar";
import { CatalogBrowser } from "./CatalogBrowser";
import { ManifestStatusPanel } from "./ManifestStatusPanel";
import {
  IconActivity,
  IconAlertCircle,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconExternalLink,
  IconLink,
  IconLock,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconServer,
  IconShield,
  IconTrash,
  IconUser,
} from "./icons";
import type {
  AddonStream,
  AdminManifestResponse,
  NormalizedTrack,
  VercelSyncPayload,
} from "./types";

const SESSION_STORAGE_KEY = "mendut_admin_password";

type AccountHealthStatus =
  | "healthy"
  | "rate_limited"
  | "expired"
  | "error"
  | "timeout";

interface AccountHealthResult {
  index: number;
  label: string;
  countryCode: string;
  status: AccountHealthStatus;
  httpStatus: number | null;
  latencyMs: number;
  detail: string;
}

interface HealthSummary {
  total: number;
  healthy: number;
  rateLimited: number;
  expired: number;
  error: number;
  checkedAt: string;
}

interface HealthResponse {
  summary: HealthSummary;
  results: AccountHealthResult[];
}

interface SessionAccount {
  id: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  countryCode: string;
  source: "device" | "manual";
}

interface DeviceStartResponse {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresIn: number;
  interval: number;
}

interface DevicePollResponse {
  status: "pending" | "authorized";
  slowDown?: boolean;
  account?: {
    id: string;
    clientId?: string;
    clientSecret?: string;
    refreshToken?: string;
    countryCode: string;
  };
  accountSummary?: {
    id: string;
    userId: string | null;
    username: string | null;
    countryCode: string;
  };
  savedToVercel?: boolean;
  redeployTriggered?: boolean;
  totalAccounts?: number;
  saveError?: string;
  mergedAccountsJson?: string;
}

interface VercelSyncResponse {
  ok?: boolean;
  message?: string;
  deploymentUrl?: string;
  redeployTriggered?: boolean;
  neteaseApiUrlSynced?: boolean;
  instructions?: string;
  tidalAccountsJson?: string;
  error?: string;
}

function formatCheckedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}

function getHealthBadge(status: AccountHealthStatus): {
  label: string;
  classes: string;
  dotClass: string;
} {
  switch (status) {
    case "healthy":
      return {
        label: "Aktif",
        classes:
          "bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
        dotClass: "bg-emerald-600",
      };
    case "rate_limited":
      return {
        label: "Rate Limit 429",
        classes:
          "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
        dotClass: "bg-amber-600",
      };
    case "expired":
      return {
        label: "Expired",
        classes:
          "bg-[var(--status-err-bg)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
        dotClass: "bg-red-600",
      };
    case "timeout":
    case "error":
    default:
      return {
        label: "Error / Timeout",
        classes:
          "bg-[var(--bg-subtle)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
        dotClass: "bg-red-600",
      };
  }
}

function recalculateSummary(
  results: AccountHealthResult[],
  checkedAt: string
): HealthSummary {
  let healthy = 0;
  let rateLimited = 0;
  let expired = 0;
  let error = 0;
  for (const item of results) {
    if (item.status === "healthy") healthy += 1;
    else if (item.status === "rate_limited") rateLimited += 1;
    else if (item.status === "expired") expired += 1;
    else error += 1;
  }
  return {
    total: results.length,
    healthy,
    rateLimited,
    expired,
    error,
    checkedAt,
  };
}

function openCenteredPopup(
  url: string,
  title: string,
  w = 520,
  h = 720
): Window | null {
  if (typeof window === "undefined") return null;

  const dualScreenLeft =
    window.screenLeft !== undefined ? window.screenLeft : window.screenX;
  const dualScreenTop =
    window.screenTop !== undefined ? window.screenTop : window.screenY;

  const width =
    window.innerWidth ||
    document.documentElement.clientWidth ||
    screen.width;
  const height =
    window.innerHeight ||
    document.documentElement.clientHeight ||
    screen.height;

  const left = Math.max(0, Math.floor((width - w) / 2 + dualScreenLeft));
  const top = Math.max(0, Math.floor((height - h) / 2 + dualScreenTop));

  const popup = window.open(
    url,
    title,
    `scrollbars=yes,width=${w},height=${h},top=${top},left=${left},resizable=yes`
  );

  if (popup && typeof window.focus === "function") {
    try {
      popup.focus();
    } catch {
      // ignore
    }
  }

  return popup;
}

export function AdminPanel() {
  const [adminPassword, setAdminPassword] = useState<string>("");
  const [passwordInput, setPasswordInput] = useState<string>("");
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [healthLoading, setHealthLoading] = useState<boolean>(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthSummary, setHealthSummary] = useState<HealthSummary | null>(null);
  const [healthResults, setHealthResults] = useState<AccountHealthResult[]>([]);
  const [expiredCleanedNotice, setExpiredCleanedNotice] = useState<string | null>(
    null
  );

  const [sessionAccounts, setSessionAccounts] = useState<SessionAccount[]>([]);
  const [removedServerIds, setRemovedServerIds] = useState<string[]>([]);

  // Tidal Auto-Flow state
  const [cardOpen, setCardOpen] = useState<boolean>(true);
  const [addMode, setAddMode] = useState<"auto" | "manual">("auto");
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(true);

  // Flow execution state
  const [flowState, setFlowState] = useState<
    "idle" | "starting" | "waiting_user" | "success" | "error"
  >("idle");
  const flowStateRef = useRef<"idle" | "starting" | "waiting_user" | "success" | "error">("idle");
  const [flowMessage, setFlowMessage] = useState<string | null>(null);
  const [flowError, setFlowError] = useState<string | null>(null);
  const [popupBlocked, setPopupBlocked] = useState<boolean>(false);
  const [popupClosedEarly, setPopupClosedEarly] = useState<boolean>(false);
  const [activeUserCode, setActiveUserCode] = useState<string | null>(null);
  const [activeVerificationUrl, setActiveVerificationUrl] = useState<
    string | null
  >(null);
  const [codeCopied, setCodeCopied] = useState<boolean>(false);

  const updateFlowState = useCallback(
    (next: "idle" | "starting" | "waiting_user" | "success" | "error") => {
      flowStateRef.current = next;
      setFlowState(next);
    },
    []
  );

  // Success summary from auto flow
  const [flowSuccessData, setFlowSuccessData] = useState<{
    accountSummary?: {
      id: string;
      userId: string | null;
      username: string | null;
      countryCode: string;
    };
    savedToVercel: boolean;
    redeployTriggered: boolean;
    totalAccounts?: number;
    saveError?: string;
    mergedAccountsJson?: string;
  } | null>(null);

  // Manual fallback JSON copy
  const [fallbackCopied, setFallbackCopied] = useState<boolean>(false);

  // Ref tracking
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const popupCheckTimerRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );

  // Manual add state
  const [manualId, setManualId] = useState<string>("");
  const [manualClientId, setManualClientId] = useState<string>("");
  const [manualClientSecret, setManualClientSecret] = useState<string>("");
  const [manualRefreshToken, setManualRefreshToken] = useState<string>("");
  const [manualCountryCode, setManualCountryCode] = useState<string>("US");
  const [manualError, setManualError] = useState<string | null>(null);

  // Vercel Sync state
  const [neteaseApiUrlInput, setNeteaseApiUrlInput] = useState<string>("");
  const [syncLoading, setSyncLoading] = useState<boolean>(false);
  const [syncResult, setSyncResult] = useState<{
    ok: boolean;
    message: string;
    fallbackJson?: string;
    deploymentUrl?: string;
  } | null>(null);

  // Admin Manifest & Catalog Workspace state
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<
    "pool" | "catalog"
  >("pool");
  const [manifestInfo, setManifestInfo] =
    useState<AdminManifestResponse | null>(null);
  const [manifestLoading, setManifestLoading] = useState<boolean>(false);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);

  const stopAllPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (popupCheckTimerRef.current) {
      clearInterval(popupCheckTimerRef.current);
      popupCheckTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAllPolling();
      if (popupRef.current && !popupRef.current.closed) {
        popupRef.current.close();
      }
    };
  }, [stopAllPolling]);

  const loadAdminManifest = useCallback(async (password: string) => {
    setManifestLoading(true);
    setManifestError(null);
    try {
      const res = await fetch("/api/admin/manifest", {
        cache: "no-store",
        headers: {
          "x-admin-password": password,
        },
      });
      const data = (await res.json().catch(() => ({}))) as Partial<
        AdminManifestResponse
      > & { error?: string; message?: string };

      if (!res.ok || !data.manifestUrl || !data.baseUrl) {
        throw new Error(
          data.message || data.error || `Gagal memuat manifest (${res.status})`
        );
      }

      setManifestInfo(data as AdminManifestResponse);
    } catch (err) {
      setManifestError(
        err instanceof Error
          ? err.message
          : "Tidak dapat memuat private manifest URL."
      );
    } finally {
      setManifestLoading(false);
    }
  }, []);

  const handleFallbackToLossless = useCallback(
    async (track: NormalizedTrack, reason: string) => {
      if (!manifestInfo?.streamBaseUrl) return;
      try {
        const res = await fetch(
          `${manifestInfo.streamBaseUrl}/${encodeURIComponent(track.id)}?quality=LOSSLESS&atmos=off`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const stream = (await res.json()) as AddonStream;
        if (!stream.url) return;

        setPlayback({
          track,
          stream,
          fallbackNotice: `${reason} Playing 16-bit / 44.1 kHz Lossless CDN fallback.`,
        });
      } catch {
        // Keep current playback state if fallback fails.
      }
    },
    [manifestInfo]
  );

  const runHealthCheck = useCallback(
    async (
      password: string,
      accountsOverride?: SessionAccount[],
      isInitialAuth = false
    ): Promise<boolean> => {
      if (isInitialAuth) {
        setAuthLoading(true);
        setAuthError(null);
      } else {
        setHealthLoading(true);
        setHealthError(null);
      }
      setExpiredCleanedNotice(null);

      try {
        const payload =
          accountsOverride && accountsOverride.length > 0
            ? {
                accounts: accountsOverride.map((acc) => ({
                  id: acc.id,
                  clientId: acc.clientId,
                  clientSecret: acc.clientSecret,
                  refreshToken: acc.refreshToken,
                  countryCode: acc.countryCode,
                })),
              }
            : {};

        const res = await fetch("/api/admin/tidal-auth/health", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-admin-password": password,
          },
          cache: "no-store",
          body: JSON.stringify(payload),
        });

        const data = (await res.json().catch(() => ({}))) as Partial<HealthResponse> & {
          error?: string;
          message?: string;
        };

        if (res.status === 401) {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
          setAuthenticated(false);
          setAdminPassword("");
          setManifestInfo(null);
          setPlayback(null);
          setAuthError(data.message || "Password admin tidak valid.");
          return false;
        }

        if (res.status === 503) {
          setAuthenticated(false);
          setAuthError(
            data.message || "ADMIN_PASSWORD belum dikonfigurasi di server."
          );
          return false;
        }

        if (!res.ok) {
          const msg =
            data.message || data.error || `Gagal memeriksa kesehatan (${res.status})`;
          if (isInitialAuth) {
            setAuthError(msg);
          } else {
            setHealthError(msg);
          }
          return false;
        }

        sessionStorage.setItem(SESSION_STORAGE_KEY, password);
        setAdminPassword(password);
        setAuthenticated(true);
        if (data.summary && Array.isArray(data.results)) {
          setHealthSummary(data.summary);
          setHealthResults(data.results);
        }
        if (isInitialAuth) {
          void loadAdminManifest(password);
        }
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Tidak dapat terhubung ke endpoint admin.";
        if (isInitialAuth) {
          setAuthError(msg);
        } else {
          setHealthError(msg);
        }
        return false;
      } finally {
        setAuthLoading(false);
        setHealthLoading(false);
      }
    },
    [loadAdminManifest]
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const saved = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        void runHealthCheck(saved, undefined, true);
      } else {
        setAuthLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [runHealthCheck]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passwordInput.trim();
    if (!trimmed) {
      setAuthError("Masukkan password admin terlebih dahulu.");
      return;
    }
    const ok = await runHealthCheck(trimmed, undefined, true);
    if (ok) {
      setPasswordInput("");
    }
  };

  const handleLockSession = () => {
    stopAllPolling();
    if (popupRef.current && !popupRef.current.closed) {
      popupRef.current.close();
    }
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setAdminPassword("");
    setAuthenticated(false);
    setHealthSummary(null);
    setHealthResults([]);
    setSessionAccounts([]);
    setRemovedServerIds([]);
    setNeteaseApiUrlInput("");
    setSyncResult(null);
    setAuthError(null);
    setManifestInfo(null);
    setManifestError(null);
    setPlayback(null);
    setActiveWorkspaceTab("pool");
  };

  const syncPoolToVercel = useCallback(
    async (
      accountsToMerge: SessionAccount[],
      removeIds: string[],
      neteaseApiUrl?: string
    ): Promise<boolean> => {
      setSyncLoading(true);
      setSyncResult(null);
      setFallbackCopied(false);

      try {
        const trimmedNeteaseUrl = neteaseApiUrl?.trim();
        const payload: VercelSyncPayload =
          accountsToMerge.length === 0 &&
          removeIds.length === 0 &&
          trimmedNeteaseUrl
            ? { neteaseApiUrl: trimmedNeteaseUrl }
            : {
                accounts: accountsToMerge.map((acc) => ({
                  id: acc.id,
                  clientId: acc.clientId,
                  clientSecret: acc.clientSecret,
                  refreshToken: acc.refreshToken,
                  countryCode: acc.countryCode,
                })),
                removeIds,
                merge: true,
                ...(trimmedNeteaseUrl
                  ? { neteaseApiUrl: trimmedNeteaseUrl }
                  : {}),
              };

        const res = await fetch("/api/admin/vercel-sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-admin-password": adminPassword,
          },
          cache: "no-store",
          body: JSON.stringify(payload),
        });

        const data = (await res.json().catch(() => ({}))) as VercelSyncResponse;

        if (!res.ok) {
          const fallbackJson = data.tidalAccountsJson;
          setSyncResult({
            ok: false,
            message:
              data.message ||
              data.instructions ||
              data.error ||
              `Sinkronisasi Vercel gagal (${res.status})`,
            fallbackJson,
          });
          return false;
        }

        setRemovedServerIds([]);
        const baseSuccessMessage =
          data.message ||
          "Environment Vercel berhasil disinkronkan dan redeploy telah dipicu. Perubahan aktif setelah build selesai (~1-2 menit).";
        setSyncResult({
          ok: true,
          message: data.neteaseApiUrlSynced
            ? `${baseSuccessMessage} (NETEASE_API_URL disinkronkan)`
            : baseSuccessMessage,
          deploymentUrl: data.deploymentUrl,
          fallbackJson: data.tidalAccountsJson,
        });
        return true;
      } catch (err) {
        setSyncResult({
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : "Tidak dapat menghubungi endpoint vercel-sync.",
        });
        return false;
      } finally {
        setSyncLoading(false);
      }
    },
    [adminPassword]
  );

  const hasUnhealthyAccounts = useMemo(
    () =>
      healthResults.some(
        (item) => item.status === "expired" || item.status === "error"
      ),
    [healthResults]
  );

  const handleCleanUnhealthy = async () => {
    const unhealthyLabels = healthResults
      .filter((item) => item.status === "expired" || item.status === "error")
      .map((item) => item.label);
    if (unhealthyLabels.length === 0) return;

    const unhealthySet = new Set(unhealthyLabels);
    const filteredResults = healthResults.filter(
      (item) => !unhealthySet.has(item.label)
    );

    setHealthResults(filteredResults);
    if (healthSummary) {
      setHealthSummary(
        recalculateSummary(filteredResults, healthSummary.checkedAt)
      );
    }

    const nextSessionAccounts = sessionAccounts.filter(
      (acc) => !unhealthySet.has(acc.id)
    );
    if (sessionAccounts.length > 0) {
      setSessionAccounts(nextSessionAccounts);
    }

    const nextRemoved = Array.from(
      new Set([...removedServerIds, ...unhealthyLabels])
    );
    setRemovedServerIds(nextRemoved);

    const synced = await syncPoolToVercel(nextSessionAccounts, nextRemoved);
    if (synced) {
      setExpiredCleanedNotice(
        `${unhealthyLabels.length} akun bermasalah dihapus dari TIDAL_ACCOUNTS Vercel & redeploy dipicu.`
      );
    } else {
      setExpiredCleanedNotice(
        `${unhealthyLabels.length} akun bermasalah dihapus dari daftar lokal. Periksa status sinkronisasi Vercel di bawah.`
      );
    }
  };

  const handleDeleteServerAccount = async (label: string) => {
    const filteredResults = healthResults.filter(
      (item) => item.label !== label
    );
    setHealthResults(filteredResults);
    if (healthSummary) {
      setHealthSummary(
        recalculateSummary(filteredResults, healthSummary.checkedAt)
      );
    }

    const nextSessionAccounts = sessionAccounts.filter(
      (acc) => acc.id !== label
    );
    if (sessionAccounts.length > 0) {
      setSessionAccounts(nextSessionAccounts);
    }

    const nextRemoved = Array.from(new Set([...removedServerIds, label]));
    setRemovedServerIds(nextRemoved);

    const synced = await syncPoolToVercel(nextSessionAccounts, nextRemoved);
    if (synced) {
      setExpiredCleanedNotice(
        `Akun ${label} dihapus dari TIDAL_ACCOUNTS Vercel & redeploy dipicu.`
      );
    }
  };

  const handleRemoveSessionAccount = (id: string) => {
    setSessionAccounts((prev) => prev.filter((acc) => acc.id !== id));
  };

  /**
   * Auto-Flow Polling Function
   */
  const pollDeviceToken = useCallback(
    async (deviceCode: string, autoSave: boolean) => {
      try {
        const res = await fetch("/api/admin/tidal-auth/device", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-admin-password": adminPassword,
          },
          cache: "no-store",
          body: JSON.stringify({
            action: "poll",
            deviceCode,
            autoSave,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as Partial<DevicePollResponse> & {
          error?: string;
          message?: string;
        };

        if (!res.ok) {
          stopAllPolling();
          updateFlowState("error");
          setFlowError(
            data.message || data.error || `Polling gagal (${res.status})`
          );
          return;
        }

        if (data.status === "pending") {
          updateFlowState("waiting_user");
          setFlowMessage(
            autoSave
              ? "Menunggu otorisasi di popup Tidal (akan otomatis simpan & redeploy ke Vercel setelah selesai)..."
              : "Menunggu Anda login dan memberikan konfirmasi di halaman Tidal..."
          );
          return;
        }

        if (data.status === "authorized" && (data.account || data.accountSummary)) {
          stopAllPolling();
          setPopupClosedEarly(false);

          // Auto-close popup immediately upon authorization
          if (popupRef.current && !popupRef.current.closed) {
            try {
              popupRef.current.close();
            } catch {
              // ignore
            }
          }

          if (
            data.account &&
            data.account.refreshToken &&
            data.account.refreshToken !== "[REDACTED]" &&
            data.account.clientSecret &&
            data.account.clientSecret !== "[REDACTED]"
          ) {
            const authorizedAccount: SessionAccount = {
              id: data.account.id,
              clientId: data.account.clientId ?? "",
              clientSecret: data.account.clientSecret,
              refreshToken: data.account.refreshToken,
              countryCode: data.account.countryCode,
              source: "device",
            };

            // Append to local session state
            setSessionAccounts((prev) => {
              const exists = prev.some((acc) => acc.id === authorizedAccount.id);
              return exists ? prev : [...prev, authorizedAccount];
            });
          }

          setFlowSuccessData({
            accountSummary: data.accountSummary || {
              id: data.account?.id ?? "tidal-account",
              userId: null,
              username: null,
              countryCode: data.account?.countryCode ?? "US",
            },
            savedToVercel: data.savedToVercel === true,
            redeployTriggered: data.redeployTriggered === true,
            totalAccounts: data.totalAccounts,
            saveError: data.saveError,
            mergedAccountsJson: data.mergedAccountsJson,
          });

          updateFlowState("success");
          setFlowMessage("Otorisasi Tidal berhasil!");

          // Only refresh health check immediately if not waiting on a Vercel redeploy;
          // otherwise the running container still serves the pre-redeploy env vars.
          if (!data.redeployTriggered) {
            void runHealthCheck(adminPassword);
          }
        }
      } catch (err) {
        stopAllPolling();
        updateFlowState("error");
        setFlowError(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memeriksa status otorisasi."
        );
      }
    },
    [adminPassword, runHealthCheck, stopAllPolling, updateFlowState]
  );

  /**
   * One-Click "Login dengan Tidal" Handler
   * ANTI-POPUP-BLOCKER: Opens popup synchronously BEFORE awaiting any API request.
   */
  const handleStartTidalLogin = async () => {
    stopAllPolling();
    setFlowError(null);
    setFlowSuccessData(null);
    setPopupBlocked(false);
    setPopupClosedEarly(false);
    setActiveUserCode(null);
    setActiveVerificationUrl(null);
    updateFlowState("starting");
    setFlowMessage("Membuka jendela autentikasi Tidal...");

    // 1. Open blank popup SYNCHRONOUSLY to prevent popup blocker
    const popup = openCenteredPopup("about:blank", "tidal_oauth_popup", 520, 720);
    popupRef.current = popup;

    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      setPopupBlocked(true);
    } else {
      try {
        popup.document.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="utf-8">
              <title>Menghubungkan ke Tidal</title>
              <style>
                body {
                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                  display: flex;
                  flex-direction: column;
                  align-items: center;
                  justify-content: center;
                  height: 100vh;
                  margin: 0;
                  background: #0f1117;
                  color: #e5e7eb;
                  text-align: center;
                  padding: 24px;
                  box-sizing: border-box;
                }
                .spinner {
                  width: 32px;
                  height: 32px;
                  border: 3px solid rgba(255,255,255,0.12);
                  border-top-color: #38bdf8;
                  border-radius: 50%;
                  animation: spin 0.8s linear infinite;
                  margin-bottom: 16px;
                }
                @keyframes spin { to { transform: rotate(360deg); } }
                h2 { font-size: 15px; font-weight: 600; margin: 0 0 6px 0; }
                p { font-size: 12px; color: #9ca3af; margin: 0; }
              </style>
            </head>
            <body>
              <div class="spinner"></div>
              <h2>Menghubungkan ke Tidal...</h2>
              <p>Mempersiapkan sesi otorisasi otomatis.</p>
            </body>
          </html>
        `);
        popup.document.close();
      } catch {
        // ignore cross-origin if handled
      }
    }

    try {
      // 2. Fetch Tidal device authorization
      const res = await fetch("/api/admin/tidal-auth/device", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        cache: "no-store",
        body: JSON.stringify({
          action: "start",
        }),
      });

      const data = (await res.json().catch(() => ({}))) as Partial<DeviceStartResponse> & {
        error?: string;
        message?: string;
      };

      if (!res.ok || !data.deviceCode || !data.userCode) {
        if (popup && !popup.closed) popup.close();
        updateFlowState("error");
        setFlowError(
          data.message || data.error || `Gagal memulai sesi Tidal (${res.status})`
        );
        return;
      }

      const targetUrl =
        data.verificationUriComplete ||
        data.verificationUri ||
        "https://link.tidal.com";

      setActiveUserCode(data.userCode);
      setActiveVerificationUrl(targetUrl);

      // 3. Navigate the popup to Tidal verification URL
      if (popup && !popup.closed) {
        popup.location.href = targetUrl;
      } else {
        setPopupBlocked(true);
      }

      updateFlowState("waiting_user");
      setFlowMessage(
        "Silakan konfirmasi login pada jendela Tidal. Popup akan tertutup otomatis setelah selesai."
      );

      // 4. Start polling for token completion
      const intervalMs = Math.max(3000, (data.interval || 2) * 1000);
      pollTimerRef.current = setInterval(() => {
        void pollDeviceToken(data.deviceCode!, autoSaveEnabled);
      }, intervalMs);

      // 5. Monitor if popup is closed prematurely by user
      popupCheckTimerRef.current = setInterval(() => {
        if (
          popupRef.current &&
          popupRef.current.closed &&
          flowStateRef.current === "waiting_user"
        ) {
          setPopupClosedEarly(true);
        }
      }, 1000);
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      updateFlowState("error");
      setFlowError(
        err instanceof Error
          ? err.message
          : "Gagal menghubungkan ke server untuk otorisasi."
      );
    }
  };

  const handleReopenPopup = () => {
    if (!activeVerificationUrl) return;
    const reopened = openCenteredPopup(
      activeVerificationUrl,
      "tidal_oauth_popup",
      520,
      720
    );
    popupRef.current = reopened;
    if (reopened && !reopened.closed) {
      setPopupBlocked(false);
      setPopupClosedEarly(false);
    } else {
      setPopupBlocked(true);
    }
  };

  const handleCancelFlow = () => {
    stopAllPolling();
    if (popupRef.current && !popupRef.current.closed) {
      popupRef.current.close();
    }
    setPopupBlocked(false);
    setPopupClosedEarly(false);
    updateFlowState("idle");
    setFlowMessage(null);
    setFlowError(null);
  };

  const handleCopyCode = async () => {
    if (!activeUserCode) return;
    try {
      await navigator.clipboard.writeText(activeUserCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleAddManualAccount = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);

    const clientId = manualClientId.trim();
    const clientSecret = manualClientSecret.trim();
    const refreshToken = manualRefreshToken.trim();
    const countryCode = (manualCountryCode.trim() || "US").toUpperCase();
    const id = manualId.trim() || `manual-${Date.now().toString(36)}`;

    if (!clientId || !clientSecret || !refreshToken) {
      setManualError("Client ID, Client Secret, dan Refresh Token wajib diisi.");
      return;
    }

    setSessionAccounts((prev) => [
      ...prev,
      {
        id,
        clientId,
        clientSecret,
        refreshToken,
        countryCode,
        source: "manual",
      },
    ]);

    setManualId("");
    setManualClientId("");
    setManualClientSecret("");
    setManualRefreshToken("");
    setManualCountryCode("US");
  };

  const handleVercelSync = async () => {
    const ok = await syncPoolToVercel(
      sessionAccounts,
      removedServerIds,
      neteaseApiUrlInput
    );
    if (ok) {
      void runHealthCheck(adminPassword);
    }
  };

  const handleCopyFallbackJson = async (text?: string) => {
    const content = text || syncResult?.fallbackJson;
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setFallbackCopied(true);
      setTimeout(() => setFallbackCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  if (authLoading) {
    return (
      <section className="mx-auto max-w-md rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-center gap-3 text-sm text-[var(--text-secondary)]">
          <IconRefresh className="h-4 w-4 animate-spin" />
          <span>Memverifikasi sesi admin...</span>
        </div>
      </section>
    );
  }

  if (!authenticated) {
    return (
      <section className="mx-auto max-w-md rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)]">
            <IconLock className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Autentikasi Admin
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Masukkan ADMIN_PASSWORD untuk mengakses pool akun Tidal
            </p>
          </div>
        </div>

        <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="admin-password-input"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Password Admin
            </label>
            <input
              id="admin-password-input"
              type="password"
              autoComplete="current-password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Masukkan password..."
              className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-solid)] focus:outline-none"
            />
          </div>

          {authError && (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2.5 text-xs text-[var(--status-err-text)]">
              <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <IconShield className="h-4 w-4" />
            <span>Buka Panel Admin</span>
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Private Admin Manifest & BitChord Connect Card */}
      <ManifestStatusPanel
        manifest={manifestInfo}
        loading={manifestLoading}
        error={manifestError}
        onRefresh={() => {
          if (adminPassword) {
            void loadAdminManifest(adminPassword);
          }
        }}
      />

      {/* Admin Workspace Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Admin workspace sections"
          className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1"
        >
          <button
            type="button"
            role="tab"
            id="admin-tab-pool"
            aria-selected={activeWorkspaceTab === "pool"}
            aria-controls="admin-panel-pool"
            onClick={() => setActiveWorkspaceTab("pool")}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors sm:text-sm ${
              activeWorkspaceTab === "pool"
                ? "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <IconServer className="h-4 w-4" />
            <span>Tidal Account Pool</span>
          </button>

          <button
            type="button"
            role="tab"
            id="admin-tab-catalog"
            aria-selected={activeWorkspaceTab === "catalog"}
            aria-controls="admin-panel-catalog"
            onClick={() => setActiveWorkspaceTab("catalog")}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors sm:text-sm ${
              activeWorkspaceTab === "catalog"
                ? "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <IconSearch className="h-4 w-4" />
            <span>Search, Player &amp; Download</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleLockSession}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <IconLock className="h-3.5 w-3.5" />
          <span>Kunci Sesi</span>
        </button>
      </div>

      {/* Tab 1: Tidal Account Pool & Vercel Sync */}
      <div
        id="admin-panel-pool"
        role="tabpanel"
        aria-labelledby="admin-tab-pool"
        hidden={activeWorkspaceTab !== "pool"}
        className="space-y-6"
      >
        {/* Main Health & Account Pool Card */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Kesehatan Pool Akun Tidal
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Verifikasi OAuth token dan probe API Tidal secara paralel tanpa
              menampilkan kredensial sensitif.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void runHealthCheck(
                  adminPassword,
                  sessionAccounts.length > 0 ? sessionAccounts : undefined
                );
              }}
              disabled={healthLoading}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <IconActivity
                className={`h-3.5 w-3.5 ${healthLoading ? "animate-pulse" : ""}`}
              />
              <span>
                {healthLoading ? "Memeriksa..." : "Cek Kesehatan Akun"}
              </span>
            </button>

            {hasUnhealthyAccounts && (
              <button
                type="button"
                onClick={() => {
                  void handleCleanUnhealthy();
                }}
                disabled={syncLoading}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-2 text-xs font-medium text-[var(--status-err-text)] transition-colors hover:opacity-90 disabled:opacity-60"
              >
                <IconTrash className="h-3.5 w-3.5" />
                <span>Bersihkan Akun Bermasalah</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary Bar */}
        {healthSummary && (
          <div className="mt-4 flex flex-col gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="font-mono font-medium text-[var(--text-primary)]">
              Aktif: {healthSummary.healthy} | Limit 429:{" "}
              {healthSummary.rateLimited} | Expired: {healthSummary.expired} |
              Error: {healthSummary.error}
            </div>
            <div className="text-[var(--text-muted)]">
              Diperiksa: {formatCheckedAt(healthSummary.checkedAt)}
            </div>
          </div>
        )}

        {healthError && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-2.5 text-xs text-[var(--status-err-text)]">
            <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{healthError}</span>
          </div>
        )}

        {expiredCleanedNotice && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-3.5 py-2.5 text-xs text-[var(--status-ok-text)]">
            <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{expiredCleanedNotice}</span>
          </div>
        )}

        {/* Server Health Results List */}
        <div className="mt-4 divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)]">
          {healthResults.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
              {healthLoading
                ? "Menjalankan probe akun..."
                : "Belum ada akun terkonfigurasi. Gunakan tombol 'Login dengan Tidal' di bawah untuk menambah akun baru secara instan."}
            </div>
          ) : (
            healthResults.map((item) => {
              const badge = getHealthBadge(item.status);
              return (
                <div
                  key={`${item.index}-${item.label}`}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        {item.label}
                      </span>
                      <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        {item.countryCode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.classes}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`}
                        />
                        {healthLoading ? "Memeriksa..." : badge.label}
                      </span>
                    </div>

                    <div className="text-xs text-[var(--text-secondary)]">
                      {item.status === "expired" ? (
                        <span>
                          {item.detail ? `${item.detail}. ` : ""}
                          Token kedaluwarsa, silakan login ulang via tombol Login di bawah.
                        </span>
                      ) : (
                        <span>{item.detail || "Tidak ada detail tambahan."}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-[var(--text-muted)]">
                    {item.httpStatus !== null && (
                      <span>HTTP {item.httpStatus}</span>
                    )}
                    <span>{item.latencyMs} ms</span>
                    <button
                      type="button"
                      onClick={() => {
                        void handleDeleteServerAccount(item.label);
                      }}
                      disabled={syncLoading}
                      aria-label={`Hapus akun ${item.label}`}
                      title={`Hapus akun ${item.label} dari Vercel`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:border-[var(--status-err-border)] hover:text-[var(--status-err-text)] disabled:opacity-50"
                    >
                      <IconTrash className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Newly Added Session Accounts (before Vercel Sync) */}
        {sessionAccounts.length > 0 && (
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Akun Sesi Baru ({sessionAccounts.length})
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">
                Siap diuji atau disinkronkan ke Vercel
              </span>
            </div>
            <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              {sessionAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                      {acc.id}
                    </span>
                    <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {acc.countryCode}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Sumber: {acc.source === "device" ? "Device Flow" : "Manual"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSessionAccount(acc.id)}
                    aria-label={`Hapus akun sesi ${acc.id}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:text-[var(--status-err-text)]"
                  >
                    <IconTrash className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Save & Redeploy to Vercel */}
        <div className="mt-5 space-y-4 border-t border-[var(--border-hairline)] pt-5">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
            <label
              htmlFor="vercel-sync-netease-api-url"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              NETEASE_API_URL{" "}
              <span className="font-normal text-[var(--text-muted)]">
                (Opsional — Custom NeteaseCloudMusicApi)
              </span>
            </label>
            <input
              id="vercel-sync-netease-api-url"
              type="url"
              value={neteaseApiUrlInput}
              onChange={(e) => setNeteaseApiUrlInput(e.target.value)}
              placeholder="https://netease-api.example.com"
              className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-solid)] focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              Kosongkan untuk menggunakan direct client bawaan ke{" "}
              <code className="font-mono text-[var(--text-secondary)]">
                music.163.com
              </code>
              . Jika diisi URL{" "}
              <code className="font-mono text-[var(--text-secondary)]">
                http(s)://
              </code>
              , Vercel Sync akan menyimpan{" "}
              <code className="font-mono text-[var(--text-secondary)]">
                NETEASE_API_URL
              </code>{" "}
              secara privat (tidak pernah terekspos ke publik).
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[var(--text-secondary)]">
              Sinkronkan daftar akun sesi ke{" "}
              <code className="font-mono text-[var(--text-primary)]">
                TIDAL_ACCOUNTS
              </code>{" "}
              (dan{" "}
              <code className="font-mono text-[var(--text-primary)]">
                NETEASE_API_URL
              </code>{" "}
              bila diisi) di Vercel lalu picu redeploy.
            </p>
            <button
              type="button"
              onClick={handleVercelSync}
              disabled={syncLoading}
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] disabled:opacity-60"
            >
              <IconRefresh
                className={`h-3.5 w-3.5 ${syncLoading ? "animate-spin" : ""}`}
              />
              <span>
                {syncLoading ? "Menyimpan..." : "Simpan & Redeploy ke Vercel"}
              </span>
            </button>
          </div>
        </div>

        {syncResult && (
          <div
            className={`mt-4 space-y-2 rounded-lg border px-4 py-3 text-xs ${
              syncResult.ok
                ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-text)]"
                : "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]"
            }`}
          >
            <div className="flex items-start gap-2">
              {syncResult.ok ? (
                <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div className="space-y-1">
                <p className="font-medium">{syncResult.message}</p>
                {syncResult.deploymentUrl && (
                  <a
                    href={syncResult.deploymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    <span>Lihat Deployment</span>
                    <IconExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

            {syncResult.fallbackJson && (
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-medium">
                    Salin nilai TIDAL_ACCOUNTS JSON secara manual:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyFallbackJson()}
                    className="inline-flex items-center gap-1 rounded border border-current px-2 py-1 text-[11px] font-medium"
                  >
                    {fallbackCopied ? (
                      <>
                        <IconCheck className="h-3 w-3" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <IconCopy className="h-3 w-3" />
                        <span>Salin JSON</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-40 overflow-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] text-[var(--text-primary)]">
                  {syncResult.fallbackJson}
                </pre>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Auto-Flow Tidal Login & Manual Card */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <button
          type="button"
          onClick={() => setCardOpen((prev) => !prev)}
          aria-expanded={cardOpen}
          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--bg-subtle)] sm:px-6"
        >
          <div className="flex items-center gap-2.5">
            <IconLink className="h-4 w-4 text-[var(--accent-solid)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Tambah Akun Tidal
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Login otomatis dengan popup Tidal (pre-filled code, auto-close,
                auto-save ke Vercel) atau tambah manual.
              </p>
            </div>
          </div>
          <IconChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform ${
              cardOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {cardOpen && (
          <div className="border-t border-[var(--border-hairline)] px-5 py-5 sm:px-6">
            <div className="mb-4 inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setAddMode("auto")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  addMode === "auto"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Otomatis (Popup Tidal)
              </button>
              <button
                type="button"
                onClick={() => setAddMode("manual")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  addMode === "manual"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Tambah Manual
              </button>
            </div>

            {addMode === "auto" ? (
              <div className="space-y-4">
                <p className="text-xs text-[var(--text-secondary)]">
                  Klik tombol di bawah untuk langsung masuk ke akun Tidal melalui halaman resmi login.tidal.com. Negara dan token akun dideteksi otomatis.
                </p>

                {/* Auto-Save & Redeploy Toggle */}
                <div className="flex items-center gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <input
                    id="auto-save-toggle"
                    type="checkbox"
                    checked={autoSaveEnabled}
                    onChange={(e) => setAutoSaveEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--border-hairline)] text-[var(--accent-solid)] focus:ring-0"
                  />
                  <label
                    htmlFor="auto-save-toggle"
                    className="cursor-pointer text-xs text-[var(--text-primary)] select-none"
                  >
                    <span className="font-medium">
                      Auto-Simpan ke Vercel & Pemicu Redeploy Otomatis
                    </span>{" "}
                    <span className="text-[var(--text-muted)]">
                      (Langsung memperbarui TIDAL_ACCOUNTS dan redeploy saat login selesai)
                    </span>
                  </label>
                </div>

                {/* Primary Action Button */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleStartTidalLogin}
                    disabled={
                      flowState === "starting" || flowState === "waiting_user"
                    }
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    {flowState === "starting" || flowState === "waiting_user" ? (
                      <IconRefresh className="h-4 w-4 animate-spin" />
                    ) : (
                      <IconLink className="h-4 w-4" />
                    )}
                    <span>
                      {flowState === "starting"
                        ? "Membuka Popup Tidal..."
                        : flowState === "waiting_user"
                          ? "Menunggu Otorisasi Tidal..."
                          : "Login dengan Tidal"}
                    </span>
                  </button>

                  {(flowState === "starting" || flowState === "waiting_user") && (
                    <button
                      type="button"
                      onClick={handleCancelFlow}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]"
                    >
                      <span>Batalkan</span>
                    </button>
                  )}
                </div>

                {/* Active Progress Status Banner */}
                {flowState === "waiting_user" && (
                  <div className="space-y-3 rounded-lg border border-[var(--accent-solid)]/30 bg-[var(--accent-solid)]/5 p-4">
                    <div className="flex items-start gap-3">
                      <IconRefresh className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[var(--accent-solid)]" />
                      <div className="space-y-1">
                        <p className="text-xs font-medium text-[var(--text-primary)]">
                          {flowMessage}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Jendela popup Tidal sedang terbuka. Setelah Anda mengonfirmasi,
                          jendela akan tertutup otomatis.
                        </p>
                      </div>
                    </div>

                    {/* Pre-filled Code and Fallback Link */}
                    {activeUserCode && (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Kode Verifikasi:
                          </span>
                          <code className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-sm font-semibold tracking-wider text-[var(--text-primary)]">
                            {activeUserCode}
                          </code>
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            {codeCopied ? (
                              <>
                                <IconCheck className="h-3 w-3" />
                                <span>Tersalin</span>
                              </>
                            ) : (
                              <>
                                <IconCopy className="h-3 w-3" />
                                <span>Salin</span>
                              </>
                            )}
                          </button>
                        </div>

                        {activeVerificationUrl && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleReopenPopup}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                            >
                              <span>Buka Ulang Popup</span>
                              <IconExternalLink className="h-3 w-3" />
                            </button>
                            <a
                              href={activeVerificationUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              <span>Tab Baru</span>
                              <IconExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        )}
                      </div>
                    )}

                    {popupBlocked && (
                      <div className="flex items-start gap-2 rounded border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-2.5 text-xs text-[var(--status-warn-text)]">
                        <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <p className="font-medium">Popup terblokir oleh browser.</p>
                          <p className="mt-0.5">
                            Gunakan tombol &quot;Tab Baru&quot; di atas untuk
                            membuka tautan Tidal secara manual. Polling tetap berjalan.
                          </p>
                        </div>
                      </div>
                    )}

                    {!popupBlocked && popupClosedEarly && (
                      <div className="flex items-start gap-2 rounded border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-2.5 text-xs text-[var(--status-warn-text)]">
                        <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <p className="font-medium">
                            Popup ditutup sebelum otorisasi selesai.
                          </p>
                          <p className="mt-0.5">
                            Klik &quot;Buka Ulang Popup&quot; jika Anda belum menyelesaikan login di Tidal, atau klik &quot;Batalkan&quot;.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Error Banner */}
                {flowError && (
                  <div className="flex items-start gap-2 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-2.5 text-xs text-[var(--status-err-text)]">
                    <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{flowError}</span>
                  </div>
                )}

                {/* Success Card with Vercel Status */}
                {flowState === "success" && flowSuccessData && (
                  <div className="space-y-3 rounded-lg border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] p-4 text-xs text-[var(--status-ok-text)]">
                    <div className="flex items-start gap-2.5">
                      <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="space-y-1">
                        <p className="font-semibold text-sm">
                          Akun Tidal Berhasil Ditambahkan
                        </p>
                        {flowSuccessData.accountSummary && (
                          <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px]">
                            <span className="rounded border border-current/20 bg-white/10 px-2 py-0.5">
                              ID: {flowSuccessData.accountSummary.id}
                            </span>
                            <span className="rounded border border-current/20 bg-white/10 px-2 py-0.5">
                              Negara: {flowSuccessData.accountSummary.countryCode}
                            </span>
                            {flowSuccessData.accountSummary.username && (
                              <span className="flex items-center gap-1 rounded border border-current/20 bg-white/10 px-2 py-0.5">
                                <IconUser className="h-3 w-3" />
                                {flowSuccessData.accountSummary.username}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {flowSuccessData.savedToVercel ? (
                      <div className="rounded border border-current/20 bg-white/10 p-2.5">
                        <div className="flex items-center gap-2">
                          <IconCheck className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-medium">
                            Tersimpan ke Vercel Environment (Total:{" "}
                            {flowSuccessData.totalAccounts ?? "—"} akun) & Redeploy Dipicu!
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] opacity-90">
                          Perubahan akan segera aktif dalam 1-2 menit setelah build selesai.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2 rounded border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-[var(--status-warn-text)]">
                        <div className="flex items-start gap-2">
                          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <div>
                            <p className="font-medium">
                              Akun diterima, namun auto-save Vercel tidak berjalan.
                            </p>
                            <p className="mt-0.5 text-[11px]">
                              {flowSuccessData.saveError ||
                                "VERCEL_TOKEN atau VERCEL_PROJECT_ID belum dikonfigurasi di server."}
                            </p>
                          </div>
                        </div>

                        {flowSuccessData.mergedAccountsJson && (
                          <div className="mt-2 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[11px] font-medium">
                                Salin nilai TIDAL_ACCOUNTS JSON untuk Vercel:
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyFallbackJson(
                                    flowSuccessData.mergedAccountsJson
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded border border-current px-2 py-1 text-[11px] font-medium"
                              >
                                {fallbackCopied ? (
                                  <>
                                    <IconCheck className="h-3 w-3" />
                                    <span>Tersalin</span>
                                  </>
                                ) : (
                                  <>
                                    <IconCopy className="h-3 w-3" />
                                    <span>Salin JSON</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="max-h-36 overflow-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 font-mono text-[11px] text-[var(--text-primary)]">
                              {flowSuccessData.mergedAccountsJson}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <form
                onSubmit={handleAddManualAccount}
                className="grid gap-3 sm:grid-cols-2"
              >
                <div>
                  <label
                    htmlFor="manual-id"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Label / ID Akun (opsional)
                  </label>
                  <input
                    id="manual-id"
                    type="text"
                    value={manualId}
                    onChange={(e) => setManualId(e.target.value)}
                    placeholder="akun-cadangan-1"
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-solid)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-country"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Country Code
                  </label>
                  <input
                    id="manual-country"
                    type="text"
                    maxLength={2}
                    value={manualCountryCode}
                    onChange={(e) =>
                      setManualCountryCode(e.target.value.toUpperCase())
                    }
                    placeholder="US"
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs uppercase text-[var(--text-primary)] focus:border-[var(--accent-solid)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-client-id"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Client ID
                  </label>
                  <input
                    id="manual-client-id"
                    type="text"
                    value={manualClientId}
                    onChange={(e) => setManualClientId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-solid)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-client-secret"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Client Secret
                  </label>
                  <input
                    id="manual-client-secret"
                    type="password"
                    value={manualClientSecret}
                    onChange={(e) => setManualClientSecret(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-solid)] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="manual-refresh-token"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Refresh Token
                  </label>
                  <input
                    id="manual-refresh-token"
                    type="password"
                    value={manualRefreshToken}
                    onChange={(e) => setManualRefreshToken(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-solid)] focus:outline-none"
                  />
                </div>

                {manualError && (
                  <div className="flex items-start gap-2 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2 text-xs text-[var(--status-err-text)] sm:col-span-2">
                    <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{manualError}</span>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--accent-solid)] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
                  >
                    <IconPlus className="h-3.5 w-3.5" />
                    <span>Tambahkan ke Sesi</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </section>
      </div>

      {/* Tab 2: Authenticated Catalog Search, Player & Direct Download */}
      <div
        id="admin-panel-catalog"
        role="tabpanel"
        aria-labelledby="admin-tab-catalog"
        hidden={activeWorkspaceTab !== "catalog"}
      >
        <CatalogBrowser
          adminPassword={adminPassword}
          streamBaseUrl={manifestInfo?.streamBaseUrl ?? null}
          neteaseStreamBaseUrl={
            manifestInfo?.neteaseStreamBaseUrl ??
            (manifestInfo?.baseUrl
              ? `${manifestInfo.baseUrl}/netease/stream`
              : null)
          }
          archiveStreamBaseUrl={
            manifestInfo?.archiveStreamBaseUrl ??
            (manifestInfo?.baseUrl
              ? `${manifestInfo.baseUrl}/archive/stream`
              : null)
          }
          activeTrackId={playback?.track.id ?? null}
          onPlayStream={setPlayback}
        />
      </div>

      <AudioPlayerBar
        playback={playback}
        onFallbackToLossless={(track, reason) => {
          void handleFallbackToLossless(track, reason);
        }}
        onClose={() => setPlayback(null)}
      />
    </div>
  );
}
