'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Download,
  Landmark,
  Loader2,
  Lock,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { InvoiceView } from '@/components/invoices/invoice-view';
import { exportToPdfA4 } from '@/lib/pdf-utils';
import type { CompanyProfile, Invoice } from '@/lib/types';

export default function PublicInvoicePayPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || '';
  const invoiceRef = useRef<HTMLDivElement>(null);

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const [justPaid, setJustPaid] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [recordedTxId, setRecordedTxId] = useState<string | null>(null);
  const [currentUrl, setCurrentUrl] = useState<string>('');

  useEffect(() => {
    if (!token) return;
    let active = true;

    const search =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const sessionId = search?.get('session_id') || '';
    const paidFlag = search?.get('paid') === '1';
    const cancelFlag = search?.get('cancelled') === '1';

    if (typeof window !== 'undefined') {
      setCurrentUrl(`${window.location.origin}/pay/${token}`);
    }
    if (cancelFlag) setCancelled(true);

    const apiUrl = sessionId
      ? `/api/pay/${encodeURIComponent(token)}?session_id=${encodeURIComponent(sessionId)}`
      : `/api/pay/${encodeURIComponent(token)}`;

    fetch(apiUrl)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (!data.success || !data.invoice) {
          setErrorMsg(data.message || 'Invoice not found.');
        } else {
          setInvoice(data.invoice);
          setCompanyProfile(data.companyProfile || null);
          if (paidFlag || data.transactionId) {
            setJustPaid(true);
            if (data.transactionId) setRecordedTxId(data.transactionId);
          }
        }
      })
      .catch(() => {
        if (active) setErrorMsg('Could not load invoice details. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handlePayNow = async () => {
    setCheckoutError(null);
    setIsCheckingOut(true);
    try {
      const res = await fetch(`/api/pay/${encodeURIComponent(token)}/checkout`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.url) {
        setCheckoutError(json.message || 'Could not start online checkout.');
        setIsCheckingOut(false);
        return;
      }
      window.location.href = json.url;
    } catch {
      setCheckoutError('Network error starting payment. Please try again.');
      setIsCheckingOut(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!invoiceRef.current || !invoice) return;
    setIsDownloadingPdf(true);
    try {
      await exportToPdfA4(invoiceRef.current, `Tax-Invoice-${invoice.invoiceId}.pdf`);
    } catch (err) {
      console.error('Failed downloading invoice PDF:', err);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-slate-100 flex flex-col items-center justify-center p-6">
        <Loader2 className="h-9 w-9 animate-spin text-indigo-600 mb-3" />
        <p className="text-sm font-semibold text-slate-600">Loading Tax Invoice...</p>
      </div>
    );
  }

  if (errorMsg || !invoice) {
    return (
      <div className="min-h-[100dvh] bg-slate-100 flex items-center justify-center p-4">
        <Card className="max-w-md w-full rounded-2xl shadow-lg">
          <CardContent className="p-6 text-center space-y-3">
            <AlertCircle className="h-10 w-10 text-rose-500 mx-auto" />
            <h1 className="text-lg font-bold">Invoice Unavailable</h1>
            <p className="text-sm text-muted-foreground">
              {errorMsg || 'This payment link is invalid or has expired.'}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const totalAmount = Number(invoice.totalAmount || 0);
  const paidAmount =
    typeof invoice.paidAmount === 'number'
      ? invoice.paidAmount
      : invoice.status === 'Paid'
      ? totalAmount
      : 0;
  const dueAmount =
    typeof invoice.dueAmount === 'number'
      ? Math.max(0, invoice.dueAmount)
      : Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));

  const isPaidInFull = dueAmount <= 0 || invoice.status === 'Paid';
  const canPayOnline = !isPaidInFull && Boolean(companyProfile?.onlinePaymentsEnabled);

  return (
    <div className="min-h-[100dvh] bg-slate-100 dark:bg-slate-950 overflow-x-hidden pb-12">
      {/* Sticky Top Action Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b shadow-sm print-hide">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {companyProfile?.logoUrl ? (
              <img
                src={companyProfile.logoUrl}
                alt={companyProfile.name}
                className="h-9 w-auto object-contain shrink-0"
              />
            ) : (
              <span className="font-extrabold text-base truncate">{companyProfile?.name}</span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-slate-900 dark:text-white">
                  Invoice {invoice.invoiceId}
                </span>
                <Badge
                  className={
                    isPaidInFull
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-100 text-amber-800 border-amber-300'
                  }
                >
                  {isPaidInFull ? 'Paid' : `Due £${dueAmount.toFixed(2)}`}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground truncate">
                Billed to {invoice.clientName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => window.print()}
              className="min-h-[44px] rounded-xl text-xs font-semibold"
            >
              <Printer className="mr-1.5 h-4 w-4" /> Print
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isDownloadingPdf}
              onClick={handleDownloadPdf}
              className="min-h-[44px] rounded-xl text-xs font-semibold"
            >
              {isDownloadingPdf ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-1.5 h-4 w-4" />
              )}
              PDF
            </Button>
            {canPayOnline && (
              <Button
                type="button"
                disabled={isCheckingOut}
                onClick={handlePayNow}
                className="flex-1 sm:flex-none min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 shadow-md"
              >
                {isCheckingOut ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Redirecting...
                  </>
                ) : (
                  <>
                    <CreditCard className="mr-2 h-4 w-4" /> Pay £{dueAmount.toFixed(2)} Now
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-5 space-y-5">
        {/* Status Banners */}
        {justPaid && isPaidInFull && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 flex items-start gap-3 text-emerald-900 shadow-sm print-hide">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-bold text-sm sm:text-base">Payment Confirmed — Thank You!</h2>
              <p className="text-xs sm:text-sm text-emerald-800 mt-0.5">
                Your payment for invoice <strong>{invoice.invoiceId}</strong> has been received and
                recorded automatically{recordedTxId ? ` (Ref: ${recordedTxId})` : ''}.
              </p>
            </div>
          </div>
        )}

        {cancelled && !isPaidInFull && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-amber-900 shadow-sm print-hide">
            <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm">
              Online checkout was cancelled. You can try paying again anytime below.
            </p>
          </div>
        )}

        {checkoutError && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 flex items-start gap-3 text-rose-900 shadow-sm print-hide">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm">{checkoutError}</p>
          </div>
        )}

        {/* Prominent Mobile & Desktop Pay Card */}
        {!isPaidInFull && (
          <Card className="rounded-2xl border-indigo-200/80 shadow-md overflow-hidden print-hide">
            <CardContent className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-indigo-600" />
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    Secure Online Payment
                  </span>
                </div>
                <p className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                  £{dueAmount.toFixed(2)}{' '}
                  <span className="text-xs font-medium text-muted-foreground">amount due</span>
                </p>
                {canPayOnline ? (
                  <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded border bg-white text-black">
                       Pay
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded border bg-white text-slate-800">
                      G Pay
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded border bg-white text-slate-700">
                      Visa / Mastercard / Amex
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5 pt-1">
                    <Landmark className="h-4 w-4 shrink-0" />
                    Please complete payment via Bank Transfer using the account details on this invoice.
                  </p>
                )}
              </div>

              {canPayOnline && (
                <div className="flex flex-col items-stretch sm:items-end gap-1.5">
                  <Button
                    type="button"
                    size="lg"
                    disabled={isCheckingOut}
                    onClick={handlePayNow}
                    className="min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-8 shadow-lg text-base"
                  >
                    {isCheckingOut ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Opening Stripe...
                      </>
                    ) : (
                      <>
                        <Lock className="mr-2 h-4 w-4" /> Pay £{dueAmount.toFixed(2)} Now
                      </>
                    )}
                  </Button>
                  <span className="text-[11px] text-muted-foreground text-center sm:text-right">
                    Powered by Stripe &bull; Instant receipt &amp; auto confirmation
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Full A4 Tax Invoice Sheet */}
        <div className="w-full overflow-x-auto pb-4">
          <div ref={invoiceRef} className="shadow-xl mx-auto w-fit bg-white rounded-sm">
            <InvoiceView
              invoice={invoice}
              companyProfile={companyProfile}
              paymentUrl={currentUrl || null}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
