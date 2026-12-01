import Link from "next/link";
import { AdminPanel } from "@/components/AdminPanel";
import { IconArrowLeft, IconLock } from "@/components/icons";
import { APP_VERSION } from "@/lib/version";

export default function AdminPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-page)] pb-28">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="truncate font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)] sm:text-xl">
                bassnyamendutmendut / admin
              </h1>
              <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                v{APP_VERSION}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                <IconLock className="h-3 w-3 text-[var(--text-muted)]" />
                <span>Private Workspace</span>
              </span>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Private manifest URL, catalog search &amp; player, Tidal account
              pool, and Vercel sync
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <IconArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <AdminPanel />
      </main>
    </div>
  );
}
