'use client';

import React from 'react';
import Link from 'next/link';
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  SidebarFooter,
} from '@/components/ui/sidebar';
import { Logo } from '@/components/logo';
import { Nav } from '@/components/nav';
import { PinLock } from '@/components/auth/pin-lock';
import { SessionProvider, useSession } from '@/components/auth/session-provider';
import { FeatureProvider } from '@/components/features/feature-provider';
import { WorldClock } from '@/components/dashboard/world-clock';
import { PageTransition } from '@/components/common/page-transition';
import { MobileBottomNav } from '@/components/mobile/mobile-bottom-nav';

function AppHeader() {
  const { operator } = useSession();
  return (
    <>
      <header className="glass-header sticky top-0 z-30 flex h-16 items-center gap-3 px-3 sm:px-6 shadow-sm">
        <SidebarTrigger className="md:hidden min-h-[44px] min-w-[44px]" />
        <div className="flex-1 flex items-center gap-2 min-w-0">
          <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
            <span className="text-[#012169] dark:text-indigo-400">AI Studio</span>{' '}
            <span className="text-[#C8102E] dark:text-rose-500">EPOS</span>
          </h1>
          {operator && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold shrink-0 max-w-[120px] truncate">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="truncate">{operator}</span>
            </div>
          )}
        </div>
        <div className="hidden md:flex items-center gap-3 lg:gap-4 shrink-0">
          <WorldClock city="London" timeZone="Europe/London" />
          <WorldClock city="Dhaka" timeZone="Asia/Dhaka" />
          <WorldClock city="Saudi" timeZone="Asia/Riyadh" />
          <WorldClock city="China" timeZone="Asia/Shanghai" />
        </div>
      </header>
      <div className="grid grid-cols-4 gap-1 px-2 py-1.5 md:hidden bg-background/90 border-b border-border/70 text-center print-hide">
        <WorldClock city="London" timeZone="Europe/London" compact />
        <WorldClock city="Dhaka" timeZone="Asia/Dhaka" compact />
        <WorldClock city="Saudi" timeZone="Asia/Riyadh" compact />
        <WorldClock city="China" timeZone="Asia/Shanghai" compact />
      </div>
    </>
  );
}


export default function AppLayout({ children }: { children: React.ReactNode }) {
  
  return (
    <SessionProvider>
      <FeatureProvider>
        <PinLock>
          <SidebarProvider defaultOpen={false}>
            <div id="app-container" className="flex min-h-[100dvh] w-full overflow-x-hidden print-hide">
            <Sidebar collapsible="icon" className="border-r bg-card">
              <SidebarHeader className="p-4">
                <Link href="/dashboard" className="block group-data-[collapsible=icon]:hidden">
                  <Logo />
                </Link>
                <Link href="/dashboard" className="hidden group-data-[collapsible=icon]:block">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-printer"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><path d="M18 18h-2a2 2 0 0 0-2 2v2H8v-2a2 2 0 0 0-2-2H4"/><path d="M6 18h12"/></svg>
                </Link>
              </SidebarHeader>
              <SidebarContent>
                <Nav />
              </SidebarContent>
               <SidebarFooter className="p-4 flex flex-col gap-2">
                 <p className="text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
                   &copy; {new Date().getFullYear()}{' '}
                   <span style={{ color: '#012169', fontWeight: 600 }}>AI Studio</span>{' '}
                   <span style={{ color: '#C8102E', fontWeight: 600 }}>EPOS</span>
                 </p>
              </SidebarFooter>
            </Sidebar>
            <SidebarInset className="min-w-0 overflow-x-hidden">
              <AppHeader />
              <main className="flex-1 flex flex-col p-3 sm:p-4 md:p-6 pb-24 md:pb-6 bg-secondary/20 overflow-x-hidden min-w-0">
                <PageTransition>
                  {children}
                </PageTransition>
              </main>
              <footer className="text-center p-4 pb-24 md:pb-4 text-xs text-muted-foreground border-t">
                Developed by{' '}
                <a
                  href="mailto:info@remotizedit.com"
                  className="font-medium text-primary hover:underline"
                >
                  Fazle Rifat Anonto, RemotizedIT
                </a>
                .
              </footer>
              <MobileBottomNav />
            </SidebarInset>
          </div>
        </SidebarProvider>
      </PinLock>
      </FeatureProvider>
    </SessionProvider>
  );
}
