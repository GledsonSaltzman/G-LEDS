import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CompanySettings, Quote } from '../types';
import {
  calculateItemTotal,
  calculateQuoteTotals,
  formatBRL,
  formatDateBR,
} from './format';
import { GLEDS_LOGO_PATH } from '../components/BrandLogo';

const NAVY: [number, number, number] = [22, 44, 66];
const NAVY_DARK: [number, number, number] = [12, 27, 42];
const AMBER: [number, number, number] = [245, 166, 35];
const SLATE_TEXT: [number, number, number] = [30, 41, 59];
const SLATE_MUTED: [number, number, number] = [100, 116, 139];
const ROW_ALT: [number, number, number] = [243, 246, 248];
const BORDER_LIGHT: [number, number, number] = [218, 226, 234];

function sanitizeFilename(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

let cachedLogoDataUrl: string | null = null;

async function loadLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch(GLEDS_LOGO_PATH);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : null;
        if (result) cachedLogoDataUrl = result;
        resolve(result);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateQuotePDF(quote: Quote, settings: CompanySettings): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const logoDataUrl = await loadLogoDataUrl();

  const totals = calculateQuoteTotals(
    quote.items,
    quote.discountPercent,
    quote.freightType,
    quote.freightValue
  );

  // Header band
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 36, 'F');

  let textStartX = marginX + 4.5;
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'JPEG', marginX, 5.5, 25, 25);
    doc.setDrawColor(245, 166, 35);
    doc.setLineWidth(0.35);
    doc.rect(marginX, 5.5, 25, 25);
    textStartX = marginX + 30;
  } else {
    doc.setFillColor(...AMBER);
    doc.rect(marginX, 8.5, 1.2, 16, 'F');
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(settings.companyName || 'G-leds', textStartX, 15.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(settings.subtitle || 'Iluminação LED e Materiais Elétricos', textStartX, 21.8);

  if (settings.campaignLabel) {
    doc.setTextColor(...AMBER);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(settings.campaignLabel, textStartX, 27.8);
  }

  // Right side of header: Quote number & dates
  doc.setTextColor(...AMBER);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('ORÇAMENTO COMERCIAL', pageWidth - marginX, 11.5, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(quote.number, pageWidth - marginX, 18.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Emissão: ${formatDateBR(quote.createdAt)}   |   Validade: ${formatDateBR(quote.validUntil)}`,
    pageWidth - marginX,
    25.5,
    { align: 'right' }
  );

  // Customer & Commercial Terms panel
  const infoY = 42;
  const infoHeight = 25;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, infoY, contentWidth, infoHeight, 1.5, 1.5, 'FD');

  const colMid = marginX + contentWidth * 0.54;
  doc.line(colMid, infoY + 3, colMid, infoY + infoHeight - 3);

  // Left column: Customer
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_MUTED);
  doc.text('DADOS DO CLIENTE', marginX + 4, infoY + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY_DARK);
  const customerName = quote.customer.name.trim() || 'Cliente não informado';
  doc.text(doc.splitTextToSize(customerName, contentWidth * 0.5 - 8)[0], marginX + 4, infoY + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_TEXT);
  const docParts: string[] = [];
  if (quote.customer.document.trim()) docParts.push(`CNPJ/CPF: ${quote.customer.document.trim()}`);
  if (quote.customer.phone.trim()) docParts.push(`Tel/WhatsApp: ${quote.customer.phone.trim()}`);
  doc.text(docParts.join('   •   ') || 'Documento / telefone não informados', marginX + 4, infoY + 17);

  if (quote.customer.city.trim()) {
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`Cidade/UF: ${quote.customer.city.trim()}`, marginX + 4, infoY + 22);
  }

  // Right column: Commercial terms
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_MUTED);
  doc.text('CONDIÇÕES COMERCIAIS', colMid + 4, infoY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_TEXT);
  const payText = doc.splitTextToSize(
    `Pagamento: ${quote.paymentTerms.trim() || 'A combinar'}`,
    contentWidth * 0.46 - 8
  );
  doc.text(payText[0], colMid + 4, infoY + 11.5);

  const freightLabel =
    quote.freightType === 'CIF'
      ? 'Frete: CIF (por conta da distribuidora)'
      : `Frete: FOB${totals.freight > 0 ? ` (${formatBRL(totals.freight)})` : ''}`;
  doc.text(freightLabel, colMid + 4, infoY + 17);

  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    `Itens: ${quote.items.length}   •   Unidades: ${totals.totalUnits}`,
    colMid + 4,
    infoY + 22
  );

  // Items Table
  const hasAnyItemDiscount = quote.items.some((it) => it.discountPercent > 0);
  const tableHead = hasAnyItemDiscount
    ? [['CÓD.', 'PRODUTO', 'FABRICANTE', 'QTD', 'UNITÁRIO', 'DESC.', 'TOTAL']]
    : [['CÓD.', 'PRODUTO', 'FABRICANTE', 'QTD', 'UNITÁRIO', 'TOTAL']];

  const tableBody = quote.items.map((item) => {
    const lineTotal = calculateItemTotal(item.quantity, item.unitPrice, item.discountPercent);
    if (hasAnyItemDiscount) {
      return [
        item.code || '—',
        item.name,
        item.brand || '—',
        String(item.quantity),
        formatBRL(item.unitPrice),
        item.discountPercent > 0 ? `${item.discountPercent.toFixed(1).replace('.', ',')}%` : '—',
        formatBRL(lineTotal),
      ];
    }
    return [
      item.code || '—',
      item.name,
      item.brand || '—',
      String(item.quantity),
      formatBRL(item.unitPrice),
      formatBRL(lineTotal),
    ];
  });

  autoTable(doc, {
    startY: infoY + infoHeight + 6,
    margin: { left: marginX, right: marginX, bottom: 22 },
    head: tableHead,
    body: tableBody,
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: { top: 2.6, right: 2.5, bottom: 2.6, left: 2.5 },
      textColor: SLATE_TEXT,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.1,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: AMBER,
      textColor: NAVY_DARK,
      fontStyle: 'bold',
      fontSize: 7.8,
      cellPadding: { top: 3, right: 2.5, bottom: 3, left: 2.5 },
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: hasAnyItemDiscount
      ? {
          0: { cellWidth: 16, fontStyle: 'bold', textColor: NAVY },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 23, textColor: SLATE_MUTED },
          3: { cellWidth: 13, halign: 'right', fontStyle: 'bold' },
          4: { cellWidth: 23, halign: 'right' },
          5: { cellWidth: 14, halign: 'right', textColor: SLATE_MUTED },
          6: { cellWidth: 25, halign: 'right', fontStyle: 'bold', textColor: NAVY_DARK },
        }
      : {
          0: { cellWidth: 17, fontStyle: 'bold', textColor: NAVY },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 25, textColor: SLATE_MUTED },
          3: { cellWidth: 14, halign: 'right', fontStyle: 'bold' },
          4: { cellWidth: 25, halign: 'right' },
          5: { cellWidth: 27, halign: 'right', fontStyle: 'bold', textColor: NAVY_DARK },
        },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? infoY + 45;

  // Check if we need a new page for Totals + Notes
  let summaryY = finalY + 6;
  if (summaryY + 46 > pageHeight - 18) {
    doc.addPage();
    summaryY = 20;
  }

  // Left: Notes
  const leftBoxWidth = contentWidth * 0.56;
  const rightBoxX = marginX + leftBoxWidth + 6;
  const rightBoxWidth = contentWidth - leftBoxWidth - 6;

  if (quote.notes.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text('OBSERVAÇÕES', marginX, summaryY + 4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...SLATE_TEXT);
    const wrappedNotes = doc.splitTextToSize(quote.notes.trim(), leftBoxWidth - 2);
    doc.text(wrappedNotes.slice(0, 6), marginX, summaryY + 9.5);
  }

  // Right: Totals Summary Card
  let rowY = summaryY;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.3);

  const summaryRows: Array<{ label: string; value: string; muted?: boolean }> = [
    { label: 'Subtotal dos itens', value: formatBRL(totals.itemsSubtotal) },
  ];
  if (totals.discountAmount > 0) {
    summaryRows.push({
      label: `Desconto geral (${quote.discountPercent.toFixed(1).replace('.', ',')}%)`,
      value: `- ${formatBRL(totals.discountAmount)}`,
      muted: true,
    });
  }
  summaryRows.push({
    label: `Frete (${quote.freightType})`,
    value: totals.freight > 0 ? formatBRL(totals.freight) : 'Incluso (CIF)',
    muted: totals.freight === 0,
  });

  const rowsHeight = summaryRows.length * 6.5 + 4;
  doc.roundedRect(rightBoxX, rowY, rightBoxWidth, rowsHeight + 11.5, 1.5, 1.5, 'FD');

  rowY += 5.5;
  summaryRows.forEach((row) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(...(row.muted ? SLATE_MUTED : SLATE_TEXT));
    doc.text(row.label, rightBoxX + 4, rowY);
    doc.setFont('helvetica', 'bold');
    doc.text(row.value, rightBoxX + rightBoxWidth - 4, rowY, { align: 'right' });
    rowY += 6.5;
  });

  // Grand total strip
  const totalStripY = summaryY + rowsHeight;
  doc.setFillColor(...NAVY);
  doc.roundedRect(rightBoxX, totalStripY, rightBoxWidth, 11.5, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...AMBER);
  doc.text('TOTAL GERAL', rightBoxX + 4, totalStripY + 7.2);
  doc.setFontSize(11.5);
  doc.setTextColor(255, 255, 255);
  doc.text(formatBRL(totals.total), rightBoxX + rightBoxWidth - 4, totalStripY + 7.4, {
    align: 'right',
  });

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageHeight - 14, pageWidth - marginX, pageHeight - 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...NAVY);
    const contactText = settings.whatsapp
      ? `WHATSAPP ${settings.whatsapp}`
      : settings.companyName;
    doc.text(contactText, marginX, pageHeight - 8.5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `Pedido mínimo ${formatBRL(settings.minOrderValue)}  •  Boleto mínimo ${formatBRL(settings.minBoletoValue)}`,
      pageWidth / 2,
      pageHeight - 8.5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text(
      `${String(p).padStart(2, '0')} / ${String(pageCount).padStart(2, '0')}`,
      pageWidth - marginX,
      pageHeight - 8.5,
      { align: 'right' }
    );
  }

  const clientSlug = quote.customer.name.trim()
    ? `_${sanitizeFilename(quote.customer.name)}`
    : '';
  const filename = `Orcamento_${sanitizeFilename(quote.number)}${clientSlug}.pdf`;
  doc.save(filename);
}

export function formatQuoteWhatsAppText(quote: Quote, settings: CompanySettings): string {
  const totals = calculateQuoteTotals(
    quote.items,
    quote.discountPercent,
    quote.freightType,
    quote.freightValue
  );
  const lines: string[] = [
    `*${settings.companyName}* — Orçamento *${quote.number}*`,
    `Data: ${formatDateBR(quote.createdAt)} | Validade: ${formatDateBR(quote.validUntil)}`,
  ];

  if (quote.customer.name.trim()) {
    lines.push(`Cliente: ${quote.customer.name.trim()}`);
  }
  lines.push('');
  lines.push('*Itens:*');
  quote.items.forEach((item, idx) => {
    const lineTotal = calculateItemTotal(item.quantity, item.unitPrice, item.discountPercent);
    const codePrefix = item.code ? `[${item.code}] ` : '';
    lines.push(
      `${idx + 1}. ${codePrefix}${item.name} — ${item.quantity}x ${formatBRL(item.unitPrice)} = *${formatBRL(lineTotal)}*`
    );
  });

  lines.push('');
  lines.push(`Subtotal: ${formatBRL(totals.itemsSubtotal)}`);
  if (totals.discountAmount > 0) {
    lines.push(`Desconto (${quote.discountPercent}%): -${formatBRL(totals.discountAmount)}`);
  }
  lines.push(
    `Frete: ${quote.freightType}${totals.freight > 0 ? ` (${formatBRL(totals.freight)})` : ''}`
  );
  lines.push(`*TOTAL: ${formatBRL(totals.total)}*`);
  if (quote.paymentTerms.trim()) {
    lines.push(`Pagamento: ${quote.paymentTerms.trim()}`);
  }
  if (settings.whatsapp) {
    lines.push(`Contato: ${settings.whatsapp}`);
  }

  return lines.join('\n');
}
