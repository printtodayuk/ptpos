'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart4,
  Briefcase,
  ClipboardList,
  Clock,
  Contact,
  File,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareQuote,
  Receipt,
  UserCheck,
  Users,
} from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useSession } from '@/components/auth/session-provider';
import { useFeatures } from '@/components/features/feature-provider';
import type { AppFeatures } from '@/lib/types';

type NavLinkItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  featureKey?: keyof AppFeatures;
};

const primaryTabs: NavLinkItem[] = [
  { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { href: '/job-sheet', label: 'Jobs', icon: ClipboardList, featureKey: 'createJobSheet' },
  { href: '/non-invoicing', label: 'PT Till', icon: File, featureKey: 'transactions' },
  { href: '/invoice-generator', label: 'Invoices', icon: FileText, featureKey: 'createInvoice' },
];

const allModules: NavLinkItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/job-sheet', label: 'Job Sheet', icon: ClipboardList, featureKey: 'createJobSheet' },
  { href: '/js-report', label: 'JS Report', icon: FileSpreadsheet, featureKey: 'reports' },
  { href: '/quotation', label: 'Quotation', icon: MessageSquareQuote, featureKey: 'createQuotation' },
  { href: '/quotation-report', label: 'Quotation Report', icon: FileText, featureKey: 'reports' },
  { href: '/invoice-generator', label: 'Invoices', icon: FileText, featureKey: 'createInvoice' },
  { href: '/non-invoicing', label: 'PT Till', icon: File, featureKey: 'transactions' },
  { href: '/expensed', label: 'Expensed', icon: Receipt, featureKey: 'expenses' },
  { href: '/contact-list', label: 'Contact List', icon: Contact, featureKey: 'manageContacts' },
  { href: '/reporting', label: 'Transactions', icon: BarChart4, featureKey: 'transactions' },
  { href: '/attendance', label: 'Attendance', icon: Clock, featureKey: 'attendance' },
  { href: '/attendance-report', label: 'Time Report', icon: Briefcase, featureKey: 'reports' },
  { href: '/admin', label: 'Admin', icon: UserCheck },
  { href: '/admin-time', label: 'Admin-Time', icon: Users },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  const { features } = useFeatures();
  const { logout, operator } = useSession();
  const [moreOpen, setMoreOpen] = useState(false);

  const visibleTabs = primaryTabs.filter(
    (tab) => !tab.featureKey || features[tab.featureKey]
  );

  const visibleModules = allModules.filter(
    (mod) => !mod.featureKey || features[mod.featureKey]
  );

  const isSecondaryRouteActive =
    !visibleTabs.some((t) => pathname === t.href) &&
    visibleModules.some((m) => pathname === m.href);

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-border bg-background/95 backdrop-blur-md shadow-[0_-4px_20px_rgba(0,0,0,0.08)] print-hide"
    >
      <div
        className="grid items-stretch h-16 px-1"
        style={{
          gridTemplateColumns: `repeat(${visibleTabs.length + 1}, minmax(0, 1fr))`,
        }}
      >
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 min-h-[44px] min-w-0 px-1 text-[11px] font-semibold transition-colors',
                active
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className={cn('h-5 w-5 shrink-0', active && 'text-primary')} />
              <span className="truncate max-w-full">{tab.label}</span>
            </Link>
          );
        })}

        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 min-h-[44px] min-w-0 px-1 text-[11px] font-semibold transition-colors',
                isSecondaryRouteActive
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Menu className="h-5 w-5 shrink-0" />
              <span className="truncate max-w-full">More</span>
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="rounded-t-3xl max-h-[82dvh] overflow-y-auto px-4 pb-8">
            <SheetHeader className="text-left pb-3 border-b">
              <SheetTitle className="flex items-center justify-between text-base font-bold">
                <span>All EPOS Modules</span>
                {operator && (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                    {operator}
                  </span>
                )}
              </SheetTitle>
            </SheetHeader>

            <div className="grid grid-cols-2 gap-3 py-4">
              {visibleModules.map((mod) => {
                const Icon = mod.icon;
                const active = pathname === mod.href;
                return (
                  <Link
                    key={mod.href}
                    href={mod.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-2xl border p-3 min-h-[48px] min-w-0 text-sm font-semibold transition-colors',
                      active
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-card hover:bg-muted/50 text-foreground'
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{mod.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setMoreOpen(false);
                  logout();
                }}
                className="w-full min-h-[44px] rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 font-semibold"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Logout {operator || ''}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  );
}
