import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  FilePlus2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  CompanySettings,
  Customer,
  Product,
  Quote,
  QuoteCustomer,
  QuoteItem,
  QuoteStatus,
} from '../types';
import {
  addDaysToISODate,
  calculateItemTotal,
  calculateQuoteTotals,
  formatBRL,
  formatDateBR,
  formatDecimalBR,
  normalizeSearch,
  parseBRNumber,
  parseInstallmentDays,
  todayISODate,
} from '../utils/format';

interface QuoteBuilderProps {
  quote: Quote;
  products: Product[];
  customers: Customer[];
  settings: CompanySettings;
  isSavedInHistory: boolean;
  quoteBoletosCount: number;
  onChangeQuote: (updater: (prev: Quote) => Quote) => void;
  onSaveQuote: () => void;
  onConfirmOrder: (quoteToConfirm?: Quote, regenerate?: boolean) => void;
  onNewQuote: () => void;
  onGeneratePDF: () => void;
  onCopyWhatsApp: () => void;
  onAutoSaveCustomer: (
    customerData: QuoteCustomer,
    options?: { silent?: boolean }
  ) => Customer | null;
  onAutoSaveProduct: (payload: {
    existingProductId?: string;
    code: string;
    name: string;
    brand: string;
    price: number;
    multiple: string;
  }) => Product;
  onOpenNewProductModal: () => void;
  onOpenFinanceTab: () => void;
}

const INSTALLMENT_PRESETS: Array<{ label: string; days: number[]; termsText: string }> = [
  { label: 'À vista', days: [0], termsText: 'À vista / PIX' },
  { label: '28d', days: [28], termsText: 'Boleto 28 dias' },
  { label: '28/42d', days: [28, 42], termsText: 'Boleto 28/42 dias' },
  { label: '28/42/56d', days: [28, 42, 56], termsText: 'Boleto 28/42/56 dias' },
  { label: '30/60/90d', days: [30, 60, 90], termsText: 'Boleto 30/60/90 dias' },
];

export function QuoteBuilder({
  quote,
  products,
  customers,
  settings,
  isSavedInHistory,
  quoteBoletosCount,
  onChangeQuote,
  onSaveQuote,
  onConfirmOrder,
  onNewQuote,
  onGeneratePDF,
  onCopyWhatsApp,
  onAutoSaveCustomer,
  onAutoSaveProduct,
  onOpenNewProductModal,
  onOpenFinanceTab,
}: QuoteBuilderProps) {
  // Quick-entry product state
  const [query, setQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [entryCode, setEntryCode] = useState('');
  const [entryBrand, setEntryBrand] = useState('');
  const [entryPriceText, setEntryPriceText] = useState('');
  const [entryQtyText, setEntryQtyText] = useState('1');
  const [autoSaveToCatalog, setAutoSaveToCatalog] = useState(true);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [entryError, setEntryError] = useState('');

  // Customer combobox dropdown state
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const customerComboboxRef = useRef<HTMLDivElement>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const comboboxRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
      if (
        customerComboboxRef.current &&
        !customerComboboxRef.current.contains(event.target as Node)
      ) {
        setCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Matching customers for autocomplete
  const customerSuggestions = useMemo(() => {
    const norm = normalizeSearch(quote.customer.name);
    if (!norm) return customers.slice(0, 8);
    return customers
      .filter((c) => {
        const hay = normalizeSearch(`${c.name} ${c.document} ${c.city} ${c.phone}`);
        return hay.includes(norm);
      })
      .slice(0, 8);
  }, [customers, quote.customer.name]);

  const matchedCustomer = useMemo(() => {
    if (quote.customer.customerId) {
      const byId = customers.find((c) => c.id === quote.customer.customerId);
      if (byId) return byId;
    }
    const norm = normalizeSearch(quote.customer.name);
    if (!norm) return null;
    return customers.find((c) => normalizeSearch(c.name) === norm) || null;
  }, [customers, quote.customer.customerId, quote.customer.name]);

  const handleSelectCustomer = (c: Customer) => {
    setCustomerDropdownOpen(false);
    const parsedDays = c.defaultPaymentTerms
      ? parseInstallmentDays(c.defaultPaymentTerms)
      : quote.installmentDays;
    onChangeQuote((prev) => ({
      ...prev,
      customer: {
        customerId: c.id,
        name: c.name,
        document: c.document,
        phone: c.phone,
        city: c.city,
      },
      paymentTerms: c.defaultPaymentTerms || prev.paymentTerms,
      installmentDays: parsedDays,
      updatedAt: new Date().toISOString(),
    }));
  };

  // Automatically register or sync customer as soon as the user finishes typing customer fields
  const commitCustomerAutoRegister = () => {
    const trimmed = quote.customer.name.trim();
    if (trimmed.length < 2) return;
    const saved = onAutoSaveCustomer(quote.customer);
    if (saved && quote.customer.customerId !== saved.id) {
      onChangeQuote((prev) => ({
        ...prev,
        customer: { ...prev.customer, customerId: saved.id },
      }));
    }
  };

  // Multi-token normalized search across 781+ products
  const suggestions = useMemo(() => {
    const norm = normalizeSearch(query);
    if (!norm) {
      return products.slice(0, 10);
    }
    const tokens = norm.split(/\s+/).filter(Boolean);
    const scored: Array<{ product: Product; score: number }> = [];

    for (const p of products) {
      const codeNorm = normalizeSearch(p.code);
      const nameNorm = normalizeSearch(p.name);
      const brandNorm = normalizeSearch(p.brand);
      const combined = `${codeNorm} ${nameNorm} ${brandNorm}`;

      if (!tokens.every((t) => combined.includes(t))) continue;

      let score = 0;
      if (codeNorm === norm) score += 100;
      else if (codeNorm.startsWith(norm)) score += 60;
      if (nameNorm === norm) score += 90;
      else if (nameNorm.startsWith(norm)) score += 45;
      if (p.source === 'custom') score += 5;

      scored.push({ product: p, score });
    }

    scored.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name));
    return scored.slice(0, 14).map((s) => s.product);
  }, [products, query]);

  const exactCatalogMatch = useMemo(() => {
    if (selectedProduct) return selectedProduct;
    const norm = normalizeSearch(query);
    if (!norm) return null;
    return (
      products.find(
        (p) => normalizeSearch(p.name) === norm || normalizeSearch(p.code) === norm
      ) || null
    );
  }, [products, query, selectedProduct]);

  const isBrandNewTypedProduct = query.trim().length >= 2 && !exactCatalogMatch;
  const typedPrice = parseBRNumber(entryPriceText);
  const priceChangedFromCatalog =
    exactCatalogMatch !== null &&
    typedPrice > 0 &&
    Math.abs(typedPrice - exactCatalogMatch.price) >= 0.01;

  const totals = useMemo(
    () =>
      calculateQuoteTotals(
        quote.items,
        quote.discountPercent,
        quote.freightType,
        quote.freightValue
      ),
    [quote.items, quote.discountPercent, quote.freightType, quote.freightValue]
  );

  // Active boleto installment days & preview schedule
  const activeInstallmentDays = useMemo(() => {
    if (quote.installmentDays && quote.installmentDays.length > 0) {
      return quote.installmentDays;
    }
    return parseInstallmentDays(quote.paymentTerms, totals.total, settings.minBoletoValue);
  }, [quote.installmentDays, quote.paymentTerms, totals.total, settings.minBoletoValue]);

  const boletoPreview = useMemo(() => {
    const baseDate = quote.orderDate || todayISODate();
    const count = activeInstallmentDays.length;
    if (count === 0) return [];
    const totalCents = Math.round(totals.total * 100);
    const baseCents = Math.floor(totalCents / count);
    const remainderCents = totalCents - baseCents * count;
    return activeInstallmentDays.map((days, idx) => ({
      parcel: `${idx + 1}/${count}`,
      days,
      dueDate: addDaysToISODate(baseDate, days),
      amount: (idx === count - 1 ? baseCents + remainderCents : baseCents) / 100,
    }));
  }, [activeInstallmentDays, quote.orderDate, totals.total]);

  const minBoletoWarning =
    totals.total > 0 &&
    settings.minBoletoValue > 0 &&
    boletoPreview.length > 1 &&
    boletoPreview.some((b) => b.amount < settings.minBoletoValue);

  const minOrderMissing = Math.max(0, settings.minOrderValue - totals.total);
  const minOrderProgress =
    settings.minOrderValue > 0
      ? Math.min(100, Math.round((totals.total / settings.minOrderValue) * 100))
      : 100;

  const selectSuggestion = (product: Product) => {
    setSelectedProduct(product);
    setQuery(product.name);
    setEntryCode(product.code);
    setEntryBrand(product.brand);
    setEntryPriceText(formatDecimalBR(product.price));
    const parsedMult = Number.parseInt(product.multiple, 10);
    setEntryQtyText(Number.isFinite(parsedMult) && parsedMult > 0 ? String(parsedMult) : '1');
    setDropdownOpen(false);
    setEntryError('');
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 10);
  };

  const handleQueryChange = (val: string) => {
    setQuery(val);
    setEntryError('');
    setDropdownOpen(true);
    setHighlightIndex(0);
    if (selectedProduct && normalizeSearch(val) !== normalizeSearch(selectedProduct.name)) {
      setSelectedProduct(null);
      setEntryCode('');
      setEntryBrand('');
    }
  };

  const handleAddEntry = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedName = query.trim();
    if (!trimmedName) {
      setEntryError('Digite o nome ou código de um produto.');
      searchInputRef.current?.focus();
      return;
    }

    const unitPrice = parseBRNumber(entryPriceText);
    if (unitPrice <= 0) {
      setEntryError('Informe o valor unitário do produto.');
      priceInputRef.current?.focus();
      return;
    }

    const qty = Math.max(1, Number.parseInt(entryQtyText, 10) || 1);

    let savedProduct = exactCatalogMatch;

    if (autoSaveToCatalog && (!exactCatalogMatch || priceChangedFromCatalog)) {
      savedProduct = onAutoSaveProduct({
        existingProductId: exactCatalogMatch?.id,
        code: entryCode.trim() || exactCatalogMatch?.code || '',
        name: exactCatalogMatch ? exactCatalogMatch.name : trimmedName.toUpperCase(),
        brand: entryBrand.trim() || exactCatalogMatch?.brand || 'Próprio',
        price: Math.round(unitPrice * 100) / 100,
        multiple: exactCatalogMatch?.multiple || '1',
      });
    }

    const finalCode = savedProduct?.code || entryCode.trim() || '—';
    const finalName = savedProduct?.name || trimmedName.toUpperCase();
    const finalBrand = savedProduct?.brand || entryBrand.trim() || 'Próprio';
    const finalProductId = savedProduct?.id;

    onChangeQuote((prev) => {
      const existingIndex = prev.items.findIndex(
        (it) =>
          (finalProductId &&
            it.productId === finalProductId &&
            Math.abs(it.unitPrice - unitPrice) < 0.005) ||
          (!finalProductId &&
            normalizeSearch(it.name) === normalizeSearch(finalName) &&
            Math.abs(it.unitPrice - unitPrice) < 0.005)
      );

      if (existingIndex >= 0) {
        const updated = [...prev.items];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + qty,
        };
        return { ...prev, items: updated, updatedAt: new Date().toISOString() };
      }

      const newItem: QuoteItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: finalProductId,
        code: finalCode,
        name: finalName,
        brand: finalBrand,
        quantity: qty,
        unitPrice: Math.round(unitPrice * 100) / 100,
        discountPercent: 0,
        multiple: savedProduct?.multiple,
      };

      return {
        ...prev,
        items: [...prev.items, newItem],
        updatedAt: new Date().toISOString(),
      };
    });

    setQuery('');
    setSelectedProduct(null);
    setEntryCode('');
    setEntryBrand('');
    setEntryPriceText('');
    setEntryQtyText('1');
    setDropdownOpen(false);
    setEntryError('');
    setTimeout(() => searchInputRef.current?.focus(), 10);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setDropdownOpen(true);
      setHighlightIndex((prev) => Math.min(suggestions.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    } else if (e.key === 'Enter') {
      if (dropdownOpen && suggestions.length > 0 && !selectedProduct) {
        const candidate = suggestions[highlightIndex];
        const norm = normalizeSearch(query);
        if (
          candidate &&
          (normalizeSearch(candidate.code) === norm ||
            normalizeSearch(candidate.name).includes(norm))
        ) {
          e.preventDefault();
          selectSuggestion(candidate);
          return;
        }
      }
      if (!entryPriceText.trim()) {
        e.preventDefault();
        setDropdownOpen(false);
        priceInputRef.current?.focus();
      }
    }
  };

  const updateLineItem = (itemId: string, patch: Partial<QuoteItem>) => {
    onChangeQuote((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
      updatedAt: new Date().toISOString(),
    }));
  };

  const removeLineItem = (itemId: string) => {
    onChangeQuote((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== itemId),
      updatedAt: new Date().toISOString(),
    }));
  };

  const syncItemPriceToCatalog = (item: QuoteItem) => {
    const saved = onAutoSaveProduct({
      existingProductId: item.productId,
      code: item.code === '—' ? '' : item.code,
      name: item.name,
      brand: item.brand || 'Próprio',
      price: item.unitPrice,
      multiple: item.multiple || '1',
    });
    if (!item.productId) {
      updateLineItem(item.id, { productId: saved.id, code: saved.code });
    }
  };

  const productPriceById = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.id, p.price);
    }
    return map;
  }, [products]);

  const applyInstallmentPreset = (preset: { days: number[]; termsText: string }) => {
    onChangeQuote((prev) => ({
      ...prev,
      installmentDays: preset.days,
      paymentTerms: preset.termsText,
      updatedAt: new Date().toISOString(),
    }));
  };

  const handlePaymentTermsInputChange = (val: string) => {
    const parsed = parseInstallmentDays(val, totals.total, settings.minBoletoValue);
    onChangeQuote((prev) => ({
      ...prev,
      paymentTerms: val,
      installmentDays: parsed,
      updatedAt: new Date().toISOString(),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Quote Header & Customer Auto-Registration Info */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-5 border-b border-slate-100">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900 tracking-tight">
              {quote.number}
            </h2>
            <span className="text-xs text-slate-500">
              {isSavedInHistory ? 'Orçamento salvo' : 'Novo orçamento em digitação'}
              {' · '}
              {quote.items.length} {quote.items.length === 1 ? 'item' : 'itens'}
              {' · '}
              {totals.totalUnits} {totals.totalUnits === 1 ? 'unidade' : 'unidades'}
              {quoteBoletosCount > 0 ? ` · ${quoteBoletosCount} boletos no Financeiro` : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <span>Status</span>
              <select
                value={quote.status}
                onChange={(e) => {
                  const nextStatus = e.target.value as QuoteStatus;
                  if (nextStatus === 'aprovado' && quote.items.length > 0 && quoteBoletosCount === 0) {
                    onConfirmOrder({ ...quote, status: 'aprovado' });
                  } else {
                    onChangeQuote((prev) => ({
                      ...prev,
                      status: nextStatus,
                      updatedAt: new Date().toISOString(),
                    }));
                  }
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              >
                <option value="rascunho">Rascunho</option>
                <option value="enviado">Enviado</option>
                <option value="aprovado">Aprovado (Pedido Efetuado)</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <span>Validade</span>
              <input
                type="date"
                value={quote.validUntil}
                onChange={(e) =>
                  onChangeQuote((prev) => ({
                    ...prev,
                    validUntil: e.target.value,
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
            </label>

            <button
              type="button"
              onClick={onNewQuote}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Limpar / Novo
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="sm:col-span-2 lg:col-span-1 relative" ref={customerComboboxRef}>
            <label htmlFor="cust-name" className="block text-xs font-medium text-slate-600 mb-1">
              Cliente / Razão Social
            </label>
            <input
              id="cust-name"
              type="text"
              autoComplete="off"
              value={quote.customer.name}
              onFocus={() => setCustomerDropdownOpen(true)}
              onChange={(e) => {
                const val = e.target.value;
                setCustomerDropdownOpen(true);
                onChangeQuote((prev) => ({
                  ...prev,
                  customer: {
                    ...prev.customer,
                    customerId:
                      matchedCustomer && normalizeSearch(matchedCustomer.name) === normalizeSearch(val)
                        ? matchedCustomer.id
                        : undefined,
                    name: val,
                  },
                  updatedAt: new Date().toISOString(),
                }));
              }}
              onBlur={() => {
                window.setTimeout(() => {
                  commitCustomerAutoRegister();
                }, 140);
              }}
              placeholder="Digite ou selecione um cliente"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/12"
            />

            {customerDropdownOpen && customerSuggestions.length > 0 && (
              <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden max-h-60 overflow-y-auto">
                <ul role="listbox" aria-label="Clientes cadastrados">
                  {customerSuggestions.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectCustomer(c);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-amber-50/80 border-b border-slate-100 last:border-b-0 transition-colors"
                      >
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {c.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {[c.document, c.city, c.phone].filter(Boolean).join(' · ') || 'Cliente salvo'}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="cust-doc" className="block text-xs font-medium text-slate-600 mb-1">
              CNPJ / CPF
            </label>
            <input
              id="cust-doc"
              type="text"
              value={quote.customer.document}
              onChange={(e) =>
                onChangeQuote((prev) => ({
                  ...prev,
                  customer: { ...prev.customer, document: e.target.value },
                  updatedAt: new Date().toISOString(),
                }))
              }
              onBlur={commitCustomerAutoRegister}
              placeholder="00.000.000/0001-00"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/12"
            />
          </div>

          <div>
            <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-600 mb-1">
              Telefone / WhatsApp
            </label>
            <input
              id="cust-phone"
              type="text"
              value={quote.customer.phone}
              onChange={(e) =>
                onChangeQuote((prev) => ({
                  ...prev,
                  customer: { ...prev.customer, phone: e.target.value },
                  updatedAt: new Date().toISOString(),
                }))
              }
              onBlur={commitCustomerAutoRegister}
              placeholder="(16) 99999-9999"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/12"
            />
          </div>

          <div>
            <label htmlFor="cust-city" className="block text-xs font-medium text-slate-600 mb-1">
              Cidade / UF
            </label>
            <input
              id="cust-city"
              type="text"
              value={quote.customer.city}
              onChange={(e) =>
                onChangeQuote((prev) => ({
                  ...prev,
                  customer: { ...prev.customer, city: e.target.value },
                  updatedAt: new Date().toISOString(),
                }))
              }
              onBlur={commitCustomerAutoRegister}
              placeholder="Ribeirão Preto - SP"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/12"
            />
          </div>
        </div>

        {/* Quiet customer registration status feedback */}
        {quote.customer.name.trim().length >= 2 && (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
            <UserCheck
              className={`w-3.5 h-3.5 shrink-0 ${
                matchedCustomer ? 'text-emerald-600' : 'text-amber-600'
              }`}
            />
            {matchedCustomer ? (
              <span>
                Cliente vinculado ao cadastro ({matchedCustomer.name}) · Alterações nos dados são salvas automaticamente na aba Clientes.
              </span>
            ) : (
              <span>
                Novo cliente · Será cadastrado automaticamente na aba Clientes assim que concluir o campo.
              </span>
            )}
          </div>
        )}
      </section>

      {/* Fast Product Entry Bar + Auto-Save New Product */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Lançamento Rápido de Itens
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Busque por código ou nome no catálogo ({products.length} itens) ou digite um produto novo e preço para salvar automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewProductModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#162C42] bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Cadastrar Produto Avulso
          </button>
        </div>

        <form onSubmit={handleAddEntry} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-6 relative" ref={comboboxRef}>
              <label htmlFor="quick-product" className="block text-xs font-medium text-slate-700 mb-1">
                Produto ou Código
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  id="quick-product"
                  type="text"
                  autoComplete="off"
                  value={query}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => handleQueryChange(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Digite código (ex: 1335) ou nome do produto..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
                />
              </div>

              {dropdownOpen && (
                <div className="absolute z-30 left-0 right-0 mt-1.5 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden max-h-80 overflow-y-auto">
                  {suggestions.length > 0 ? (
                    <ul role="listbox" aria-label="Produtos encontrados">
                      {suggestions.map((p, idx) => {
                        const highlighted = idx === highlightIndex;
                        return (
                          <li key={p.id}>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                selectSuggestion(p);
                              }}
                              onMouseEnter={() => setHighlightIndex(idx)}
                              className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 border-b border-slate-100 last:border-b-0 transition-colors ${
                                highlighted ? 'bg-amber-50/90' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 text-sm text-slate-900 font-medium">
                                  <span className="font-mono text-xs font-semibold text-[#162C42] shrink-0">
                                    {p.code}
                                  </span>
                                  <span className="truncate">{p.name}</span>
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {p.brand}
                                  {' · '}
                                  Múltiplo: {p.multiple}
                                  {p.source === 'custom' ? ' · Salvo por você' : ''}
                                </div>
                              </div>
                              <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 shrink-0">
                                {formatBRL(p.price)}
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="px-4 py-3 text-xs text-slate-600">
                      <span className="font-medium text-slate-900">
                        Nenhum item com &ldquo;{query.trim()}&rdquo; no catálogo.
                      </span>{' '}
                      Informe o preço unitário ao lado e pressione Enter para incluir no orçamento e salvar automaticamente no catálogo.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="md:col-span-2">
              <label htmlFor="quick-price" className="block text-xs font-medium text-slate-700 mb-1">
                Preço Unit. (R$)
              </label>
              <input
                ref={priceInputRef}
                id="quick-price"
                type="text"
                inputMode="decimal"
                value={entryPriceText}
                onChange={(e) => {
                  setEntryPriceText(e.target.value);
                  setEntryError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddEntry();
                  }
                }}
                placeholder="0,00"
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums text-right rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="quick-qty" className="block text-xs font-medium text-slate-700 mb-1">
                Quantidade
              </label>
              <input
                ref={qtyInputRef}
                id="quick-qty"
                type="number"
                min={1}
                step={1}
                value={entryQtyText}
                onChange={(e) => setEntryQtyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddEntry();
                  }
                }}
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums text-right rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                Incluir Item
              </button>
            </div>
          </div>

          {isBrandNewTypedProduct && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-3 pt-1">
              <div className="md:col-span-3">
                <input
                  type="text"
                  value={entryCode}
                  onChange={(e) => setEntryCode(e.target.value)}
                  placeholder="Código opcional (auto se vazio)"
                  className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 bg-slate-50 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#162C42]"
                />
              </div>
              <div className="md:col-span-3">
                <input
                  type="text"
                  value={entryBrand}
                  onChange={(e) => setEntryBrand(e.target.value)}
                  placeholder="Fabricante opcional (padrão: Próprio)"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#162C42]"
                />
              </div>
              <div className="sm:col-span-2 md:col-span-6 flex items-center gap-2 text-xs text-emerald-700">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Novo produto detectado ·{' '}
                  {autoSaveToCatalog
                    ? 'Será salvo automaticamente no catálogo ao incluir.'
                    : 'Salvamento automático desativado.'}
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSaveToCatalog}
                onChange={(e) => setAutoSaveToCatalog(e.target.checked)}
                className="rounded border-slate-300 text-[#162C42] focus:ring-[#162C42]"
              />
              <span>Salvar automaticamente novos produtos e atualizações de preço no catálogo</span>
            </label>

            {priceChangedFromCatalog && exactCatalogMatch && autoSaveToCatalog && (
              <span className="text-xs text-amber-700 font-medium">
                Preço alterado de {formatBRL(exactCatalogMatch.price)} para {formatBRL(typedPrice)} · Catálogo será atualizado ao incluir
              </span>
            )}

            {entryError && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700">
                <AlertCircle className="w-3.5 h-3.5" />
                {entryError}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Quote Items Table */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Itens do Orçamento
          </h3>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {quote.items.length} {quote.items.length === 1 ? 'linha' : 'linhas'} · {totals.totalUnits} un.
          </span>
        </div>

        {quote.items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-slate-800">
              Nenhum item lançado neste orçamento
            </p>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              Use o campo de lançamento rápido acima para pesquisar um produto do catálogo ou digitar um produto novo com valor — ele será salvo automaticamente.
            </p>
            <button
              type="button"
              onClick={() => searchInputRef.current?.focus()}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors"
            >
              <Search className="w-4 h-4" />
              Digitar Primeiro Produto
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-3 w-20">Código</th>
                  <th className="py-3 px-3 min-w-[240px]">Produto</th>
                  <th className="py-3 px-3 w-28">Fabricante</th>
                  <th className="py-3 px-3 text-right w-24">Qtd</th>
                  <th className="py-3 px-3 text-right w-36">Unitário (R$)</th>
                  <th className="py-3 px-3 text-right w-24">Desc. %</th>
                  <th className="py-3 px-3 text-right w-32">Subtotal</th>
                  <th className="py-3 pl-2 pr-5 text-right w-14">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {quote.items.map((item) => {
                  const lineTotal = calculateItemTotal(
                    item.quantity,
                    item.unitPrice,
                    item.discountPercent
                  );
                  const catalogPrice = item.productId
                    ? productPriceById.get(item.productId)
                    : undefined;
                  const differsFromCatalog =
                    catalogPrice !== undefined &&
                    Math.abs(catalogPrice - item.unitPrice) >= 0.01;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 pl-5 pr-3 font-mono text-xs font-semibold text-[#162C42] whitespace-nowrap">
                        {item.code || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 leading-snug">{item.name}</div>
                        {item.multiple && item.multiple !== '1' && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Múltiplo sugerido: {item.multiple}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {item.brand || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          aria-label={`Quantidade de ${item.name}`}
                          value={item.quantity}
                          onChange={(e) =>
                            updateLineItem(item.id, {
                              quantity: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                            })
                          }
                          className="w-20 px-2 py-1 text-right font-mono text-sm tabular-nums rounded-md border border-slate-200 hover:border-slate-300 focus:border-[#162C42] focus:outline-none bg-white"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label={`Preço unitário de ${item.name}`}
                            value={item.unitPrice}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                unitPrice: Math.max(0, Number.parseFloat(e.target.value) || 0),
                              })
                            }
                            className="w-24 px-2 py-1 text-right font-mono text-sm tabular-nums rounded-md border border-slate-200 hover:border-slate-300 focus:border-[#162C42] focus:outline-none bg-white"
                          />
                          {differsFromCatalog && (
                            <button
                              type="button"
                              onClick={() => syncItemPriceToCatalog(item)}
                              title={`Atualizar preço no catálogo para ${formatBRL(item.unitPrice)}`}
                              className="p-1 rounded text-amber-700 hover:bg-amber-50 transition-colors"
                              aria-label="Atualizar preço no catálogo"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          aria-label={`Desconto percentual de ${item.name}`}
                          value={item.discountPercent}
                          onChange={(e) =>
                            updateLineItem(item.id, {
                              discountPercent: Math.min(
                                100,
                                Math.max(0, Number.parseFloat(e.target.value) || 0)
                              ),
                            })
                          }
                          className="w-16 px-2 py-1 text-right font-mono text-sm tabular-nums rounded-md border border-slate-200 hover:border-slate-300 focus:border-[#162C42] focus:outline-none bg-white"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-sm font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatBRL(lineTotal)}
                      </td>
                      <td className="py-2.5 pl-2 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => removeLineItem(item.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                          aria-label={`Remover ${item.name}`}
                          title="Remover item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bottom Split: Payment, Boleto Schedule & Notes (Left) + Financial Summary & Actions (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Condições Comerciais, Boletos e Observações
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-terms" className="block text-xs font-medium text-slate-600 mb-1">
                Condição de Pagamento (ex.: 28/42/56 dias)
              </label>
              <input
                id="pay-terms"
                type="text"
                value={quote.paymentTerms}
                onChange={(e) => handlePaymentTermsInputChange(e.target.value)}
                placeholder="Ex.: Boleto 28/42/56 dias"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1">
                Modalidade de Frete
              </span>
              <div className="flex items-center gap-2">
                <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  {(['CIF', 'FOB'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        onChangeQuote((prev) => ({
                          ...prev,
                          freightType: mode,
                          freightValue: mode === 'CIF' ? 0 : prev.freightValue,
                          updatedAt: new Date().toISOString(),
                        }))
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        quote.freightType === mode
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Frete {mode}
                    </button>
                  ))}
                </div>
                {quote.freightType === 'FOB' && (
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={quote.freightValue}
                    onChange={(e) =>
                      onChangeQuote((prev) => ({
                        ...prev,
                        freightValue: Math.max(0, Number.parseFloat(e.target.value) || 0),
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    placeholder="Valor R$"
                    className="w-28 px-2.5 py-1.5 text-sm font-mono tabular-nums text-right rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Boleto Installment Presets & Live Due Dates Preview */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <CalendarClock className="w-3.5 h-3.5 text-[#162C42]" />
                Prazo dos Boletos ao Efetuar Pedido
              </span>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                <span>Data base</span>
                <input
                  type="date"
                  value={quote.orderDate || todayISODate()}
                  onChange={(e) =>
                    onChangeQuote((prev) => ({
                      ...prev,
                      orderDate: e.target.value,
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                  className="px-2 py-1 text-xs font-mono rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {INSTALLMENT_PRESETS.map((preset) => {
                const isSelected =
                  activeInstallmentDays.join('/') === preset.days.join('/');
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyInstallmentPreset(preset)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#162C42] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {totals.total > 0 && boletoPreview.length > 0 && (
              <div className="pt-1 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Previsão de vencimentos ({boletoPreview.length}{' '}
                  {boletoPreview.length === 1 ? 'parcela' : 'parcelas'}):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {boletoPreview.map((b) => (
                    <div
                      key={b.parcel}
                      className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs"
                    >
                      <span className="text-slate-600 font-mono tabular-nums">
                        {b.parcel} · {formatDateBR(b.dueDate)}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        {formatBRL(b.amount)}
                      </span>
                    </div>
                  ))}
                </div>
                {minBoletoWarning && (
                  <div className="flex items-center gap-1.5 text-xs text-amber-700 pt-0.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Parcela abaixo do boleto mínimo configurado ({formatBRL(settings.minBoletoValue)}). Considere reduzir o número de parcelas.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="quote-notes" className="block text-xs font-medium text-slate-600 mb-1">
              Observações Impressas no PDF
            </label>
            <textarea
              id="quote-notes"
              rows={3}
              value={quote.notes}
              onChange={(e) =>
                onChangeQuote((prev) => ({
                  ...prev,
                  notes: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              placeholder="Prazo de entrega, validade das ofertas ou observações adicionais..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
            />
          </div>
        </section>

        {/* Financial Summary */}
        <section className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Resumo do Orçamento
            </h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">{quote.number}</span>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between text-slate-600">
              <span>Subtotal dos itens</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatBRL(totals.itemsSubtotal)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 text-slate-600">
              <label htmlFor="global-discount" className="flex items-center gap-2">
                <span>Desconto geral (%)</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="global-discount"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={quote.discountPercent}
                  onChange={(e) =>
                    onChangeQuote((prev) => ({
                      ...prev,
                      discountPercent: Math.min(
                        100,
                        Math.max(0, Number.parseFloat(e.target.value) || 0)
                      ),
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                  className="w-16 px-2 py-1 text-right font-mono text-xs tabular-nums rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
                />
                <span className="font-mono tabular-nums text-xs text-slate-500 w-24 text-right">
                  {totals.discountAmount > 0 ? `- ${formatBRL(totals.discountAmount)}` : 'R$ 0,00'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-slate-600">
              <span>Frete ({quote.freightType})</span>
              <span className="font-mono tabular-nums text-slate-900">
                {totals.freight > 0 ? formatBRL(totals.freight) : 'Incluso'}
              </span>
            </div>

            <div className="pt-3 mt-2 border-t border-slate-200 flex items-baseline justify-between">
              <span className="font-display text-sm font-semibold text-slate-900">
                Total Geral
              </span>
              <span className="font-mono text-2xl font-bold tabular-nums text-[#162C42]">
                {formatBRL(totals.total)}
              </span>
            </div>
          </div>

          {settings.minOrderValue > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                {minOrderMissing === 0 ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Pedido mínimo atingido ({formatBRL(settings.minOrderValue)})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    Faltam {formatBRL(minOrderMissing)} para o mínimo ({formatBRL(settings.minOrderValue)})
                  </span>
                )}
                <span className="font-mono tabular-nums text-slate-500">{minOrderProgress}%</span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    minOrderMissing === 0 ? 'bg-emerald-600' : 'bg-[#F5A623]'
                  }`}
                  style={{ width: `${minOrderProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Confirm Order -> Auto-Launch Boletos in Financeiro */}
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            {quoteBoletosCount > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                  <Wallet className="w-4 h-4 shrink-0" />
                  Pedido efetuado · {quoteBoletosCount} boletos lançados
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onConfirmOrder(quote, true)}
                    className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2"
                  >
                    Recalcular
                  </button>
                  <button
                    type="button"
                    onClick={onOpenFinanceTab}
                    className="font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2"
                  >
                    Ver Financeiro
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onConfirmOrder(quote, false)}
                disabled={quote.items.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                Efetuar Pedido e Lançar Boletos
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onSaveQuote}
                disabled={quote.items.length === 0}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#162C42] bg-amber-400 hover:bg-amber-500 disabled:opacity-45 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap"
              >
                {isSavedInHistory ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                {isSavedInHistory ? 'Atualizar Salvo' : 'Salvar Orçamento'}
              </button>

              <button
                type="button"
                onClick={onGeneratePDF}
                disabled={quote.items.length === 0}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] disabled:opacity-45 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap"
              >
                <FileDown className="w-4 h-4" />
                Gerar PDF
              </button>
            </div>

            <button
              type="button"
              onClick={onCopyWhatsApp}
              disabled={quote.items.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-45 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar resumo formatado para WhatsApp
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
