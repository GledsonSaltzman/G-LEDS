export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDecimalBR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function parseBRNumber(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return 0;

  // Handle Brazilian format (e.g., 1.250,50 or 25,90) as well as dot decimal (e.g., 25.90)
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (cleaned.includes(',')) {
    const normalized = cleaned.replace(',', '.');
    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function formatDateBR(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  // Handle YYYY-MM-DD directly without timezone shift
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    const [year, month, day] = isoOrDate.split('-');
    return `${day}/${month}/${year}`;
  }
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return isoOrDate;
  return date.toLocaleDateString('pt-BR');
}

export function todayISODate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISODate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateItemTotal(quantity: number, unitPrice: number, discountPercent = 0): number {
  const gross = Math.max(0, quantity) * Math.max(0, unitPrice);
  const discount = Math.min(100, Math.max(0, discountPercent));
  return Math.round(gross * (1 - discount / 100) * 100) / 100;
}

export function calculateQuoteTotals(
  items: { quantity: number; unitPrice: number; discountPercent: number }[],
  globalDiscountPercent: number,
  freightType: 'CIF' | 'FOB',
  freightValue: number
) {
  const itemsSubtotal = items.reduce(
    (sum, item) => sum + calculateItemTotal(item.quantity, item.unitPrice, item.discountPercent),
    0
  );
  const clampedDiscount = Math.min(100, Math.max(0, globalDiscountPercent || 0));
  const discountAmount = Math.round(itemsSubtotal * (clampedDiscount / 100) * 100) / 100;
  const freight = freightType === 'FOB' ? Math.max(0, freightValue || 0) : 0;
  const total = Math.max(0, Math.round((itemsSubtotal - discountAmount + freight) * 100) / 100);
  const totalUnits = items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);

  return {
    itemsSubtotal: Math.round(itemsSubtotal * 100) / 100,
    discountAmount,
    freight,
    total,
    totalUnits,
  };
}

export function addDaysToISODate(baseISODate: string, days: number): string {
  const parts = baseISODate.split('-').map((n) => Number.parseInt(n, 10));
  const date =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysFromToday(isoDate: string): number {
  const today = todayISODate();
  const [ty, tm, td] = today.split('-').map(Number);
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return 0;
  const tMs = Date.UTC(ty, tm - 1, td);
  const dMs = Date.UTC(y, m - 1, d);
  return Math.round((dMs - tMs) / 86_400_000);
}

/**
 * Parses payment installment schedules from free text like "28/42/56 dias", "30, 60, 90",
 * "Boleto 21/35/49", or falls back to sensible defaults based on order value and minimum boleto.
 */
export function parseInstallmentDays(
  text: string,
  totalAmount = 0,
  minBoletoValue = 350
): number[] {
  const normalized = normalizeSearch(text);

  // Explicit slash-separated or comma-separated day schedules like "28/42/56" or "30/60/90"
  const scheduleMatch = text.match(/\b(\d{1,3}(?:\s*[/,+-]\s*\d{1,3})+)\b/);
  if (scheduleMatch) {
    const days = scheduleMatch[1]
      .split(/[/,+-]/)
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 365);
    if (days.length > 0) {
      return days;
    }
  }

  // Single day term like "28 dias", "30 ddl", "15 dias"
  const singleDayMatch = normalized.match(/\b(\d{1,3})\s*(?:dia|dias|ddl|d\b)/);
  if (singleDayMatch) {
    const d = Number.parseInt(singleDayMatch[1], 10);
    if (Number.isFinite(d) && d >= 0 && d <= 365) return [d];
  }

  // "3x" or "4x" multiplier -> 30, 60, 90...
  const timesMatch = normalized.match(/\b(\d{1,2})\s*x\b/);
  if (timesMatch) {
    const count = Math.min(12, Math.max(1, Number.parseInt(timesMatch[1], 10)));
    return Array.from({ length: count }, (_, idx) => (idx + 1) * 30);
  }

  // "à vista" / "pix" / "dinheiro"
  if (
    normalized.includes('a vista') ||
    normalized.includes('avista') ||
    normalized.includes('pix') ||
    normalized.includes('dinheiro')
  ) {
    return [0];
  }

  // Smart commercial default respecting minimum boleto value
  if (totalAmount > 0 && minBoletoValue > 0) {
    if (totalAmount >= minBoletoValue * 3) return [28, 42, 56];
    if (totalAmount >= minBoletoValue * 2) return [28, 42];
  }
  return [28];
}

export function formatInstallmentDaysLabel(days: number[]): string {
  if (days.length === 0) return '28 dias';
  if (days.length === 1 && days[0] === 0) return 'À vista (0 dias)';
  return `${days.join('/')} dias`;
}

