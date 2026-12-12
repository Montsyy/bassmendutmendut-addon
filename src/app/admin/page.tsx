import Link from "next/link";
import { AdminPanel } from "@/components/AdminPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { IconArrowLeft, IconLock, IconSpeed } from "@/components/icons";

export default function AdminPage() {
  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <header className="sticky top-0 z-30 bg-surface-container-lowest border-b border-outline-variant transition-colors duration-state-change ease-state-change">
        <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex flex-wrap items-center gap-2 sm:gap-2.5">
            <Link
              href="/"
              className="font-headline text-headline-md text-on-surface hover:text-primary transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
            >
              bassnyamendutmendut
            </Link>
            <span className="text-outline" aria-hidden="true">
              /
            </span>
            <span className="font-headline text-headline-md text-primary">
              admin
            </span>
            <span
              role="status"
              className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-label text-label-sm"
            >
              v5.9
            </span>
            <span
              role="status"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-label text-label-sm"
            >
              <IconLock className="h-3.5 w-3.5 text-outline" />
              <span>Private Workspace</span>
            </span>
          </div>

          <nav
            aria-label="Navigasi admin"
            className="flex shrink-0 flex-wrap items-center gap-2"
          >
            <ThemeToggle />
            <Link
              href="/performance"
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-2 px-3.5 py-2 rounded-md bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              <IconSpeed className="h-4 w-4 text-primary shrink-0" />
              <span>Performance</span>
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-2 px-3.5 py-2 rounded-md bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              <IconArrowLeft className="h-4 w-4 text-primary shrink-0" />
              <span>Dashboard</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 pb-44 sm:pb-32 flex flex-col gap-8">
        <AdminPanel />
      </main>

      <footer className="border-t border-outline-variant bg-surface-container-lowest">
        <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 font-mono text-mono-sm text-outline">
          <span>bassnyamendutmendut v5.7</span>
          <span>Private Admin Workspace</span>
        </div>
      </footer>
    </div>
  );
}
