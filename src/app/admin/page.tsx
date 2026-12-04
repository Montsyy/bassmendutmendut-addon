import Link from "next/link";
import { AdminPanel } from "@/components/AdminPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { IconArrowLeft, IconLock } from "@/components/icons";

export default function AdminPage() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[var(--bg-canvas)] pb-28">
      {/* Ambient mesh background */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[420px] overflow-hidden">
        <div className="mesh-blob mesh-blob-indigo -top-20 right-[10%] h-72 w-72 opacity-[0.16] blur-3xl" />
        <div className="mesh-blob mesh-blob-sky top-16 left-[6%] h-64 w-64 opacity-20 blur-3xl" />
        <div className="mesh-blob mesh-blob-emerald top-36 left-[45%] h-48 w-48 opacity-[0.12] blur-3xl" />
      </div>

      <header className="header-gradient-line glass sticky top-0 z-30 border-b border-[var(--border-hairline)] transition-colors duration-150">
        <div className="relative mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="truncate font-mono text-sm font-semibold tracking-tight text-[var(--text-primary)] sm:text-base">
                <span className="text-gradient-brand font-bold">
                  bassnyamendutmendut
                </span>
                <span className="text-[var(--text-secondary)]"> / admin</span>
              </h1>
              <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                v5.5.0
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                <IconLock className="h-3 w-3 text-[var(--text-muted)]" />
                <span>Private Workspace</span>
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Private unified manifest, multi-source catalog search &amp;
              player, Tidal account pool, and Vercel sync
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <Link
              href="/"
              className="btn-admin-glow inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
            >
              <IconArrowLeft className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <AdminPanel />
      </main>
    </div>
  );
}
