import Link from "next/link";
import { AdminPanel } from "@/components/AdminPanel";
import { IconArrowLeft } from "@/components/icons";

export default function AdminPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-page)] pb-16">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)] sm:text-xl">
              bassnyamendutmendut / admin
            </h1>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Tidal account pool health check, device login, and Vercel sync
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
