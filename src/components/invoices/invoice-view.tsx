'use client';

import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import QRCode from 'qrcode';
import type { Invoice, CompanyProfile } from '@/lib/types';

type InvoiceViewProps = {
  invoice: Invoice;
  companyProfile?: CompanyProfile | null;
  paymentUrl?: string | null;
};

export function InvoiceView({ invoice, companyProfile, paymentUrl }: InvoiceViewProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [resolvedPayUrl, setResolvedPayUrl] = useState<string | null>(paymentUrl || null);

  useEffect(() => {
    if (paymentUrl) {
      setResolvedPayUrl(paymentUrl);
      return;
    }
    if (invoice?.paymentToken && typeof window !== 'undefined') {
      setResolvedPayUrl(`${window.location.origin}/pay/${invoice.paymentToken}`);
    } else {
      setResolvedPayUrl(null);
    }
  }, [paymentUrl, invoice?.paymentToken]);

  useEffect(() => {
    let active = true;
    if (!resolvedPayUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(resolvedPayUrl, {
      width: 196,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error('QR generation failed:', err);
      });

    return () => {
      active = false;
    };
  }, [resolvedPayUrl]);

  if (!invoice) return null;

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

  const accentColor = companyProfile?.accentColor || '#C8102E';
  const shipToName = invoice.shipToName?.trim() || invoice.clientName;
  const shipToAddress = invoice.shipToAddress?.trim() || invoice.clientAddress;
  const referenceVal = invoice.reference?.trim() || invoice.jobId?.trim() || '';

  const hasStructuredBank = Boolean(
    companyProfile?.bankPayeeName ||
      companyProfile?.bankAccountNumber ||
      companyProfile?.bankSortCode ||
      companyProfile?.bankSwiftCode ||
      companyProfile?.bankIban
  );

  const showOnlinePay = Boolean(resolvedPayUrl);

  return (
    <div
      id="invoice-to-print"
      className="invoice-view font-sans text-[12px] leading-[1.45] text-[#111827] bg-white px-10 py-9 w-[210mm] min-h-[297mm] mx-auto flex flex-col justify-between"
    >
      <div>
        {/* TOP ROW: Tax Invoice (Left) + Centered Logo */}
        <div className="grid grid-cols-12 items-start mb-6">
          <div className="col-span-4">
            <h1 className="text-[22px] font-bold tracking-tight text-black leading-none">
              Tax Invoice
            </h1>
          </div>
          <div className="col-span-4 flex justify-center">
            {companyProfile?.logoUrl ? (
              <img
                src={companyProfile.logoUrl}
                alt={companyProfile.name}
                className="max-h-16 max-w-[190px] w-auto h-auto object-contain block"
                style={{
                  maxHeight: '64px',
                  maxWidth: '190px',
                  width: 'auto',
                  height: 'auto',
                  objectFit: 'contain',
                }}
                crossOrigin="anonymous"
              />
            ) : (
              <div className="text-lg font-black tracking-tight text-black uppercase text-center">
                {companyProfile?.name}
              </div>
            )}
          </div>
          <div className="col-span-4" />
        </div>

        {/* SECOND ROW: Bill to | Ship to | Company Details (Right-aligned) */}
        <div className="grid grid-cols-12 gap-4 mb-8">
          {/* Bill To */}
          <div className="col-span-3 text-[11.5px] leading-[1.5]">
            <p className="font-bold text-black mb-1">Bill to</p>
            <p className="font-medium text-black">{invoice.clientName}</p>
            {invoice.companyName && (
              <p className="text-black">{invoice.companyName}</p>
            )}
            <p className="whitespace-pre-wrap text-black/90">{invoice.clientAddress}</p>
            {invoice.clientEmail && (
              <p className="mt-2 text-black/90 break-all">{invoice.clientEmail}</p>
            )}
          </div>

          {/* Ship To */}
          <div className="col-span-4 text-[11.5px] leading-[1.5]">
            <p className="font-bold text-black mb-1">Ship to</p>
            <p className="font-medium text-black">{shipToName}</p>
            {!invoice.shipToName && invoice.companyName && (
              <p className="text-black">{invoice.companyName}</p>
            )}
            <p className="whitespace-pre-wrap text-black/90">{shipToAddress}</p>
          </div>

          {/* Company Information (Right) */}
          <div className="col-span-5 text-right text-[11.5px] leading-[1.5]">
            <p className="font-semibold text-black">{companyProfile?.name}</p>
            {companyProfile?.address && (
              <p className="whitespace-pre-wrap text-black/90">{companyProfile.address}</p>
            )}
            {companyProfile?.vatNumber && (
              <p className="text-black/90">
                VAT Registration No: {companyProfile.vatNumber}
              </p>
            )}
            {companyProfile?.email && (
              <p className="text-black/90">{companyProfile.email}</p>
            )}
            {companyProfile?.phone && (
              <p className="text-black/90">Tel: {companyProfile.phone}</p>
            )}
            {(companyProfile?.crn || companyProfile?.website) && (
              <div className="mt-2.5">
                {companyProfile?.crn && (
                  <p className="text-black/90">CRN: {companyProfile.crn}</p>
                )}
                {companyProfile?.website && (
                  <p className="text-black/90">{companyProfile.website}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 5-COLUMN INVOICE METADATA STRIP */}
        <div className="grid grid-cols-5 gap-3 mb-4">
          <div>
            <p className="text-[11px] text-gray-600 mb-0.5">Amount due</p>
            <p className="text-[17px] font-bold text-black">£{dueAmount.toFixed(2)}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-600 mb-0.5">Due date</p>
            <p className="text-[14px] font-bold text-black">
              {invoice.dueDate ? format(new Date(invoice.dueDate), 'd MMM yyyy') : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-gray-600 mb-0.5">Issue date</p>
            <p className="text-[14px] font-bold text-black">
              {invoice.date ? format(new Date(invoice.date), 'd MMM yyyy') : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-gray-600 mb-0.5">Invoice number</p>
            <p className="text-[14px] font-bold text-black">{invoice.invoiceId}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-600 mb-0.5">Reference</p>
            <p className="text-[14px] font-bold text-black break-words">
              {referenceVal || '—'}
            </p>
          </div>
        </div>

        {/* VIEW AND PAY ONLINE LINK */}
        {showOnlinePay && (
          <div className="mb-3">
            <a
              href={resolvedPayUrl!}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[15px] font-bold text-[#0078C8] hover:underline"
            >
              View and pay online
            </a>
          </div>
        )}

        {/* BRAND ACCENT DIVIDER LINE */}
        <div
          className="w-full mb-3"
          style={{ borderTop: `2.5px solid ${accentColor}` }}
        />

        {/* LINE ITEMS TABLE */}
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-gray-300">
              <th className="text-left font-medium text-[11.5px] text-gray-800 py-2 pr-4 w-[52%]">
                Description
              </th>
              <th className="text-right font-medium text-[11.5px] text-gray-800 py-2 px-2">
                Quantity
              </th>
              <th className="text-right font-medium text-[11.5px] text-gray-800 py-2 px-2">
                Price
              </th>
              <th className="text-right font-medium text-[11.5px] text-gray-800 py-2 px-2">
                Tax
              </th>
              <th className="text-right font-medium text-[11.5px] text-gray-800 py-2 pl-2">
                Amount
              </th>
            </tr>
          </thead>
          <tbody className="border-b border-gray-400">
            {invoice.items.map((item, index) => {
              const qty = Math.max(1, Number(item.quantity) || 1);
              const lineAmount = Number(item.price || 0);
              const unitPrice = lineAmount / qty;
              return (
                <tr key={index} className="align-top border-b border-gray-100 last:border-b-0">
                  <td className="py-3 pr-4 text-[11.5px] text-black whitespace-pre-wrap">
                    {item.description}
                  </td>
                  <td className="text-right py-3 px-2 text-[11.5px] text-black">
                    {qty}
                  </td>
                  <td className="text-right py-3 px-2 text-[11.5px] text-black">
                    {unitPrice.toFixed(2)}
                  </td>
                  <td className="text-right py-3 px-2 text-[11.5px] text-gray-700">
                    {item.vatApplied ? '20% VAT' : 'No VAT'}
                  </td>
                  <td className="text-right py-3 pl-2 text-[11.5px] text-black">
                    {lineAmount.toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* BOTTOM SPLIT: QR + Pay Badges + Bank Transfer (Left) | Totals (Right) */}
        <div className="grid grid-cols-12 gap-6 mt-6 items-start">
          {/* LEFT: QR Scan-to-Pay + Badges + Bank Details */}
          <div className="col-span-7 space-y-4">
            {showOnlinePay && (
              <div className="flex items-center gap-4">
                {qrDataUrl && (
                  <a
                    href={resolvedPayUrl!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block border border-gray-200 p-1 bg-white shrink-0"
                  >
                    <img
                      src={qrDataUrl}
                      alt="Scan to pay QR code"
                      className="w-[88px] h-[88px] block"
                      style={{ width: '88px', height: '88px' }}
                    />
                  </a>
                )}
                <div className="space-y-2">
                  <a
                    href={resolvedPayUrl!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-[14px] font-bold text-[#0078C8] hover:underline"
                  >
                    View and pay online
                  </a>
                  {/* Apple Pay, Google Pay & Card Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded border border-gray-400 bg-white text-[10px] font-bold text-black leading-none h-[20px]">
                       Pay
                    </span>
                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded border border-gray-400 bg-white text-[10px] font-bold text-gray-800 leading-none h-[20px]">
                      G Pay
                    </span>
                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded border border-gray-400 bg-white text-[9.5px] font-semibold text-gray-700 leading-none h-[20px]">
                      Card
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Bank Transfer Details */}
            {(hasStructuredBank || companyProfile?.bankDetails) && (
              <div className="text-[11.5px] leading-[1.55] text-black space-y-0.5 pt-1">
                {hasStructuredBank ? (
                  <>
                    <p>
                      Please make payments to{' '}
                      <span className="font-medium">
                        {companyProfile?.bankPayeeName || companyProfile?.name}.
                      </span>
                    </p>
                    {companyProfile?.bankAccountNumber && (
                      <p>Account Number: {companyProfile.bankAccountNumber}</p>
                    )}
                    {(companyProfile?.bankSortCode || companyProfile?.bankSwiftCode) && (
                      <p>
                        {companyProfile?.bankSortCode
                          ? `Sort Code: ${companyProfile.bankSortCode}`
                          : ''}
                        {companyProfile?.bankSortCode && companyProfile?.bankSwiftCode
                          ? ' '
                          : ''}
                        {companyProfile?.bankSwiftCode
                          ? `SWIFT Code: ${companyProfile.bankSwiftCode}`
                          : ''}
                      </p>
                    )}
                    {companyProfile?.bankIban && (
                      <p>IBAN: {companyProfile.bankIban}</p>
                    )}
                    {companyProfile?.bankDetails && (
                      <p className="whitespace-pre-wrap pt-1 text-gray-700">
                        {companyProfile.bankDetails}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="whitespace-pre-wrap">{companyProfile?.bankDetails}</p>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: Totals Summary */}
          <div className="col-span-5">
            <div className="space-y-1.5 text-[12px]">
              <div className="flex justify-between py-1 border-b border-gray-200">
                <span className="text-gray-800">Subtotal</span>
                <span className="text-black">{Number(invoice.subTotal || 0).toFixed(2)}</span>
              </div>

              {Number(invoice.discountAmount || 0) > 0 && (
                <div className="flex justify-between py-1 border-b border-gray-200">
                  <span className="text-gray-800">Discount</span>
                  <span className="text-black">
                    -{Number(invoice.discountAmount || 0).toFixed(2)}
                  </span>
                </div>
              )}

              {Number(invoice.vatAmount || 0) > 0 && (
                <div className="flex justify-between py-1 border-b border-gray-200">
                  <span className="text-gray-800">Total VAT (20%)</span>
                  <span className="text-black">{Number(invoice.vatAmount || 0).toFixed(2)}</span>
                </div>
              )}

              <div className="flex justify-between py-1.5 border-b border-gray-300 font-medium">
                <span className="text-black">Total</span>
                <span className="text-black">{totalAmount.toFixed(2)}</span>
              </div>

              {paidAmount > 0 && (
                <div className="flex justify-between py-1 border-b border-gray-200 text-emerald-700">
                  <span>Amount paid</span>
                  <span>-{paidAmount.toFixed(2)}</span>
                </div>
              )}

              <div className="flex justify-between items-baseline pt-2">
                <span className="font-semibold text-[12.5px] text-black">Amount due</span>
                <span className="font-extrabold text-[19px] text-black">
                  £{dueAmount.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FOOTER: Notes & Footer Line */}
      <footer className="mt-10 pt-4 border-t border-gray-200 space-y-2">
        {invoice.notes && (
          <div className="text-[11px] text-gray-700 whitespace-pre-wrap">
            <span className="font-semibold text-black">Notes: </span>
            {invoice.notes}
          </div>
        )}
        {companyProfile?.footerText && (
          <div className="text-center text-[10.5px] text-gray-500 pt-1">
            {companyProfile.footerText}
          </div>
        )}
      </footer>
    </div>
  );
}
