import Link from "next/link";
import { AdminPanel } from "@/components/AdminPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { IconArrowLeft, IconLock } from "@/components/icons";

export default function AdminPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] pb-28">
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/85 backdrop-blur-md transition-colors duration-150">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="truncate font-mono text-sm font-semibold tracking-tight text-[var(--text-primary)] sm:text-base">
                bassnyamendutmendut / admin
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
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
            >
              <IconArrowLeft className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <AdminPanel />
      </main>
    </div>
  );
}
