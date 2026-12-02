/**
 * Report export to CSV, Excel (.xlsx) and PDF. Heavy libraries are loaded on
 * demand so they never slow down the dashboard.
 */
export interface ReportColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
}
export interface ReportTable<T = unknown> {
  title: string;
  columns: ReportColumn<T>[];
  rows: T[];
}
export interface ReportDoc {
  title: string;
  subtitle: string;
  summary: { label: string; value: string }[];
  tables: ReportTable<any>[];
  isDemo: boolean;
}

const safeName = (s: string) => s.replace(/[^a-z0-9-_]+/gi, "_").replace(/_+/g, "_");

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** CSV-escape and neutralise spreadsheet formula injection (=, +, -, @) */
function csvCell(v: unknown) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(doc: ReportDoc) {
  const lines: string[] = [csvCell(doc.title), csvCell(doc.subtitle)];
  if (doc.isDemo) lines.push(csvCell("NOTE: contains SAMPLE / DEMO data"));
  lines.push("");
  doc.summary.forEach((s) => lines.push(`${csvCell(s.label)},${csvCell(s.value)}`));
  for (const t of doc.tables) {
    lines.push("", csvCell(t.title), t.columns.map((c) => csvCell(c.header)).join(","));
    t.rows.forEach((r) => lines.push(t.columns.map((c) => csvCell(c.value(r))).join(",")));
  }
  return lines.join("\n");
}

export function exportCsv(doc: ReportDoc) {
  download(new Blob(["﻿" + toCsv(doc)], { type: "text/csv;charset=utf-8" }), `${safeName(doc.title)}.csv`);
}

export async function exportExcel(doc: ReportDoc) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const summary = [[doc.title], [doc.subtitle], ...(doc.isDemo ? [["NOTE: contains SAMPLE / DEMO data"]] : []), [],
    ...doc.summary.map((s) => [s.label, s.value])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "Summary");
  doc.tables.forEach((t, i) => {
    const aoa = [t.columns.map((c) => c.header), ...t.rows.map((r) => t.columns.map((c) => c.value(r) ?? ""))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = t.columns.map((c) => ({ wch: Math.max(10, c.header.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, safeName(t.title).slice(0, 28) || `Sheet${i + 1}`);
  });
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  download(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${safeName(doc.title)}.xlsx`);
}

export async function exportPdf(doc: ReportDoc) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth();

  pdf.setFillColor(27, 31, 42);
  pdf.rect(0, 0, W, 64, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(16);
  pdf.text(doc.title, 32, 30);
  pdf.setFontSize(9);
  pdf.setTextColor(180, 188, 205);
  pdf.text(`${doc.subtitle}  ·  Generated ${new Date().toLocaleString()}`, 32, 48);
  if (doc.isDemo) {
    pdf.setTextColor(245, 158, 11);
    pdf.text("SAMPLE / DEMO DATA", W - 32, 30, { align: "right" });
  }

  pdf.setTextColor(30, 30, 30);
  autoTable(pdf, {
    startY: 80,
    head: [["Metric", "Value"]],
    body: doc.summary.map((s) => [s.label, s.value]),
    theme: "grid",
    headStyles: { fillColor: [6, 182, 212] },
    styles: { fontSize: 9 },
    tableWidth: 360,
  });

  for (const t of doc.tables) {
    const y = ((pdf as any).lastAutoTable?.finalY ?? 80) + 26;
    pdf.setFontSize(11);
    pdf.text(t.title, 40, y);
    autoTable(pdf, {
      startY: y + 8,
      head: [t.columns.map((c) => c.header)],
      body: t.rows.map((r) => t.columns.map((c) => String(c.value(r) ?? ""))),
      theme: "striped",
      headStyles: { fillColor: [43, 48, 64] },
      styles: { fontSize: 8, cellPadding: 4 },
    });
  }

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(8);
    pdf.setTextColor(140);
    pdf.text(`GlassFlow Factory ERP  ·  Page ${i} of ${pages}`, W / 2, pdf.internal.pageSize.getHeight() - 16, { align: "center" });
  }
  pdf.save(`${safeName(doc.title)}.pdf`);
}
