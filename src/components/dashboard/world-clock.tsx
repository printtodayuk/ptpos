'use client';

import { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';

type WorldClockProps = {
  city: string;
  timeZone: string;
  compact?: boolean;
};

export function WorldClock({ city, timeZone, compact = false }: WorldClockProps) {
  const [time, setTime] = useState<Date | null>(null);

  useEffect(() => {
    setTime(new Date());
    const timerId = setInterval(() => {
      setTime(new Date());
    }, 1000);

    return () => clearInterval(timerId);
  }, []);

  const timeString = time
    ? time.toLocaleTimeString('en-GB', {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
        second: compact ? undefined : '2-digit',
        hour12: true,
      })
    : compact
      ? '--:--'
      : '--:--:--';

  return (
    <div className="flex flex-col items-center justify-center text-center min-w-0">
      <div
        suppressHydrationWarning
        className={cn(
          'font-bold font-mono text-primary leading-tight whitespace-nowrap',
          compact ? 'text-[11px] sm:text-xs' : 'text-sm lg:text-lg xl:text-xl'
        )}
      >
        {timeString}
      </div>
      <p
        className={cn(
          'text-muted-foreground font-medium truncate max-w-full',
          compact ? 'text-[10px] leading-tight' : 'text-[11px]'
        )}
      >
        {city}
      </p>
    </div>
  );
}
