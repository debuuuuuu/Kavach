"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { KavachMark } from "./kavach-mark";
import { NAV_GROUPS, NAV_ITEMS, isActive } from "./nav-config";

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-5" data-testid="sidebar-nav">
      {NAV_GROUPS.map((group) => (
        <div key={group.id}>
          <p className="mb-1.5 px-2.5 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">{group.label}</p>
          <ul className="flex flex-col gap-0.5">
            {NAV_ITEMS.filter((i) => i.group === group.id).map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href} className="relative">
                  {active && (
                    <motion.span layoutId="nav-active" className="absolute inset-0 rounded-md bg-sky-500/10 ring-1 ring-inset ring-sky-500/20" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
                  )}
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    data-testid={item.testId}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
                      active ? "text-sky-100" : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-100",
                    )}
                  >
                    <item.icon className={cn("h-4 w-4", active ? "text-sky-400" : "text-slate-500")} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function SidebarBrand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-2.5" data-testid="sidebar-brand-link">
      <KavachMark className="text-sky-400" />
      <div className="leading-tight">
        <p className="text-sm font-semibold tracking-tight text-slate-50">Kavach</p>
        <p className="text-[10px] text-slate-500">Agentic Commerce Network</p>
      </div>
    </Link>
  );
}

export function SidebarFooter() {
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-border bg-background/40 p-2.5" data-testid="sidebar-business-card">
      <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-800 text-xs font-semibold text-slate-200">SR</div>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-xs font-medium text-slate-100">Spice Route Bistro</p>
        <p className="truncate text-[11px] text-slate-500">Bengaluru · Buyer</p>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-border bg-[#060b17] px-3 py-4 lg:flex" data-testid="app-sidebar">
      <SidebarBrand />
      <div className="mt-7 flex-1 overflow-y-auto scrollbar-thin">
        <SidebarNav />
      </div>
      <SidebarFooter />
    </aside>
  );
}
