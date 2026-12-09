"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AudioPlayerBar, type ActivePlayback } from "./AudioPlayerBar";
import { CatalogBrowser } from "./CatalogBrowser";
import { encodeUnifiedTrackId } from "@/lib/unified-bitchord";
import { ManifestStatusPanel } from "./ManifestStatusPanel";
import {
  IconAlertCircle,
  IconCheck,
  IconChevronDown,
  IconCloudUpload,
  IconCopy,
  IconDns,
  IconExternalLink,
  IconLock,
  IconLogin,
  IconMonitoring,
  IconPersonAdd,
  IconPlus,
  IconRefresh,
  IconSearch,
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
        classes: "bg-success-container text-on-success-container",
        dotClass: "bg-success",
      };
    case "rate_limited":
      return {
        label: "Rate Limit 429",
        classes: "bg-warning-container text-on-warning-container",
        dotClass: "bg-warning",
      };
    case "expired":
      return {
        label: "Expired",
        classes: "bg-error-container text-on-error-container",
        dotClass: "bg-error",
      };
    case "timeout":
    case "error":
    default:
      return {
        label: "Error / Timeout",
        classes: "bg-error-container text-on-error-container",
        dotClass: "bg-error",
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
  const poolTabRef = useRef<HTMLButtonElement | null>(null);
  const catalogTabRef = useRef<HTMLButtonElement | null>(null);
  const autoModeTabRef = useRef<HTMLButtonElement | null>(null);
  const manualModeTabRef = useRef<HTMLButtonElement | null>(null);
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

  const handleClosePlayer = useCallback(() => {
    setPlayback(null);
  }, []);

  const handleFallbackToLossless = useCallback(
    async (
      track: NormalizedTrack,
      reason: string,
      failedPlayback?: ActivePlayback
    ) => {
      if (!manifestInfo?.streamBaseUrl) return;
      const source = failedPlayback?.source ?? "tidal";
      if (source !== "tidal") return;

      const stage = failedPlayback?.fallbackStage ?? "none";
      if (stage === "high") return;

      const unifiedId = encodeUnifiedTrackId(source, track.id);
      const fetchTier = async (tier: "LOSSLESS" | "HIGH") => {
        const res = await fetch(
          `${manifestInfo.streamBaseUrl}/${encodeURIComponent(unifiedId)}?quality=${tier}&atmos=off`,
          { cache: "no-store" }
        );
        if (!res.ok) return null;
        const stream = (await res.json()) as AddonStream;
        return stream.url ? stream : null;
      };

      try {
        if (stage === "none") {
          const losslessStream = await fetchTier("LOSSLESS");
          if (losslessStream && losslessStream.manifest !== "dash") {
            setPlayback({
              track,
              stream: losslessStream,
              source,
              fallbackStage: "lossless",
              fallbackNotice: `${reason} Switched to ${losslessStream.quality} Direct CDN.`,
            });
            return;
          }
        }

        const highStream = await fetchTier("HIGH");
        if (!highStream) return;

        setPlayback({
          track,
          stream: highStream,
          source,
          fallbackStage: "high",
          fallbackNotice: `${reason} Switched to ${highStream.quality} Direct CDN fallback.`,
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

  const handleWorkspaceTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    current: "pool" | "catalog"
  ) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = current === "pool" ? "catalog" : "pool";
      setActiveWorkspaceTab(next);
      (next === "pool" ? poolTabRef : catalogTabRef).current?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveWorkspaceTab("pool");
      poolTabRef.current?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveWorkspaceTab("catalog");
      catalogTabRef.current?.focus();
    }
  };

  const handleAddModeKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    current: "auto" | "manual"
  ) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = current === "auto" ? "manual" : "auto";
      setAddMode(next);
      (next === "auto" ? autoModeTabRef : manualModeTabRef).current?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      setAddMode("auto");
      autoModeTabRef.current?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      setAddMode("manual");
      manualModeTabRef.current?.focus();
    }
  };

  if (authLoading) {
    return (
      <section className="mx-auto max-w-md w-full rounded-lg bg-surface-container-low border border-outline-variant p-6">
        <div className="flex items-center gap-3 font-body text-body-md text-on-surface-variant">
          <IconRefresh className="h-4 w-4 animate-spin text-primary shrink-0" />
          <span>Memverifikasi sesi admin...</span>
        </div>
      </section>
    );
  }

  if (!authenticated) {
    return (
      <section
        aria-labelledby="admin-login-heading"
        className="mx-auto max-w-md w-full rounded-lg bg-surface-container-low border border-outline-variant p-6 flex flex-col gap-5"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-container border border-outline-variant text-primary">
            <IconLock className="h-5 w-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h2
              id="admin-login-heading"
              className="font-headline text-headline-md text-on-surface"
            >
              Autentikasi Admin
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Masukkan ADMIN_PASSWORD untuk mengakses workspace admin dan pool
              akun Tidal.
            </p>
          </div>
        </div>

        <form onSubmit={handleLoginSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="admin-password-input"
              className="font-label text-label-lg text-on-surface"
            >
              ADMIN_PASSWORD
            </label>
            <input
              id="admin-password-input"
              type="password"
              autoComplete="current-password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Masukkan password admin..."
              className="min-h-[44px] w-full rounded-md bg-surface-container-lowest border border-outline-variant px-3.5 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
            />
          </div>

          {authError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-error bg-error-container px-3.5 py-2.5 text-body-sm text-on-error-container"
            >
              <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-primary text-on-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary px-4 py-2.5 font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-50"
          >
            <IconLogin className="h-4 w-4 shrink-0" />
            <span>Masuk Workspace Admin</span>
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-8">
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

      {/* Workspace Tabs & Session Lock */}
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Panel admin"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-surface-container-low border border-outline-variant"
          >
            <button
              ref={poolTabRef}
              type="button"
              role="tab"
              id="admin-tab-pool"
              aria-selected={activeWorkspaceTab === "pool"}
              aria-controls="admin-panel-pool"
              tabIndex={activeWorkspaceTab === "pool" ? 0 : -1}
              onClick={() => setActiveWorkspaceTab("pool")}
              onKeyDown={(e) => handleWorkspaceTabKeyDown(e, "pool")}
              className={`inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-2 rounded-md px-4 py-2 font-label text-label-lg transition-colors duration-state-change ease-state-change ${
                activeWorkspaceTab === "pool"
                  ? "bg-surface-container-high text-on-surface"
                  : "text-outline hover:text-on-surface"
              }`}
            >
              <IconDns
                className={`h-4 w-4 shrink-0 ${
                  activeWorkspaceTab === "pool" ? "text-primary" : ""
                }`}
              />
              <span>Tidal Account Pool</span>
            </button>

            <button
              ref={catalogTabRef}
              type="button"
              role="tab"
              id="admin-tab-catalog"
              aria-selected={activeWorkspaceTab === "catalog"}
              aria-controls="admin-panel-catalog"
              tabIndex={activeWorkspaceTab === "catalog" ? 0 : -1}
              onClick={() => setActiveWorkspaceTab("catalog")}
              onKeyDown={(e) => handleWorkspaceTabKeyDown(e, "catalog")}
              className={`inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-2 rounded-md px-4 py-2 font-label text-label-lg transition-colors duration-state-change ease-state-change ${
                activeWorkspaceTab === "catalog"
                  ? "bg-surface-container-high text-on-surface"
                  : "text-outline hover:text-on-surface"
              }`}
            >
              <IconSearch
                className={`h-4 w-4 shrink-0 ${
                  activeWorkspaceTab === "catalog" ? "text-primary" : ""
                }`}
              />
              <span>Search, Player &amp; Download</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleLockSession}
            className="inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-2 rounded-md bg-surface-container border border-outline-variant px-4 py-2 font-label text-label-lg text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change"
          >
            <IconLock className="h-4 w-4 text-outline shrink-0" />
            <span>Kunci Sesi</span>
          </button>
        </div>

        {/* Tab 1: Tidal Account Pool & Vercel Sync */}
        <div
          id="admin-panel-pool"
          role="tabpanel"
          aria-labelledby="admin-tab-pool"
          tabIndex={0}
          hidden={activeWorkspaceTab !== "pool"}
          className="flex flex-col gap-6"
        >
          {/* Main Health & Account Pool Card */}
          <section className="flex flex-col gap-5 rounded-lg bg-surface-container-low border border-outline-variant p-5 sm:p-6">
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Kesehatan Pool Akun Tidal
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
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
                  className="inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-2 rounded-md bg-primary text-on-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary px-4 py-2 font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <IconMonitoring
                    className={`h-4 w-4 shrink-0 ${healthLoading ? "animate-pulse" : ""}`}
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
                    className="inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-2 rounded-md border border-error bg-error-container px-4 py-2 font-label text-label-lg text-on-error-container transition-colors duration-state-change ease-state-change hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <IconTrash className="h-4 w-4 shrink-0" />
                    <span>Bersihkan Akun Bermasalah</span>
                  </button>
                )}
              </div>
            </header>

            {/* Summary Strip */}
            {healthSummary && (
              <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2.5 rounded-md bg-surface-container-lowest border border-outline-variant">
                <div className="flex flex-wrap items-center gap-3 font-mono text-mono-sm tabular-nums">
                  <span className="text-success">
                    Aktif: {healthSummary.healthy}
                  </span>
                  <span className="text-outline-variant" aria-hidden="true">
                    |
                  </span>
                  <span className="text-on-surface-variant">
                    Limit 429: {healthSummary.rateLimited}
                  </span>
                  <span className="text-outline-variant" aria-hidden="true">
                    |
                  </span>
                  <span className="text-on-surface-variant">
                    Expired: {healthSummary.expired}
                  </span>
                  <span className="text-outline-variant" aria-hidden="true">
                    |
                  </span>
                  <span className="text-on-surface-variant">
                    Error: {healthSummary.error}
                  </span>
                </div>
                <span className="font-mono text-mono-sm text-outline tabular-nums">
                  Diperiksa: {formatCheckedAt(healthSummary.checkedAt)}
                </span>
              </div>
            )}

            {healthError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-md border border-error bg-error-container px-4 py-3 text-body-sm text-on-error-container"
              >
                <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{healthError}</span>
              </div>
            )}

            {expiredCleanedNotice && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-md border border-success bg-success-container px-4 py-3 text-body-sm text-on-success-container"
              >
                <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{expiredCleanedNotice}</span>
              </div>
            )}

            {/* Server Health Results List */}
            <div className="flex flex-col gap-2.5">
              {healthResults.length === 0 ? (
                <div className="rounded-md bg-surface-container-lowest border border-outline-variant px-4 py-6 text-center font-body text-body-sm text-outline">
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
                      className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-md bg-surface-container border border-outline-variant"
                    >
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-mono-md text-on-surface">
                            {item.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-sm bg-surface-container-high text-on-surface-variant font-label text-label-sm">
                            {item.countryCode}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label text-label-sm ${badge.classes}`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${badge.dotClass}`}
                              aria-hidden="true"
                            />
                            <span>
                              {healthLoading ? "Memeriksa..." : badge.label}
                            </span>
                          </span>
                        </div>

                        <div className="font-mono text-mono-sm text-outline">
                          {item.status === "expired" ? (
                            <span>
                              {item.detail ? `${item.detail}. ` : ""}
                              Token kedaluwarsa, silakan login ulang via tombol
                              Login di bawah.
                            </span>
                          ) : (
                            <span>
                              {item.detail || "Tidak ada detail tambahan."}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-4">
                        <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                          {item.httpStatus !== null
                            ? `HTTP ${item.httpStatus} · ${item.latencyMs} ms`
                            : `${item.latencyMs} ms`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void handleDeleteServerAccount(item.label);
                          }}
                          disabled={syncLoading}
                          aria-label={`Hapus ${item.label}`}
                          title={`Hapus akun ${item.label} dari Vercel`}
                          className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] items-center justify-center p-2 rounded-md bg-surface-container-low border border-outline-variant text-on-surface-variant hover:bg-error-container hover:text-on-error-container hover:border-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <IconTrash className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Newly Added Session Accounts (before Vercel Sync) */}
            {sessionAccounts.length > 0 && (
              <div className="flex flex-col gap-2 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Akun Sesi Baru ({sessionAccounts.length})
                  </h3>
                  <span className="font-body text-body-sm text-outline">
                    Siap diuji atau disinkronkan ke Vercel
                  </span>
                </div>
                <div className="flex flex-col gap-2">
                  {sessionAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-md bg-surface-container border border-outline-variant"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-mono-md text-on-surface">
                          {acc.id}
                        </span>
                        <span className="px-2 py-0.5 rounded-sm bg-surface-container-high text-on-surface-variant font-label text-label-sm">
                          {acc.countryCode}
                        </span>
                        <span className="font-mono text-mono-sm text-outline">
                          Sumber:{" "}
                          {acc.source === "device" ? "Device Flow" : "Manual"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSessionAccount(acc.id)}
                        aria-label={`Hapus akun sesi ${acc.id}`}
                        className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] items-center justify-center p-2 rounded-md bg-surface-container-low border border-outline-variant text-on-surface-variant hover:bg-error-container hover:text-on-error-container hover:border-error-container transition-colors duration-state-change ease-state-change"
                      >
                        <IconTrash className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* NetEase Custom API URL */}
            <div className="pt-4 border-t border-outline-variant">
              <label
                htmlFor="vercel-sync-netease-api-url"
                className="flex flex-col gap-2"
              >
                <span className="font-label text-label-lg text-on-surface">
                  NETEASE_API_URL{" "}
                  <span className="font-normal text-outline">
                    (Opsional, Custom NeteaseCloudMusicApi)
                  </span>
                </span>
                <input
                  id="vercel-sync-netease-api-url"
                  type="url"
                  value={neteaseApiUrlInput}
                  onChange={(e) => setNeteaseApiUrlInput(e.target.value)}
                  placeholder="https://netease-api.example.com"
                  aria-describedby="netease-hint"
                  className="min-h-[44px] w-full rounded-md bg-surface-container-lowest border border-outline-variant px-4 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
                />
                <span
                  id="netease-hint"
                  className="font-body text-body-sm text-outline"
                >
                  Kosongkan untuk menggunakan direct client bawaan ke{" "}
                  <code className="font-mono text-mono-sm text-on-surface-variant">
                    music.163.com
                  </code>
                  . Jika diisi URL{" "}
                  <code className="font-mono text-mono-sm text-on-surface-variant">
                    http(s)://
                  </code>
                  , Vercel Sync menyimpan variabel secara privat.
                </span>
              </label>
            </div>

            {/* Footer Sync Bar */}
            <footer className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-outline-variant">
              <span className="font-body text-body-sm text-on-surface-variant">
                Sinkronkan daftar akun ke{" "}
                <code className="font-mono text-mono-sm text-on-surface">
                  TIDAL_ACCOUNTS
                </code>{" "}
                dan{" "}
                <code className="font-mono text-mono-sm text-on-surface">
                  NETEASE_API_URL
                </code>{" "}
                di Vercel lalu picu redeploy.
              </span>
              <button
                type="button"
                onClick={handleVercelSync}
                disabled={syncLoading}
                className="inline-flex min-h-[44px] sm:min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-md bg-surface-container border border-outline-variant px-4 py-2 font-label text-label-lg text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-60"
              >
                <IconCloudUpload
                  className={`h-4 w-4 text-primary shrink-0 ${syncLoading ? "animate-pulse" : ""}`}
                />
                <span>
                  {syncLoading
                    ? "Menyimpan..."
                    : "Simpan & Redeploy ke Vercel"}
                </span>
              </button>
            </footer>

            {syncResult && (
              <div
                role={syncResult.ok ? "status" : "alert"}
                className={`flex flex-col gap-2.5 rounded-md border px-4 py-3 text-body-sm ${
                  syncResult.ok
                    ? "border-success bg-success-container text-on-success-container"
                    : "border-warning bg-warning-container text-on-warning-container"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {syncResult.ok ? (
                    <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <div className="flex flex-col gap-1">
                    <p className="font-medium">{syncResult.message}</p>
                    {syncResult.deploymentUrl && (
                      <a
                        href={syncResult.deploymentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline font-label text-label-lg"
                      >
                        <span>Lihat Deployment</span>
                        <IconExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {syncResult.fallbackJson && (
                  <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-mono-sm font-medium">
                        Salin nilai TIDAL_ACCOUNTS JSON secara manual:
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyFallbackJson()}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-current px-2.5 py-1 font-label text-label-sm"
                      >
                        {fallbackCopied ? (
                          <>
                            <IconCheck className="h-3.5 w-3.5" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <IconCopy className="h-3.5 w-3.5" />
                            <span>Salin JSON</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="max-h-40 overflow-auto rounded-md border border-outline-variant bg-surface-container-lowest p-3 font-mono text-mono-sm text-on-surface">
                      {syncResult.fallbackJson}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Add Tidal Account Card */}
          <section className="flex flex-col rounded-lg bg-surface-container-low border border-outline-variant overflow-hidden">
            <button
              type="button"
              onClick={() => setCardOpen((prev) => !prev)}
              aria-expanded={cardOpen}
              className="flex w-full items-center justify-between gap-4 p-5 sm:p-6 text-left transition-colors duration-state-change ease-state-change hover:bg-surface-container"
            >
              <div className="flex items-start gap-2.5">
                <IconPersonAdd className="mt-0.5 h-5 w-5 text-primary shrink-0" />
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-headline-md text-on-surface">
                    Tambah Akun Tidal
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Login otomatis via popup Tidal (pre-filled code, auto-close,
                    auto-save ke Vercel) atau tambah manual.
                  </p>
                </div>
              </div>
              <IconChevronDown
                className={`h-4 w-4 shrink-0 text-outline transition-transform duration-state-change ${
                  cardOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {cardOpen && (
              <div className="flex flex-col gap-4 border-t border-outline-variant p-5 sm:p-6">
                <div
                  role="tablist"
                  aria-label="Metode tambah akun"
                  className="inline-flex self-start flex-wrap items-center gap-1 p-1 rounded-md bg-surface-container-lowest border border-outline-variant"
                >
                  <button
                    ref={autoModeTabRef}
                    type="button"
                    role="tab"
                    id="tab-add-auto"
                    aria-selected={addMode === "auto"}
                    aria-controls="panel-add-auto"
                    tabIndex={addMode === "auto" ? 0 : -1}
                    onClick={() => setAddMode("auto")}
                    onKeyDown={(e) => handleAddModeKeyDown(e, "auto")}
                    className={`min-h-[40px] sm:min-h-[34px] px-4 py-1.5 rounded-sm font-label text-label-lg transition-colors duration-state-change ease-state-change ${
                      addMode === "auto"
                        ? "bg-surface-container-high text-on-surface"
                        : "text-outline hover:text-on-surface"
                    }`}
                  >
                    Otomatis (Popup Tidal)
                  </button>
                  <button
                    ref={manualModeTabRef}
                    type="button"
                    role="tab"
                    id="tab-add-manual"
                    aria-selected={addMode === "manual"}
                    aria-controls="panel-add-manual"
                    tabIndex={addMode === "manual" ? 0 : -1}
                    onClick={() => setAddMode("manual")}
                    onKeyDown={(e) => handleAddModeKeyDown(e, "manual")}
                    className={`min-h-[40px] sm:min-h-[34px] px-4 py-1.5 rounded-sm font-label text-label-lg transition-colors duration-state-change ease-state-change ${
                      addMode === "manual"
                        ? "bg-surface-container-high text-on-surface"
                        : "text-outline hover:text-on-surface"
                    }`}
                  >
                    Tambah Manual
                  </button>
                </div>

                {addMode === "auto" ? (
                  <div
                    role="tabpanel"
                    id="panel-add-auto"
                    aria-labelledby="tab-add-auto"
                    tabIndex={0}
                    className="flex flex-col gap-4"
                  >
                    <p className="font-body text-body-sm text-on-surface-variant">
                      Masuk ke akun Tidal melalui halaman resmi{" "}
                      <code className="font-mono text-mono-sm text-on-surface">
                        login.tidal.com
                      </code>
                      . Negara dan token akun dideteksi otomatis.
                    </p>

                    {/* Auto-Save & Redeploy Checkbox */}
                    <label
                      htmlFor="auto-save-toggle"
                      className="flex items-center gap-3 p-4 rounded-md bg-surface-container border border-outline-variant cursor-pointer"
                    >
                      <input
                        id="auto-save-toggle"
                        type="checkbox"
                        checked={autoSaveEnabled}
                        onChange={(e) => setAutoSaveEnabled(e.target.checked)}
                        className="h-4 w-4 shrink-0 rounded-sm bg-surface-container-lowest border-outline text-primary focus:ring-primary"
                      />
                      <span className="font-body text-body-sm text-on-surface select-none">
                        Auto-Simpan ke Vercel &amp; Pemicu Redeploy Otomatis{" "}
                        <span className="text-outline">
                          (Perbarui TIDAL_ACCOUNTS saat login selesai)
                        </span>
                      </span>
                    </label>

                    {/* Primary Action Button */}
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleStartTidalLogin}
                        disabled={
                          flowState === "starting" ||
                          flowState === "waiting_user"
                        }
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary text-on-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary px-5 py-2.5 font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {flowState === "starting" ||
                        flowState === "waiting_user" ? (
                          <IconRefresh className="h-4 w-4 animate-spin shrink-0" />
                        ) : (
                          <IconLogin className="h-4 w-4 shrink-0" />
                        )}
                        <span>
                          {flowState === "starting"
                            ? "Membuka Popup Tidal..."
                            : flowState === "waiting_user"
                              ? "Menunggu Otorisasi Tidal..."
                              : "Login dengan Tidal"}
                        </span>
                      </button>

                      {(flowState === "starting" ||
                        flowState === "waiting_user") && (
                        <button
                          type="button"
                          onClick={handleCancelFlow}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-surface-container border border-outline-variant px-4 py-2.5 font-label text-label-lg text-on-surface hover:bg-surface-container-high transition-colors duration-state-change ease-state-change"
                        >
                          <span>Batalkan</span>
                        </button>
                      )}
                    </div>

                    {/* Active Progress Status Banner */}
                    {flowState === "waiting_user" && (
                      <div className="flex flex-col gap-3 rounded-md border border-primary bg-surface-container p-4">
                        <div className="flex items-start gap-3">
                          <IconRefresh className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" />
                          <div className="flex flex-col gap-1">
                            <p className="font-label text-label-lg text-on-surface">
                              {flowMessage}
                            </p>
                            <p className="font-body text-body-sm text-on-surface-variant">
                              Jendela popup Tidal sedang terbuka. Setelah Anda
                              mengonfirmasi, jendela akan tertutup otomatis.
                            </p>
                          </div>
                        </div>

                        {activeUserCode && (
                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant pt-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-body text-body-sm text-outline">
                                Kode Verifikasi:
                              </span>
                              <code className="rounded-sm border border-outline-variant bg-surface-container-lowest px-2.5 py-1 font-mono text-mono-md font-semibold tracking-wider text-on-surface">
                                {activeUserCode}
                              </code>
                              <button
                                type="button"
                                onClick={handleCopyCode}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-outline-variant bg-surface-container-low px-2.5 py-1 font-label text-label-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-state-change ease-state-change"
                              >
                                {codeCopied ? (
                                  <>
                                    <IconCheck className="h-3.5 w-3.5 text-success" />
                                    <span>Tersalin</span>
                                  </>
                                ) : (
                                  <>
                                    <IconCopy className="h-3.5 w-3.5" />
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
                                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-outline-variant bg-surface-container-low px-3 py-1.5 font-label text-label-sm text-on-surface hover:bg-surface-container-high transition-colors duration-state-change ease-state-change"
                                >
                                  <span>Buka Ulang Popup</span>
                                  <IconExternalLink className="h-3.5 w-3.5" />
                                </button>
                                <a
                                  href={activeVerificationUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-outline-variant bg-surface-container-low px-3 py-1.5 font-label text-label-sm text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors duration-state-change ease-state-change"
                                >
                                  <span>Tab Baru</span>
                                  <IconExternalLink className="h-3.5 w-3.5" />
                                </a>
                              </div>
                            )}
                          </div>
                        )}

                        {popupBlocked && (
                          <div
                            role="alert"
                            className="flex items-start gap-2 rounded-md border border-warning bg-warning-container p-3 text-body-sm text-on-warning-container"
                          >
                            <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                            <div>
                              <p className="font-medium">
                                Popup terblokir oleh browser.
                              </p>
                              <p className="mt-0.5">
                                Gunakan tombol &quot;Tab Baru&quot; di atas
                                untuk membuka tautan Tidal secara manual. Polling
                                tetap berjalan.
                              </p>
                            </div>
                          </div>
                        )}

                        {!popupBlocked && popupClosedEarly && (
                          <div
                            role="alert"
                            className="flex items-start gap-2 rounded-md border border-warning bg-warning-container p-3 text-body-sm text-on-warning-container"
                          >
                            <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                            <div>
                              <p className="font-medium">
                                Popup ditutup sebelum otorisasi selesai.
                              </p>
                              <p className="mt-0.5">
                                Klik &quot;Buka Ulang Popup&quot; jika Anda
                                belum menyelesaikan login di Tidal, atau klik
                                &quot;Batalkan&quot;.
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Error Banner */}
                    {flowError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-md border border-error bg-error-container px-4 py-3 text-body-sm text-on-error-container"
                      >
                        <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{flowError}</span>
                      </div>
                    )}

                    {/* Success Card with Vercel Status */}
                    {flowState === "success" && flowSuccessData && (
                      <div
                        role="status"
                        className="flex flex-col gap-3 rounded-md border border-success bg-success-container p-4 text-body-sm text-on-success-container"
                      >
                        <div className="flex items-start gap-2.5">
                          <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
                          <div className="flex flex-col gap-1.5">
                            <p className="font-title text-title-md">
                              Akun Tidal Berhasil Ditambahkan
                            </p>
                            {flowSuccessData.accountSummary && (
                              <div className="flex flex-wrap items-center gap-2 font-mono text-mono-sm">
                                <span className="rounded-sm border border-current/25 px-2 py-0.5">
                                  ID: {flowSuccessData.accountSummary.id}
                                </span>
                                <span className="rounded-sm border border-current/25 px-2 py-0.5">
                                  Negara:{" "}
                                  {flowSuccessData.accountSummary.countryCode}
                                </span>
                                {flowSuccessData.accountSummary.username && (
                                  <span className="inline-flex items-center gap-1 rounded-sm border border-current/25 px-2 py-0.5">
                                    <IconUser className="h-3.5 w-3.5" />
                                    {flowSuccessData.accountSummary.username}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {flowSuccessData.savedToVercel ? (
                          <div className="rounded-md border border-current/25 p-3">
                            <div className="flex items-center gap-2">
                              <IconCheck className="h-4 w-4 shrink-0" />
                              <span className="font-medium">
                                Tersimpan ke Vercel Environment (Total:{" "}
                                {flowSuccessData.totalAccounts ?? "-"} akun)
                                &amp; Redeploy Dipicu!
                              </span>
                            </div>
                            <p className="mt-1 text-body-sm opacity-90">
                              Perubahan akan segera aktif dalam 1-2 menit
                              setelah build selesai.
                            </p>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-2 rounded-md border border-warning bg-warning-container p-3 text-on-warning-container">
                            <div className="flex items-start gap-2">
                              <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                              <div>
                                <p className="font-medium">
                                  Akun diterima, namun auto-save Vercel tidak
                                  berjalan.
                                </p>
                                <p className="mt-0.5 text-body-sm">
                                  {flowSuccessData.saveError ||
                                    "VERCEL_TOKEN atau VERCEL_PROJECT_ID belum dikonfigurasi di server."}
                                </p>
                              </div>
                            </div>

                            {flowSuccessData.mergedAccountsJson && (
                              <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant/40">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-mono text-mono-sm font-medium">
                                    Salin nilai TIDAL_ACCOUNTS JSON untuk
                                    Vercel:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyFallbackJson(
                                        flowSuccessData.mergedAccountsJson
                                      )
                                    }
                                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-current px-2.5 py-1 font-label text-label-sm"
                                  >
                                    {fallbackCopied ? (
                                      <>
                                        <IconCheck className="h-3.5 w-3.5" />
                                        <span>Tersalin</span>
                                      </>
                                    ) : (
                                      <>
                                        <IconCopy className="h-3.5 w-3.5" />
                                        <span>Salin JSON</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                                <pre className="max-h-36 overflow-auto rounded-md border border-outline-variant bg-surface-container-lowest p-3 font-mono text-mono-sm text-on-surface">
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
                    role="tabpanel"
                    id="panel-add-manual"
                    aria-labelledby="tab-add-manual"
                    tabIndex={0}
                    onSubmit={handleAddManualAccount}
                    className="grid gap-4 sm:grid-cols-2"
                  >
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="manual-refresh-token"
                        className="block font-label text-label-lg text-on-surface"
                      >
                        OAuth Refresh Token
                      </label>
                      <input
                        id="manual-refresh-token"
                        type="password"
                        value={manualRefreshToken}
                        onChange={(e) => setManualRefreshToken(e.target.value)}
                        placeholder="Tempel refresh_token Tidal di sini..."
                        className="mt-1.5 min-h-[44px] w-full rounded-md bg-surface-container-lowest border border-outline-variant px-4 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="manual-client-id"
                        className="block font-label text-label-lg text-on-surface"
                      >
                        Client ID
                      </label>
                      <input
                        id="manual-client-id"
                        type="text"
                        value={manualClientId}
                        onChange={(e) => setManualClientId(e.target.value)}
                        placeholder="Client ID OAuth Tidal"
                        className="mt-1.5 min-h-[44px] w-full rounded-md bg-surface-container-lowest border border-outline-variant px-4 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="manual-client-secret"
                        className="block font-label text-label-lg text-on-surface"
                      >
                        Client Secret
                      </label>
                      <input
                        id="manual-client-secret"
                        type="password"
                        value={manualClientSecret}
                        onChange={(e) => setManualClientSecret(e.target.value)}
                        placeholder="Client Secret OAuth Tidal"
                        className="mt-1.5 min-h-[44px] w-full rounded-md bg-surface-container-lowest border border-outline-variant px-4 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="manual-id"
                        className="block font-label text-label-lg text-on-surface"
                      >
                        Label / ID Akun (opsional)
                      </label>
                      <input
                        id="manual-id"
                        type="text"
                        value={manualId}
                        onChange={(e) => setManualId(e.target.value)}
                        placeholder="akun-cadangan-1"
                        className="mt-1.5 min-h-[44px] w-full rounded-md bg-surface-container-lowest border border-outline-variant px-4 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="manual-country"
                        className="block font-label text-label-lg text-on-surface"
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
                        className="mt-1.5 min-h-[44px] w-full rounded-md bg-surface-container-lowest border border-outline-variant px-4 py-2 font-mono text-mono-md uppercase text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
                      />
                    </div>

                    {manualError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-md border border-error bg-error-container px-4 py-3 text-body-sm text-on-error-container sm:col-span-2"
                      >
                        <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{manualError}</span>
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary text-on-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary px-5 py-2.5 font-label text-label-lg transition-colors duration-state-change ease-state-change"
                      >
                        <IconPlus className="h-4 w-4 shrink-0" />
                        <span>Tambahkan ke Pool</span>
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
          tabIndex={0}
          hidden={activeWorkspaceTab !== "catalog"}
        >
          <CatalogBrowser
            adminPassword={adminPassword}
            streamBaseUrl={manifestInfo?.streamBaseUrl ?? null}
            activeTrackId={playback?.track.id ?? null}
            onPlayStream={setPlayback}
          />
        </div>
      </div>

      <AudioPlayerBar
        playback={playback}
        adminPassword={adminPassword}
        onFallbackToLossless={handleFallbackToLossless}
        onClose={handleClosePlayer}
      />
    </div>
  );
}
