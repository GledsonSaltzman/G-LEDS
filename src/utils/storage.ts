import defaultCatalogRaw from '../data/paliferCatalog.json';
import { BoletoEntry, CompanySettings, Customer, Product, Quote } from '../types';
import {
  addDaysISODate,
  addDaysToISODate,
  calculateQuoteTotals,
  parseInstallmentDays,
  todayISODate,
} from './format';

const STORAGE_KEYS = {
  PRODUCTS: 'palifer_orcamentos_products_v1',
  QUOTES: 'palifer_orcamentos_quotes_v1',
  CUSTOMERS: 'gleds_orcamentos_customers_v1',
  BOLETOS: 'gleds_orcamentos_boletos_v1',
  DRAFT: 'palifer_orcamentos_draft_v1',
  SETTINGS: 'palifer_orcamentos_settings_v1',
  SEQUENCE: 'palifer_orcamentos_seq_v1',
};

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: 'G-leds',
  subtitle: 'Iluminação LED e Materiais Elétricos',
  campaignLabel: 'ORÇAMENTO COMERCIAL · 2026',
  whatsapp: '(16) 99394-9847',
  email: '',
  minOrderValue: 1500,
  minBoletoValue: 350,
  defaultFreight: 'CIF',
  defaultPaymentTerms: 'Boleto 28/42/56 dias (parcela mínima R$ 350,00)',
  defaultNotes: 'Preços válidos conforme disponibilidade de estoque. Frete CIF para pedidos a partir de R$ 1.500,00.',
};

export function getDefaultCatalogProducts(): Product[] {
  return (defaultCatalogRaw as Product[]).map((item) => ({
    ...item,
    source: 'catalog' as const,
  }));
}

export function loadProducts(): Product[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    if (!raw) {
      const initial = getDefaultCatalogProducts();
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Product[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const initial = getDefaultCatalogProducts();
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(initial));
      return initial;
    }
    return parsed;
  } catch {
    return getDefaultCatalogProducts();
  }
}

export function saveProducts(products: Product[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadCustomers(): Customer[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Customer[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomers(customers: Customer[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(customers));
  } catch {
    // Ignore
  }
}

export function loadBoletos(): BoletoEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BOLETOS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BoletoEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBoletos(boletos: BoletoEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.BOLETOS, JSON.stringify(boletos));
  } catch {
    // Ignore
  }
}

export function loadQuotes(): Quote[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.QUOTES);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Quote[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQuotes(quotes: Quote[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.QUOTES, JSON.stringify(quotes));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSettings(): CompanySettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return DEFAULT_COMPANY_SETTINGS;
    const saved = JSON.parse(raw) as Partial<CompanySettings>;
    const merged: CompanySettings = { ...DEFAULT_COMPANY_SETTINGS, ...saved };

    // Seamless upgrade from initial defaults to G-leds brand & WhatsApp
    let migrated = false;
    if (merged.companyName === 'PALIFER DISTRIBUIDORA') {
      merged.companyName = DEFAULT_COMPANY_SETTINGS.companyName;
      migrated = true;
    }
    if (merged.subtitle === 'Condições especiais para lojas e revendas') {
      merged.subtitle = DEFAULT_COMPANY_SETTINGS.subtitle;
      migrated = true;
    }
    if (merged.campaignLabel === 'BOOK DE OFERTAS · FECHA ANO 2026') {
      merged.campaignLabel = DEFAULT_COMPANY_SETTINGS.campaignLabel;
      migrated = true;
    }
    if (merged.whatsapp === '(16) 3289-7240') {
      merged.whatsapp = DEFAULT_COMPANY_SETTINGS.whatsapp;
      migrated = true;
    }
    if (migrated) {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(merged));
    }
    return merged;
  } catch {
    return DEFAULT_COMPANY_SETTINGS;
  }
}

export function saveSettings(settings: CompanySettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function getNextQuoteNumber(existingQuotes: Quote[]): string {
  const year = new Date().getFullYear();
  let seq = 1;
  try {
    const savedSeq = Number.parseInt(localStorage.getItem(STORAGE_KEYS.SEQUENCE) || '0', 10);
    if (Number.isFinite(savedSeq) && savedSeq > 0) {
      seq = savedSeq;
    }
  } catch {
    // ignore
  }
  const maxExisting = existingQuotes.reduce((max, q) => {
    const match = q.number.match(/(\d+)$/);
    if (!match) return max;
    const n = Number.parseInt(match[1], 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  const next = Math.max(seq, maxExisting + 1);
  return `ORC-${year}-${String(next).padStart(4, '0')}`;
}

export function bumpQuoteSequence(quoteNumber: string): void {
  const match = quoteNumber.match(/(\d+)$/);
  if (!match) return;
  const n = Number.parseInt(match[1], 10);
  if (!Number.isFinite(n)) return;
  try {
    const current = Number.parseInt(localStorage.getItem(STORAGE_KEYS.SEQUENCE) || '0', 10);
    if (n + 1 > current) {
      localStorage.setItem(STORAGE_KEYS.SEQUENCE, String(n + 1));
    }
  } catch {
    // ignore
  }
}

export function createEmptyQuote(existingQuotes: Quote[], settings: CompanySettings): Quote {
  const now = new Date().toISOString();
  return {
    id: `quote-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    number: getNextQuoteNumber(existingQuotes),
    createdAt: todayISODate(),
    updatedAt: now,
    validUntil: addDaysISODate(7),
    status: 'rascunho',
    customer: {
      name: '',
      document: '',
      phone: '',
      city: '',
    },
    items: [],
    discountPercent: 0,
    freightType: settings.defaultFreight,
    freightValue: 0,
    paymentTerms: settings.defaultPaymentTerms,
    installmentDays: [28, 42, 56],
    notes: settings.defaultNotes,
  };
}

export function loadDraftQuote(): Quote | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DRAFT);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Quote;
    if (!parsed || !parsed.id || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDraftQuote(quote: Quote): void {
  try {
    localStorage.setItem(STORAGE_KEYS.DRAFT, JSON.stringify(quote));
  } catch {
    // ignore
  }
}

export function generateNextCustomCode(products: Product[]): string {
  const customNums = products
    .filter((p) => p.code.startsWith('P-') || /^\d+$/.test(p.code))
    .map((p) => {
      if (p.code.startsWith('P-')) {
        return Number.parseInt(p.code.slice(2), 10) || 0;
      }
      return 0;
    });
  const maxCustom = customNums.length > 0 ? Math.max(...customNums) : 0;
  return `P-${String(maxCustom + 1).padStart(3, '0')}`;
}

/**
 * Generates exact boleto installment entries for an approved/confirmed order.
 * Last installment absorbs any cent rounding so sum(boletos) === order total.
 */
export function buildBoletosForQuote(
  quote: Quote,
  settings: CompanySettings,
  baseDate?: string
): BoletoEntry[] {
  const totals = calculateQuoteTotals(
    quote.items,
    quote.discountPercent,
    quote.freightType,
    quote.freightValue
  );
  if (totals.total <= 0) return [];

  const issueDate = baseDate || quote.orderDate || todayISODate();
  const daysList =
    quote.installmentDays && quote.installmentDays.length > 0
      ? quote.installmentDays
      : parseInstallmentDays(quote.paymentTerms, totals.total, settings.minBoletoValue);

  const count = daysList.length;
  const totalCents = Math.round(totals.total * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainderCents = totalCents - baseCents * count;

  return daysList.map((days, idx) => {
    const cents = idx === count - 1 ? baseCents + remainderCents : baseCents;
    return {
      id: `bol-${quote.id}-${idx + 1}-${Date.now().toString(36)}`,
      quoteId: quote.id,
      quoteNumber: quote.number,
      customerId: quote.customer.customerId,
      customerName: quote.customer.name.trim() || 'Cliente não informado',
      customerDocument: quote.customer.document.trim() || undefined,
      customerPhone: quote.customer.phone.trim() || undefined,
      installmentNumber: idx + 1,
      installmentTotal: count,
      termDays: days,
      issueDate,
      dueDate: addDaysToISODate(issueDate, days),
      amount: cents / 100,
      status: 'em_aberto',
    };
  });
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  products: Product[];
  quotes: Quote[];
  customers?: Customer[];
  boletos?: BoletoEntry[];
  settings: CompanySettings;
}

export function exportBackupJSON(
  products: Product[],
  quotes: Quote[],
  customers: Customer[],
  boletos: BoletoEntry[],
  settings: CompanySettings
): void {
  const payload: BackupPayload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    products,
    quotes,
    customers,
    boletos,
    settings,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gleds_backup_${todayISODate()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
