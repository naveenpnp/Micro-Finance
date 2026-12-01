import { jsPDF } from 'jspdf';
import type { ComputedLoanSummary, Customer, LedgerDatabaseState, RouteArea } from '../types/ledger';
import {
  buildNotebookLedgerRows,
  formatDisplayDate,
  formatLongDate,
  WEEKDAY_LABELS,
} from '../engine/calculations';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCSV(val: string | number | undefined | null): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Exports rows to Excel-compatible UTF-8 BOM CSV so Tamil headers & rupee values open cleanly.
 */
export function exportToCSV(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const bom = '\uFEFF';
  const lines = [
    headers.map(escapeCSV).join(','),
    ...rows.map((r) => r.map(escapeCSV).join(',')),
  ];
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

/**
 * Exports a clean printable PDF report using jsPDF.
 */
export function exportTableToPDF(params: {
  filename: string;
  title: string;
  subtitle: string;
  summaryPairs: Array<{ label: string; value: string }>;
  columns: Array<{ header: string; width: number; align?: 'left' | 'right' }>;
  rows: Array<Array<string>>;
}): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  // Header band
  doc.setFillColor(18, 18, 22);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setTextColor(212, 168, 58);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('MICRO FINANCE — COLLECTION LEDGER', margin, 12);

  doc.setTextColor(243, 232, 208);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${params.title}  |  ${params.subtitle}`, margin, 20);

  let y = 36;

  // Summary row
  if (params.summaryPairs.length > 0) {
    doc.setFillColor(246, 244, 238);
    doc.rect(margin, y - 4, pageWidth - margin * 2, 14, 'F');
    const colW = (pageWidth - margin * 2) / params.summaryPairs.length;
    params.summaryPairs.forEach((pair, idx) => {
      const x = margin + idx * colW + 3;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 100, 105);
      doc.text(pair.label, x, y + 1);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(20, 20, 24);
      doc.text(pair.value, x, y + 7);
    });
    y += 18;
  }

  const drawTableHeader = (currY: number) => {
    doc.setFillColor(30, 30, 36);
    doc.rect(margin, currY - 5, pageWidth - margin * 2, 8, 'F');
    doc.setTextColor(212, 168, 58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    let x = margin + 2;
    for (const col of params.columns) {
      const textX = col.align === 'right' ? x + col.width - 3 : x;
      doc.text(col.header, textX, currY, { align: col.align === 'right' ? 'right' : 'left' });
      x += col.width;
    }
    return currY + 7;
  };

  y = drawTableHeader(y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);

  params.rows.forEach((row, rowIdx) => {
    if (y > pageHeight - 16) {
      doc.addPage();
      y = 20;
      y = drawTableHeader(y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
    }

    if (rowIdx % 2 === 1) {
      doc.setFillColor(249, 248, 244);
      doc.rect(margin, y - 4.5, pageWidth - margin * 2, 6.5, 'F');
    }

    doc.setTextColor(25, 25, 30);
    let x = margin + 2;
    params.columns.forEach((col, cIdx) => {
      const text = (row[cIdx] ?? '').slice(0, 34);
      const textX = col.align === 'right' ? x + col.width - 3 : x;
      doc.text(text, textX, y, { align: col.align === 'right' ? 'right' : 'left' });
      x += col.width;
    });

    y += 6.5;
  });

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

/**
 * Exports an individual customer's notebook-style ledger to PDF.
 */
export function exportCustomerLedgerPDF(
  customer: Customer,
  summary: ComputedLoanSummary,
  route?: RouteArea
): void {
  const { rows } = buildNotebookLedgerRows(summary);
  const nonEmptyRows = rows.filter((r) => r.installmentId !== undefined);

  const routeSuffix =
    summary.loan.collectionType === 'WEEKLY' && summary.loan.weekday
      ? ` (${WEEKDAY_LABELS[summary.loan.weekday].short}${route ? ` · ${route.name}` : ''})`
      : '';

  exportTableToPDF({
    filename: `ledger-${customer.customerNo}-${customer.name.replace(/\s+/g, '_')}.pdf`,
    title: `Account #${customer.customerNo} — ${customer.name}`,
    subtitle: `${summary.loan.collectionType}${routeSuffix} | ${customer.mobile} | ${customer.place}`,
    summaryPairs: [
      { label: 'Repayment Amount', value: `Rs. ${summary.loan.repaymentAmount.toLocaleString('en-IN')}` },
      { label: 'Upfront Deduction', value: `Rs. ${summary.loan.upfrontDeduction.toLocaleString('en-IN')}` },
      { label: 'Total Collected', value: `Rs. ${summary.totalCollected.toLocaleString('en-IN')}` },
      { label: 'C/O Balance', value: `Rs. ${summary.outstandingBalance.toLocaleString('en-IN')}` },
    ],
    columns: [
      { header: 'Day #', width: 16 },
      { header: 'Date', width: 28 },
      { header: 'Expected (Rs)', width: 32, align: 'right' },
      { header: 'Received (Rs)', width: 34, align: 'right' },
      { header: 'Balance (Rs)', width: 34, align: 'right' },
      { header: 'Status', width: 36, align: 'right' },
    ],
    rows: nonEmptyRows.map((r) => [
      String(r.serialNo),
      r.dueDate ? formatDisplayDate(r.dueDate) : '-',
      r.expectedAmount !== undefined ? r.expectedAmount.toLocaleString('en-IN') : '-',
      r.received > 0 ? r.received.toLocaleString('en-IN') : '-',
      r.runningBalance !== null ? r.runningBalance.toLocaleString('en-IN') : '-',
      r.status,
    ]),
  });
}

export function exportCustomerLedgerCSV(customer: Customer, summary: ComputedLoanSummary): void {
  const { rows } = buildNotebookLedgerRows(summary);
  const activeRows = rows.filter((r) => r.installmentId !== undefined);
  exportToCSV(
    `ledger-${customer.customerNo}-${customer.name.replace(/\s+/g, '_')}.csv`,
    ['நாள் (Serial)', 'தேதி (Date)', 'Expected (₹)', 'வரவு (Received ₹)', 'பாக்கி (Balance ₹)', 'Status'],
    [
      ...activeRows.map((r) => [
        r.serialNo,
        r.dueDate ? formatLongDate(r.dueDate) : '',
        r.expectedAmount ?? 0,
        r.received,
        r.runningBalance ?? '',
        r.status,
      ]),
      ['TOTAL', '', summary.loan.repaymentAmount, summary.totalCollected, '', ''],
      ['C/O', '', '', '', summary.outstandingBalance, summary.status],
    ]
  );
}

export function exportLocalJsonBackup(state: LedgerDatabaseState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, `micro-finance-local-backup-${new Date().toISOString().slice(0, 10)}.json`);
}
