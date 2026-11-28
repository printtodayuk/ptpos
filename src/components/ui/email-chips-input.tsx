'use client';

import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parsePendingEmails(
  list: string[],
  pendingInput: string
): { valid: string[]; invalid: string[] } {
  const merged = [...list];
  const invalid: string[] = [];
  const tokens = pendingInput
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    if (!EMAIL_REGEX.test(token)) {
      invalid.push(token);
    } else if (!merged.some((e) => e.toLowerCase() === token.toLowerCase())) {
      merged.push(token);
    }
  }
  return { valid: merged, invalid };
}

type EmailChipsInputProps = {
  id: string;
  label: string;
  emails: string[];
  onChange: (emails: string[]) => void;
  inputValue: string;
  onInputChange: (val: string) => void;
  placeholder: string;
  helperText?: string;
};

export function EmailChipsInput({
  id,
  label,
  emails,
  onChange,
  inputValue,
  onInputChange,
  placeholder,
  helperText,
}: EmailChipsInputProps) {
  const [error, setError] = useState<string | null>(null);

  const commitTokens = (raw: string) => {
    const tokens = raw
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length === 0) return;

    const next = [...emails];
    const invalid: string[] = [];

    for (const token of tokens) {
      if (!EMAIL_REGEX.test(token)) {
        invalid.push(token);
      } else if (!next.some((e) => e.toLowerCase() === token.toLowerCase())) {
        next.push(token);
      }
    }

    onChange(next);
    if (invalid.length > 0) {
      setError(`Invalid email: ${invalid.join(', ')}`);
      onInputChange(invalid.join(' '));
    } else {
      setError(null);
      onInputChange('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
      if (inputValue.trim()) {
        e.preventDefault();
        commitTokens(inputValue);
      }
    } else if (e.key === 'Backspace' && !inputValue && emails.length > 0) {
      onChange(emails.slice(0, -1));
    }
  };

  const removeEmail = (target: string) => {
    onChange(emails.filter((e) => e !== target));
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </Label>
      <div className="rounded-xl border bg-background p-2 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 space-y-2">
        {emails.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {emails.map((email) => (
              <Badge
                key={email}
                variant="secondary"
                className="pl-2.5 pr-1 py-1 text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800 flex items-center gap-1"
              >
                <span>{email}</span>
                <button
                  type="button"
                  onClick={() => removeEmail(email)}
                  className="rounded-full p-0.5 hover:bg-indigo-200/70 dark:hover:bg-indigo-800/70"
                  aria-label={`Remove ${email}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <Input
            id={id}
            type="email"
            value={inputValue}
            onChange={(e) => {
              setError(null);
              onInputChange(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (/[\s,;]/.test(pasted)) {
                e.preventDefault();
                commitTokens(pasted);
              }
            }}
            placeholder={placeholder}
            className="border-0 shadow-none focus-visible:ring-0 h-8 px-1.5 text-sm"
          />
          {inputValue.trim() && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => commitTokens(inputValue)}
              className="h-7 px-2 text-xs text-indigo-600 hover:text-indigo-700 shrink-0"
            >
              <Plus className="h-3.5 w-3.5 mr-0.5" />
              Add
            </Button>
          )}
        </div>
      </div>
      {error && <p className="text-xs text-destructive font-medium">{error}</p>}
      {helperText && !error && <p className="text-[11px] text-muted-foreground">{helperText}</p>}
    </div>
  );
}
