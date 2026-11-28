'use client';

import { ExternalLink, FileText, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';

type ExpenseA4PreviewProps = {
  previewUrl?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  emptyHint?: string;
};

export function ExpenseA4Preview({
  previewUrl,
  fileName,
  fileType,
  emptyHint = 'Upload a PDF or JPG/JPEG receipt to see a full A4 document preview here.',
}: ExpenseA4PreviewProps) {
  const isPdf =
    Boolean(fileType?.toLowerCase().includes('pdf')) ||
    Boolean(fileName?.toLowerCase().endsWith('.pdf')) ||
    Boolean(previewUrl?.toLowerCase().split('?')[0].endsWith('.pdf'));

  return (
    <div className="flex flex-col items-center w-full h-full">
      {previewUrl ? (
        <div className="w-full max-w-[210mm] space-y-2">
          <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
            <span className="truncate font-medium max-w-[70%]">
              {fileName || 'Attached Document'}
            </span>
            <Button variant="outline" size="sm" asChild className="h-7 px-2.5 text-xs bg-background">
              <a href={previewUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5 mr-1" />
                Open Full File
              </a>
            </Button>
          </div>

          {/* Full A4 Aspect Sheet */}
          <div className="w-full aspect-[210/297] min-h-[540px] bg-white shadow-xl border border-slate-300 rounded-sm overflow-hidden flex items-center justify-center">
            {isPdf ? (
              <iframe
                src={previewUrl}
                title={fileName || 'Expense PDF Preview'}
                className="w-full h-full min-h-[297mm] border-0 bg-white"
              />
            ) : (
              <img
                src={previewUrl}
                alt={fileName || 'Expense Receipt Preview'}
                className="w-full h-full object-contain bg-white"
              />
            )}
          </div>
        </div>
      ) : (
        <div className="w-full max-w-[210mm] aspect-[210/297] min-h-[540px] bg-white/80 dark:bg-slate-900/60 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl shadow-inner flex flex-col items-center justify-center p-8 text-center">
          <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-500 mb-4">
            <FileText className="h-10 w-10" />
          </div>
          <h4 className="font-bold text-base text-slate-800 dark:text-slate-200">
            Full A4 Document Preview
          </h4>
          <p className="text-xs text-muted-foreground max-w-xs mt-1.5 leading-relaxed">
            {emptyHint}
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
            <Upload className="h-3.5 w-3.5" />
            <span>Supports PDF, JPG, JPEG, PNG (up to 15MB)</span>
          </div>
        </div>
      )}
    </div>
  );
}
