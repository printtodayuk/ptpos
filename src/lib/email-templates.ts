import { format } from 'date-fns';
import type { CompanyProfile, Invoice } from './types';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
}: {
  invoice: Invoice;
  companyProfile?: CompanyProfile | null;
  customMessage: string;
}): string {
  const companyName = escapeHtml(companyProfile?.name || 'Print Today');
  const invoiceId = escapeHtml(invoice.invoiceId || '');
  const issueDate = invoice.date ? format(new Date(invoice.date), 'dd MMM yyyy') : '-';
  const dueDate = invoice.dueDate ? format(new Date(invoice.dueDate), 'dd MMM yyyy') : '-';
  const totalFormatted = `£${Number(invoice.totalAmount || 0).toFixed(2)}`;
  const statusText = escapeHtml(invoice.status || 'Sent');
  const messageHtml = escapeHtml(customMessage.trim()).replace(/\r?\n/g, '<br />');

  const logoHtml = companyProfile?.logoUrl
    ? `<img src="${escapeHtml(companyProfile.logoUrl)}" alt="${companyName}" style="max-height:48px;max-width:160px;object-fit:contain;display:block;" />`
    : `<div style="font-size:20px;font-weight:800;color:#111827;letter-spacing:-0.02em;">${companyName}</div>`;

  const bankHtml = companyProfile?.bankDetails
    ? `
      <div style="margin-top:20px;padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#475569;margin-bottom:6px;">
          Payment &amp; Bank Details
        </div>
        <div style="font-size:13px;line-height:1.55;color:#0f172a;white-space:pre-wrap;">${escapeHtml(companyProfile.bankDetails)}</div>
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
  <title>Invoice ${invoiceId}</title>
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
                      INVOICE ${invoiceId}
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
                        <td style="font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Amount Due / Total</td>
                        <td align="right" style="font-size:22px;font-weight:800;color:#0f172a;">${totalFormatted}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 20px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;color:#334155;">
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Invoice Number</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${invoiceId}</td>
                      </tr>
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Issue Date</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${issueDate}</td>
                      </tr>
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Due Date</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${dueDate}</td>
                      </tr>
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Status</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#0f172a;">${statusText}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              ${bankHtml}

              <div style="margin-top:20px;padding:12px 14px;background-color:#eef2ff;border-radius:8px;font-size:12px;color:#3730a3;font-weight:600;">
                📎 The PDF invoice is attached to this email (${invoiceId}.pdf).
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
