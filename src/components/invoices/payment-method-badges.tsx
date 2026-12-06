'use client';

import React from 'react';

type PaymentMethodBadgesProps = {
  size?: 'compact' | 'md';
  className?: string;
};

/**
 * Crisp inline-SVG payment badges (Apple Pay, Google Pay, Visa, Mastercard, Card)
 * Designed to render cleanly on Windows, macOS, mobile, Print windows, and html2canvas PDFs.
 */
export function PaymentMethodBadges({ size = 'compact', className = '' }: PaymentMethodBadgesProps) {
  const isCompact = size === 'compact';
  const badgeHeight = isCompact ? 24 : 30;
  const badgePadding = isCompact ? '0 7px' : '0 10px';
  const fontSize = isCompact ? 11 : 12.5;
  const iconHeight = isCompact ? 12 : 15;

  const pillStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: isCompact ? '3px' : '4px',
    height: `${badgeHeight}px`,
    padding: badgePadding,
    borderRadius: '5px',
    border: '1px solid #cbd5e1',
    backgroundColor: '#ffffff',
    color: '#0f172a',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    fontSize: `${fontSize}px`,
    fontWeight: 700,
    lineHeight: 1,
    boxSizing: 'border-box',
    whiteSpace: 'nowrap',
  };

  return (
    <div
      className={className}
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: isCompact ? '5px' : '7px',
      }}
    >
      {/* Apple Pay */}
      <span style={{ ...pillStyle, backgroundColor: '#000000', borderColor: '#000000', color: '#ffffff' }} title="Apple Pay">
        <svg
          width={iconHeight}
          height={iconHeight}
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          style={{ display: 'block', flexShrink: 0 }}
        >
          <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
        </svg>
        <span style={{ letterSpacing: '-0.01em' }}>Pay</span>
      </span>

      {/* Google Pay */}
      <span style={pillStyle} title="Google Pay">
        <svg
          width={iconHeight}
          height={iconHeight}
          viewBox="0 0 24 24"
          aria-hidden="true"
          style={{ display: 'block', flexShrink: 0 }}
        >
          <path
            fill="#4285F4"
            d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
          />
        </svg>
        <span style={{ color: '#3c4043', fontWeight: 600 }}>Pay</span>
      </span>

      {/* Visa */}
      <span style={pillStyle} title="Visa">
        <svg
          width={isCompact ? 30 : 36}
          height={iconHeight}
          viewBox="0 0 48 16"
          aria-hidden="true"
          style={{ display: 'block', flexShrink: 0 }}
        >
          <text
            x="24"
            y="13"
            textAnchor="middle"
            fill="#1A1F71"
            fontFamily="Arial, Helvetica, sans-serif"
            fontWeight="900"
            fontStyle="italic"
            fontSize="14.5"
            letterSpacing="0.5"
          >
            VISA
          </text>
        </svg>
      </span>

      {/* Mastercard */}
      <span style={pillStyle} title="Mastercard">
        <svg
          width={isCompact ? 24 : 28}
          height={isCompact ? 15 : 18}
          viewBox="0 0 32 20"
          aria-hidden="true"
          style={{ display: 'block', flexShrink: 0 }}
        >
          <circle cx="11.5" cy="10" r="7.5" fill="#EB001B" />
          <circle cx="20.5" cy="10" r="7.5" fill="#F79E1B" />
          <path
            d="M16 4.1a7.47 7.47 0 0 0-2.85 5.9A7.47 7.47 0 0 0 16 15.9a7.47 7.47 0 0 0 2.85-5.9A7.47 7.47 0 0 0 16 4.1z"
            fill="#FF5F00"
          />
        </svg>
      </span>

      {/* Card Icon */}
      <span style={{ ...pillStyle, color: '#334155', fontWeight: 600 }} title="Debit & Credit Cards">
        <svg
          width={isCompact ? 14 : 16}
          height={isCompact ? 11 : 13}
          viewBox="0 0 24 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{ display: 'block', flexShrink: 0 }}
        >
          <rect x="1.5" y="1.5" width="21" height="15" rx="2.5" />
          <line x1="1.5" y1="6.5" x2="22.5" y2="6.5" />
          <line x1="5.5" y1="12" x2="10" y2="12" />
        </svg>
        <span>Card</span>
      </span>
    </div>
  );
}
