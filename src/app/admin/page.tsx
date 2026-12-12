import Link from "next/link";
import { AdminPanel } from "@/components/AdminPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { IconAdmin, IconLock, IconRadio, IconSpeed } from "@/components/icons";

export default function AdminPage() {
  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <header className="sticky top-0 z-30 border-b border-outline-variant bg-surface-container-low transition-colors duration-state-change ease-state-change">
        <div className="max-w-[1120px] w-full mx-auto px-4 sm:px-6 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="min-w-0 flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="flex items-center gap-2 font-headline text-[20px] leading-[28px] font-bold tracking-[-0.02em] text-on-surface hover:text-primary transition-colors duration-state-change ease-state-change"
            >
              <span
                className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-primary/15 text-primary border border-primary/30"
                aria-hidden="true"
              >
                <IconRadio className="h-4 w-4" />
              </span>
              <span>bassnyamendutmendut</span>
            </Link>
            <span className="font-mono text-[11px] text-on-surface-variant" aria-hidden="true">
              /
            </span>
            <span className="font-mono text-[11px] font-medium text-primary">
              admin
            </span>
            <span
              role="status"
              className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant font-mono text-[11px] font-medium tabular-nums text-on-surface-variant"
            >
              v5.9
            </span>
            <span
              role="status"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container border border-outline-variant font-mono text-[11px] font-medium text-on-surface-variant"
            >
              <IconLock className="h-3 w-3" />
              <span>Private Workspace</span>
            </span>
          </div>

          <nav
            aria-label="Navigasi admin"
            className="flex flex-wrap items-center gap-2"
          >
            <ThemeToggle />
            <div className="inline-flex items-center p-1 rounded-md bg-surface-container border border-outline-variant gap-1">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-on-surface-variant hover:text-on-surface font-body text-[11px] font-medium tracking-[0.02em] transition-colors duration-state-change ease-state-change"
              >
                <span>Dashboard</span>
              </Link>
              <Link
                href="/performance"
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-on-surface-variant hover:text-on-surface font-body text-[11px] font-medium tracking-[0.02em] transition-colors duration-state-change ease-state-change"
              >
                <IconSpeed className="h-3.5 w-3.5" />
                <span>Performance</span>
              </Link>
              <Link
                href="/admin"
                aria-current="page"
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-primary text-on-primary font-body font-semibold text-[11px] tracking-[0.02em]"
              >
                <IconAdmin className="h-3.5 w-3.5" />
                <span>Admin</span>
              </Link>
            </div>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-[1120px] w-full mx-auto px-4 sm:px-6 py-6 pb-44 sm:pb-32 flex flex-col gap-6">
        <AdminPanel />
      </main>

      <footer className="border-t border-outline-variant py-3">
        <div className="max-w-[1120px] w-full mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 font-mono text-[11px] text-on-surface-variant">
          <span>bassnyamendutmendut v5.9</span>
          <span>Private Admin Workspace</span>
        </div>
      </footer>
    </div>
  );
}
