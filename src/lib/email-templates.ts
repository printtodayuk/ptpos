import { format } from 'date-fns';
import type { CompanyProfile, Invoice, Quotation } from './types';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type SummaryRow = {
  label: string;
  value: string;
};

function buildDocumentEmailHtml({
  documentLabel,
  documentNumber,
  amountLabel,
  totalAmount,
  summaryRows,
  attachmentFilename,
  companyProfile,
  customMessage,
  includeBankDetails,
  paymentUrl,
  showPayButton,
}: {
  documentLabel: string;
  documentNumber: string;
  amountLabel: string;
  totalAmount: number;
  summaryRows: SummaryRow[];
  attachmentFilename: string;
  companyProfile?: CompanyProfile | null;
  customMessage: string;
  includeBankDetails: boolean;
  paymentUrl?: string | null;
  showPayButton?: boolean;
}): string {
  const companyName = escapeHtml(companyProfile?.name || 'Print Today');
  const safeDocNumber = escapeHtml(documentNumber || '');
  const safeDocLabel = escapeHtml(documentLabel);
  const totalFormatted = `£${Number(totalAmount || 0).toFixed(2)}`;
  const messageHtml = escapeHtml(customMessage.trim()).replace(/\r?\n/g, '<br />');

  const logoHtml = companyProfile?.logoUrl
    ? `<img src="${escapeHtml(companyProfile.logoUrl)}" alt="${companyName}" style="max-height:48px;max-width:160px;object-fit:contain;display:block;" />`
    : `<div style="font-size:20px;font-weight:800;color:#111827;letter-spacing:-0.02em;">${companyName}</div>`;

  const rowsHtml = summaryRows
    .map(
      (row) => `
      <tr>
        <td style="padding:4px 0;color:#64748b;">${escapeHtml(row.label)}</td>
        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${escapeHtml(row.value)}</td>
      </tr>`
    )
    .join('');

  const structuredBankLines = [
    companyProfile?.bankPayeeName ? `Please make payments to ${companyProfile.bankPayeeName}.` : '',
    companyProfile?.bankAccountNumber ? `Account Number: ${companyProfile.bankAccountNumber}` : '',
    [
      companyProfile?.bankSortCode ? `Sort Code: ${companyProfile.bankSortCode}` : '',
      companyProfile?.bankSwiftCode ? `SWIFT Code: ${companyProfile.bankSwiftCode}` : '',
    ]
      .filter(Boolean)
      .join('  '),
    companyProfile?.bankIban ? `IBAN: ${companyProfile.bankIban}` : '',
    companyProfile?.bankDetails || '',
  ]
    .filter(Boolean)
    .join('\n');

  const payButtonHtml =
    paymentUrl && showPayButton
      ? `
      <div style="margin-top:22px;text-align:center;">
        <a href="${escapeHtml(paymentUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;border-radius:10px;background-color:#0078C8;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;letter-spacing:0.01em;">
          Pay Now Online (${totalFormatted})
        </a>
        <div style="margin-top:10px;text-align:center;">
          <span style="display:inline-block;margin:2px 3px;padding:4px 9px;border-radius:5px;background-color:#000000;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.01em;">Apple Pay</span>
          <span style="display:inline-block;margin:2px 3px;padding:4px 9px;border-radius:5px;background-color:#ffffff;border:1px solid #cbd5e1;color:#3c4043;font-size:11px;font-weight:700;"><span style="color:#4285F4;">G</span> Pay</span>
          <span style="display:inline-block;margin:2px 3px;padding:4px 9px;border-radius:5px;background-color:#ffffff;border:1px solid #cbd5e1;color:#1A1F71;font-size:11px;font-weight:900;font-style:italic;letter-spacing:0.04em;">VISA</span>
          <span style="display:inline-block;margin:2px 3px;padding:4px 9px;border-radius:5px;background-color:#ffffff;border:1px solid #cbd5e1;color:#0f172a;font-size:11px;font-weight:700;"><span style="color:#EB001B;">&#9679;</span><span style="color:#F79E1B;margin-left:-4px;">&#9679;</span> Mastercard</span>
        </div>
      </div>
    `
      : paymentUrl
      ? `
      <div style="margin-top:18px;text-align:center;">
        <a href="${escapeHtml(paymentUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 22px;border-radius:10px;background-color:#f1f5f9;color:#0078C8;border:1px solid #cbd5e1;font-size:13px;font-weight:700;text-decoration:none;">
          View Invoice Online
        </a>
      </div>
    `
      : '';

  const bankHtml =
    includeBankDetails && structuredBankLines
      ? `
      <div style="margin-top:20px;padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#475569;margin-bottom:6px;">
          Payment &amp; Bank Details
        </div>
        <div style="font-size:13px;line-height:1.55;color:#0f172a;white-space:pre-wrap;">${escapeHtml(structuredBankLines)}</div>
      </div>
    `
      : '';

  const contactFooterParts = [
    companyProfile?.address ? escapeHtml(companyProfile.address).replace(/\r?\n/g, ', ') : '',
    companyProfile?.email ? escapeHtml(companyProfile.email) : '',
    companyProfile?.website ? escapeHtml(companyProfile.website) : '',
  ].filter(Boolean);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeDocLabel} ${safeDocNumber}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 12px rgba(15,23,42,0.06);">
          <tr>
            <td style="padding:24px 28px;border-bottom:1px solid #e2e8f0;background-color:#ffffff;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    ${logoHtml}
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:#eef2ff;color:#4338ca;font-size:12px;font-weight:700;letter-spacing:0.03em;">
                      ${safeDocLabel} ${safeDocNumber}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <div style="font-size:14px;line-height:1.65;color:#334155;">
                ${messageHtml}
              </div>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:24px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
                <tr>
                  <td style="padding:16px 20px;border-bottom:1px solid #e2e8f0;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">${escapeHtml(amountLabel)}</td>
                        <td align="right" style="font-size:22px;font-weight:800;color:#0f172a;">${totalFormatted}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 20px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;color:#334155;">
                      ${rowsHtml}
                    </table>
                  </td>
                </tr>
              </table>

              ${payButtonHtml}

              ${bankHtml}

              <div style="margin-top:20px;padding:12px 14px;background-color:#eef2ff;border-radius:8px;font-size:12px;color:#3730a3;font-weight:600;">
                📎 The PDF copy is attached to this email (${escapeHtml(attachmentFilename)}).
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;">
              <div style="font-size:12px;font-weight:700;color:#334155;">${companyName}</div>
              ${contactFooterParts.length > 0 ? `<div style="font-size:11px;color:#64748b;margin-top:4px;">${contactFooterParts.join(' &bull; ')}</div>` : ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

export function buildDefaultInvoiceMessage(invoice: Invoice, companyProfile?: CompanyProfile | null): string {
  const companyName = companyProfile?.name || 'Print Today';
  const dueStr = invoice.dueDate ? format(new Date(invoice.dueDate), 'dd/MM/yyyy') : '';
  return [
    `Dear ${invoice.clientName},`,
    '',
    `Please find attached invoice ${invoice.invoiceId} for £${Number(invoice.totalAmount || 0).toFixed(2)}${dueStr ? `, due on ${dueStr}` : ''}.`,
    '',
    'If you have any questions regarding this invoice or payment, simply reply to this email.',
    '',
    'Thank you for your business!',
    companyName,
  ].join('\n');
}

export function buildInvoiceEmailHtml({
  invoice,
  companyProfile,
  customMessage,
  paymentUrl,
}: {
  invoice: Invoice;
  companyProfile?: CompanyProfile | null;
  customMessage: string;
  paymentUrl?: string | null;
}): string {
  const total = Number(invoice.totalAmount || 0);
  const paid =
    typeof invoice.paidAmount === 'number'
      ? invoice.paidAmount
      : invoice.status === 'Paid'
      ? total
      : 0;
  const due =
    typeof invoice.dueAmount === 'number'
      ? Math.max(0, invoice.dueAmount)
      : Math.max(0, Number((total - paid).toFixed(2)));

  return buildDocumentEmailHtml({
    documentLabel: 'TAX INVOICE',
    documentNumber: invoice.invoiceId,
    amountLabel: paid > 0 ? 'Amount Due' : 'Amount Due / Total',
    totalAmount: paid > 0 ? due : total,
    summaryRows: [
      { label: 'Invoice Number', value: invoice.invoiceId },
      ...(invoice.reference || invoice.jobId
        ? [{ label: 'Reference', value: String(invoice.reference || invoice.jobId) }]
        : []),
      { label: 'Issue Date', value: invoice.date ? format(new Date(invoice.date), 'dd MMM yyyy') : '-' },
      { label: 'Due Date', value: invoice.dueDate ? format(new Date(invoice.dueDate), 'dd MMM yyyy') : '-' },
      { label: 'Invoice Total', value: `£${total.toFixed(2)}` },
      ...(paid > 0
        ? [
            { label: 'Amount Paid', value: `£${paid.toFixed(2)}` },
            { label: 'Amount Due', value: `£${due.toFixed(2)}` },
          ]
        : []),
      { label: 'Status', value: invoice.status || 'Sent' },
    ],
    attachmentFilename: `Invoice-${invoice.invoiceId}.pdf`,
    companyProfile,
    customMessage,
    includeBankDetails: true,
    paymentUrl,
    showPayButton: due > 0 && invoice.status !== 'Paid',
  });
}

export function buildDefaultQuotationMessage(quotation: Quotation, companyProfile?: CompanyProfile | null): string {
  const companyName = companyProfile?.name || 'Print Today';
  return [
    `Dear ${quotation.clientName},`,
    '',
    `Please find attached quotation ${quotation.quotationId || ''} for £${Number(quotation.totalAmount || 0).toFixed(2)}.`,
    '',
    'This quotation is valid for 14 days. Please let us know if you would like to proceed or need any adjustments.',
    '',
    'Thank you for your business!',
    companyName,
  ].join('\n');
}

export function buildQuotationEmailHtml({
  quotation,
  companyProfile,
  customMessage,
}: {
  quotation: Quotation;
  companyProfile?: CompanyProfile | null;
  customMessage: string;
}): string {
  const qId = quotation.quotationId || 'Quotation';
  const rows: SummaryRow[] = [
    { label: 'Quotation Number', value: qId },
    { label: 'Date', value: quotation.date ? format(new Date(quotation.date), 'dd MMM yyyy') : '-' },
  ];
  if (quotation.deliveryBy) {
    rows.push({ label: 'Delivery By', value: format(new Date(quotation.deliveryBy), 'dd MMM yyyy') });
  }
  rows.push({ label: 'Status', value: quotation.status || 'Sent' });

  return buildDocumentEmailHtml({
    documentLabel: 'QUOTATION',
    documentNumber: qId,
    amountLabel: 'Quoted Total',
    totalAmount: quotation.totalAmount,
    summaryRows: rows,
    attachmentFilename: `Quotation-${qId}.pdf`,
    companyProfile,
    customMessage,
    includeBankDetails: false,
  });
}

export function buildDefaultDeliveryMessage({
  invoice,
  companyProfile,
  deliveryType,
  trackingNote,
}: {
  invoice: Invoice;
  companyProfile?: CompanyProfile | null;
  deliveryType: 'Delivered' | 'Dispatched';
  trackingNote?: string;
}): string {
  const companyName = companyProfile?.name || 'Print Today';
  const refLine = invoice.jobId
    ? `for Invoice ${invoice.invoiceId} (Job Ref: ${invoice.jobId})`
    : `for Invoice ${invoice.invoiceId}`;
  const actionLine =
    deliveryType === 'Delivered'
      ? `We are pleased to confirm that your order ${refLine} has been marked as Delivered.`
      : `We are pleased to confirm that your order ${refLine} has been Dispatched and is on its way to you.`;

  const lines = [
    `Dear ${invoice.clientName},`,
    '',
    actionLine,
  ];

  if (trackingNote && trackingNote.trim()) {
    lines.push('', `Delivery / Tracking Details: ${trackingNote.trim()}`);
  }

  lines.push(
    '',
    'If you have any questions or feedback, please reply directly to this email.',
    '',
    'Thank you for your business!',
    companyName
  );

  return lines.join('\n');
}

export function buildDeliveryEmailHtml({
  invoice,
  companyProfile,
  deliveryType,
  customMessage,
  trackingNote,
}: {
  invoice: Invoice;
  companyProfile?: CompanyProfile | null;
  deliveryType: 'Delivered' | 'Dispatched';
  customMessage: string;
  trackingNote?: string;
}): string {
  const companyName = escapeHtml(companyProfile?.name || 'Print Today');
  const invoiceId = escapeHtml(invoice.invoiceId || '');
  const statusLabel = deliveryType === 'Delivered' ? 'ORDER DELIVERED' : 'ORDER DISPATCHED';
  const badgeBg = deliveryType === 'Delivered' ? '#dcfce7' : '#dbeafe';
  const badgeColor = deliveryType === 'Delivered' ? '#166534' : '#1e40af';
  const messageHtml = escapeHtml(customMessage.trim()).replace(/\r?\n/g, '<br />');

  const logoHtml = companyProfile?.logoUrl
    ? `<img src="${escapeHtml(companyProfile.logoUrl)}" alt="${companyName}" style="max-height:48px;max-width:160px;object-fit:contain;display:block;" />`
    : `<div style="font-size:20px;font-weight:800;color:#111827;letter-spacing:-0.02em;">${companyName}</div>`;

  const contactFooterParts = [
    companyProfile?.address ? escapeHtml(companyProfile.address).replace(/\r?\n/g, ', ') : '',
    companyProfile?.email ? escapeHtml(companyProfile.email) : '',
    companyProfile?.website ? escapeHtml(companyProfile.website) : '',
  ].filter(Boolean);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(statusLabel)} - ${invoiceId}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 12px rgba(15,23,42,0.06);">
          <tr>
            <td style="padding:24px 28px;border-bottom:1px solid #e2e8f0;background-color:#ffffff;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    ${logoHtml}
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:${badgeBg};color:${badgeColor};font-size:12px;font-weight:700;letter-spacing:0.03em;">
                      ${escapeHtml(statusLabel)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <div style="font-size:14px;line-height:1.65;color:#334155;">
                ${messageHtml}
              </div>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:24px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
                <tr>
                  <td style="padding:14px 20px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;color:#334155;">
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Invoice Reference</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${invoiceId}</td>
                      </tr>
                      ${invoice.jobId ? `
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Job Reference</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${escapeHtml(invoice.jobId)}</td>
                      </tr>` : ''}
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Delivery Status</td>
                        <td align="right" style="padding:4px 0;font-weight:700;color:${badgeColor};">${escapeHtml(deliveryType)}</td>
                      </tr>
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Update Date</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${format(new Date(), 'dd MMM yyyy, HH:mm')}</td>
                      </tr>
                      ${trackingNote && trackingNote.trim() ? `
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Tracking / Details</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${escapeHtml(trackingNote.trim())}</td>
                      </tr>` : ''}
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;">
              <div style="font-size:12px;font-weight:700;color:#334155;">${companyName}</div>
              ${contactFooterParts.length > 0 ? `<div style="font-size:11px;color:#64748b;margin-top:4px;">${contactFooterParts.join(' &bull; ')}</div>` : ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}
