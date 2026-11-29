'use client';

import React, { useState } from 'react';
import { Filter, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

type MobileFilterSheetProps = {
  title?: string;
  activeCount?: number;
  onClear?: () => void;
  children: React.ReactNode;
  triggerLabel?: string;
};

export function MobileFilterSheet({
  title = 'Filters',
  activeCount = 0,
  onClear,
  children,
  triggerLabel = 'Filter',
}: MobileFilterSheetProps) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="md:hidden min-h-[44px] rounded-xl px-4 font-semibold shrink-0 gap-2"
        >
          <Filter className="h-4 w-4 text-indigo-600" />
          <span>{triggerLabel}</span>
          {activeCount > 0 && (
            <Badge variant="default" className="h-5 px-1.5 text-[11px] rounded-full">
              {activeCount}
            </Badge>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="rounded-t-3xl max-h-[85dvh] overflow-y-auto px-5 pb-6">
        <SheetHeader className="text-left pb-3 border-b">
          <SheetTitle className="text-base font-bold flex items-center gap-2">
            <Filter className="h-4 w-4 text-indigo-600" />
            <span>{title}</span>
          </SheetTitle>
        </SheetHeader>

        <div className="py-4 space-y-4">{children}</div>

        <SheetFooter className="flex-row gap-3 pt-3 border-t">
          {onClear && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClear();
                setOpen(false);
              }}
              className="flex-1 min-h-[44px] rounded-xl font-semibold"
            >
              <X className="mr-1.5 h-4 w-4" />
              Reset
            </Button>
          )}
          <Button
            type="button"
            onClick={() => setOpen(false)}
            className="flex-1 min-h-[44px] rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            Done
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
