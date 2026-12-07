import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  Info,
  Menu,
  Plus,
  Save,
  X,
} from 'lucide-react';
import { CompanySettingsView } from './components/CompanySettingsView';
import { CustomerModal } from './components/CustomerModal';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { FinanceView } from './components/FinanceView';
import { NewProductModal } from './components/NewProductModal';
import { ProductCatalog } from './components/ProductCatalog';
import { QuoteBuilder } from './components/QuoteBuilder';
import { SavedQuotes } from './components/SavedQuotes';
import { Sidebar } from './components/Sidebar';
import {
  ActiveTab,
  BoletoEntry,
  CompanySettings,
  Customer,
  Product,
  Quote,
  QuoteCustomer,
  QuoteItem,
  QuoteStatus,
  ToastMessage,
} from './types';
import {
  addDaysISODate,
  formatBRL,
  formatDateBR,
  normalizeSearch,
  parseInstallmentDays,
  todayISODate,
} from './utils/format';
import { formatQuoteWhatsAppText, generateQuotePDF } from './utils/pdfGenerator';
import {
  BackupPayload,
  buildBoletosForQuote,
  bumpQuoteSequence,
  createEmptyQuote,
  exportBackupJSON,
  generateNextCustomCode,
  getDefaultCatalogProducts,
  getNextQuoteNumber,
  loadBoletos,
  loadCustomers,
  loadDraftQuote,
  loadProducts,
  loadQuotes,
  loadSettings,
  saveBoletos,
  saveCustomers,
  saveDraftQuote,
  saveProducts,
  saveQuotes,
  saveSettings,
} from './utils/storage';

const TAB_BREADCRUMB: Record<ActiveTab, string> = {
  dashboard: 'Início / Dashboard',
  builder: 'Digitar Orçamento',
  quotes: 'Orçamentos Salvos',
  customers: 'Clientes',
  finance: 'Financeiro',
  catalog: 'Catálogo e Preços',
  settings: 'Empresa e Backup',
};

export default function App() {
  const [settings, setSettings] = useState<CompanySettings>(() => loadSettings());
  const [products, setProducts] = useState<Product[]>(() => loadProducts());
  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());
  const [boletos, setBoletos] = useState<BoletoEntry[]>(() => loadBoletos());
  const [quotes, setQuotes] = useState<Quote[]>(() => loadQuotes());
  const [activeQuote, setActiveQuote] = useState<Quote>(() => {
    const draft = loadDraftQuote();
    if (draft) return draft;
    return createEmptyQuote(loadQuotes(), loadSettings());
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Automatic localStorage persistence
  useEffect(() => {
    saveProducts(products);
  }, [products]);

  useEffect(() => {
    saveCustomers(customers);
  }, [customers]);

  useEffect(() => {
    saveBoletos(boletos);
  }, [boletos]);

  useEffect(() => {
    saveQuotes(quotes);
  }, [quotes]);

  useEffect(() => {
    saveDraftQuote(activeQuote);
  }, [activeQuote]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const customProductsCount = useMemo(
    () => products.filter((p) => p.source === 'custom').length,
    [products]
  );

  const openBoletosCount = useMemo(
    () => boletos.filter((b) => b.status === 'em_aberto').length,
    [boletos]
  );

  const boletosCountByQuoteId = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of boletos) {
      if (!b.quoteId) continue;
      map.set(b.quoteId, (map.get(b.quoteId) || 0) + 1);
    }
    return map;
  }, [boletos]);

  const existingBrands = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.brand) set.add(p.brand);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const isSavedInHistory = useMemo(
    () => quotes.some((q) => q.id === activeQuote.id),
    [quotes, activeQuote.id]
  );

  const suggestedCode = useMemo(() => generateNextCustomCode(products), [products]);

  // Auto-register or sync customer as soon as typed in QuoteBuilder or on save/confirm
  const handleAutoSaveCustomer = useCallback(
    (customerData: QuoteCustomer, options?: { silent?: boolean }): Customer | null => {
      const trimmedName = customerData.name.trim();
      if (trimmedName.length < 2) return null;

      const normName = normalizeSearch(trimmedName);
      const cleanDoc = customerData.document.trim();
      const now = new Date().toISOString();

      const existing =
        (customerData.customerId
          ? customers.find((c) => c.id === customerData.customerId)
          : undefined) ||
        customers.find(
          (c) =>
            normalizeSearch(c.name) === normName ||
            (cleanDoc.length >= 8 && c.document.trim() === cleanDoc)
        );

      if (existing) {
        const nextDoc = cleanDoc || existing.document;
        const nextPhone = customerData.phone.trim() || existing.phone;
        const nextCity = customerData.city.trim() || existing.city;
        const changed =
          existing.name !== trimmedName ||
          existing.document !== nextDoc ||
          existing.phone !== nextPhone ||
          existing.city !== nextCity;

        if (!changed) return existing;

        const updated: Customer = {
          ...existing,
          name: trimmedName,
          document: nextDoc,
          phone: nextPhone,
          city: nextCity,
          updatedAt: now,
        };
        setCustomers((prev) => prev.map((c) => (c.id === existing.id ? updated : c)));
        return updated;
      }

      const created: Customer = {
        id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        document: cleanDoc,
        phone: customerData.phone.trim(),
        email: '',
        city: customerData.city.trim(),
        address: '',
        defaultPaymentTerms: settings.defaultPaymentTerms,
        notes: '',
        createdAt: todayISODate(),
        updatedAt: now,
      };
      setCustomers((prev) => [created, ...prev]);
      if (!options?.silent) {
        pushToast(`Cliente cadastrado automaticamente: ${created.name}`, 'success');
      }
      return created;
    },
    [customers, settings.defaultPaymentTerms, pushToast]
  );

  // Manual create/edit via CustomerModal
  const handleSaveCustomerModal = useCallback(
    (data: {
      id?: string;
      name: string;
      document: string;
      phone: string;
      email: string;
      city: string;
      address: string;
      defaultPaymentTerms: string;
      notes: string;
    }) => {
      const now = new Date().toISOString();
      if (data.id) {
        setCustomers((prev) =>
          prev.map((c) => (c.id === data.id ? { ...c, ...data, updatedAt: now } : c))
        );
        // Also reflect updated name/doc/phone/city if active quote uses this customer
        setActiveQuote((prev) =>
          prev.customer.customerId === data.id
            ? {
                ...prev,
                customer: {
                  customerId: data.id,
                  name: data.name,
                  document: data.document,
                  phone: data.phone,
                  city: data.city,
                },
              }
            : prev
        );
        pushToast(`Dados do cliente atualizados: ${data.name}`, 'success');
        return;
      }

      const created: Customer = {
        id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: data.name,
        document: data.document,
        phone: data.phone,
        email: data.email,
        city: data.city,
        address: data.address,
        defaultPaymentTerms: data.defaultPaymentTerms,
        notes: data.notes,
        createdAt: todayISODate(),
        updatedAt: now,
      };
      setCustomers((prev) => [created, ...prev]);
      pushToast(`Cliente cadastrado: ${created.name}`, 'success');
    },
    [pushToast]
  );

  const handleDeleteCustomer = useCallback(
    (customerId: string) => {
      const target = customers.find((c) => c.id === customerId);
      setCustomers((prev) => prev.filter((c) => c.id !== customerId));
      if (target) {
        pushToast(`Cliente removido: ${target.name}`, 'warning');
      }
    },
    [customers, pushToast]
  );

  const handleStartQuoteForCustomer = useCallback(
    (customer: Customer) => {
      const fresh = createEmptyQuote(quotes, settings);
      const parsedDays = customer.defaultPaymentTerms
        ? parseInstallmentDays(customer.defaultPaymentTerms)
        : fresh.installmentDays;
      const filled: Quote = {
        ...fresh,
        customer: {
          customerId: customer.id,
          name: customer.name,
          document: customer.document,
          phone: customer.phone,
          city: customer.city,
        },
        paymentTerms: customer.defaultPaymentTerms || fresh.paymentTerms,
        installmentDays: parsedDays,
      };
      setActiveQuote(filled);
      setActiveTab('builder');
      pushToast(`Novo orçamento iniciado para ${customer.name}.`, 'info');
    },
    [quotes, settings, pushToast]
  );

  // Auto-save new product or price update directly from QuoteBuilder
  const handleAutoSaveProduct = useCallback(
    (payload: {
      existingProductId?: string;
      code: string;
      name: string;
      brand: string;
      price: number;
      multiple: string;
    }): Product => {
      const now = new Date().toISOString();

      const existing =
        (payload.existingProductId
          ? products.find((p) => p.id === payload.existingProductId)
          : undefined) ||
        products.find((p) => normalizeSearch(p.name) === normalizeSearch(payload.name));

      if (existing) {
        const updated: Product = {
          ...existing,
          price: payload.price,
          updatedAt: now,
        };
        setProducts((prev) => prev.map((p) => (p.id === existing.id ? updated : p)));
        pushToast(
          `Preço atualizado no catálogo: ${updated.name} — ${formatBRL(updated.price)}`,
          'info'
        );
        return updated;
      }

      const newProduct: Product = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: payload.code.trim() || generateNextCustomCode(products),
        name: payload.name.trim().toUpperCase(),
        brand: payload.brand.trim() || 'Próprio',
        price: payload.price,
        multiple: payload.multiple.trim() || '1',
        source: 'custom',
        updatedAt: now,
      };

      setProducts((prev) => [newProduct, ...prev]);
      pushToast(
        `Novo produto salvo no catálogo: ${newProduct.name} (${formatBRL(newProduct.price)})`,
        'success'
      );
      return newProduct;
    },
    [products, pushToast]
  );

  const handleSaveProductModal = useCallback(
    (data: {
      id?: string;
      code: string;
      name: string;
      brand: string;
      price: number;
      multiple: string;
    }) => {
      const now = new Date().toISOString();
      if (data.id) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === data.id
              ? {
                  ...p,
                  code: data.code,
                  name: data.name,
                  brand: data.brand,
                  price: data.price,
                  multiple: data.multiple,
                  updatedAt: now,
                }
              : p
          )
        );
        pushToast(`Produto atualizado: ${data.name} (${formatBRL(data.price)})`);
        return;
      }

      const created: Product = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: data.code,
        name: data.name,
        brand: data.brand,
        price: data.price,
        multiple: data.multiple,
        source: 'custom',
        updatedAt: now,
      };
      setProducts((prev) => [created, ...prev]);
      pushToast(`Produto incluído no catálogo: ${created.name} (${formatBRL(created.price)})`);
    },
    [pushToast]
  );

  const handleQuickUpdatePrice = useCallback(
    (productId: string, newPrice: number) => {
      const target = products.find((p) => p.id === productId);
      if (!target) return;
      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId ? { ...p, price: newPrice, updatedAt: new Date().toISOString() } : p
        )
      );
      pushToast(`Preço de ${target.code} atualizado para ${formatBRL(newPrice)}`, 'info');
    },
    [products, pushToast]
  );

  const handleDeleteProduct = useCallback(
    (productId: string) => {
      const target = products.find((p) => p.id === productId);
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      if (target) {
        pushToast(`Produto removido do catálogo: ${target.name}`, 'warning');
      }
    },
    [products, pushToast]
  );

  const handleAddCatalogProductToQuote = useCallback(
    (product: Product) => {
      const parsedMult = Number.parseInt(product.multiple, 10);
      const qtyToAdd = Number.isFinite(parsedMult) && parsedMult > 0 ? parsedMult : 1;

      setActiveQuote((prev) => {
        const existingIdx = prev.items.findIndex(
          (it) => it.productId === product.id && Math.abs(it.unitPrice - product.price) < 0.005
        );
        if (existingIdx >= 0) {
          const nextItems = [...prev.items];
          nextItems[existingIdx] = {
            ...nextItems[existingIdx],
            quantity: nextItems[existingIdx].quantity + qtyToAdd,
          };
          return { ...prev, items: nextItems, updatedAt: new Date().toISOString() };
        }

        const nextItem: QuoteItem = {
          id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: product.id,
          code: product.code,
          name: product.name,
          brand: product.brand,
          quantity: qtyToAdd,
          unitPrice: product.price,
          discountPercent: 0,
          multiple: product.multiple,
        };
        return {
          ...prev,
          items: [...prev.items, nextItem],
          updatedAt: new Date().toISOString(),
        };
      });

      pushToast(`Adicionado ao orçamento: ${qtyToAdd}x ${product.name}`, 'success');
    },
    [pushToast]
  );

  const handleSaveQuote = useCallback(() => {
    if (activeQuote.items.length === 0) {
      pushToast('Inclua ao menos um item antes de salvar o orçamento.', 'warning');
      return;
    }

    const savedCust = handleAutoSaveCustomer(activeQuote.customer, { silent: true });
    const updatedQuote: Quote = {
      ...activeQuote,
      customer: savedCust
        ? { ...activeQuote.customer, customerId: savedCust.id }
        : activeQuote.customer,
      updatedAt: new Date().toISOString(),
    };

    setQuotes((prev) => {
      const exists = prev.some((q) => q.id === updatedQuote.id);
      if (exists) {
        return prev.map((q) => (q.id === updatedQuote.id ? updatedQuote : q));
      }
      bumpQuoteSequence(updatedQuote.number);
      return [updatedQuote, ...prev];
    });
    setActiveQuote(updatedQuote);
    pushToast(`Orçamento ${updatedQuote.number} salvo com sucesso.`, 'success');
  }, [activeQuote, handleAutoSaveCustomer, pushToast]);

  // Confirm order ("Efetuar Pedido") -> marks approved, saves customer & quote, launches boleto due dates in Financeiro
  const handleConfirmOrder = useCallback(
    (targetQuote?: Quote, regenerate = false) => {
      const source = targetQuote || activeQuote;
      if (source.items.length === 0) {
        pushToast('Adicione itens antes de efetuar o pedido.', 'warning');
        return;
      }

      const savedCust = handleAutoSaveCustomer(source.customer, { silent: true });
      const orderDate = source.orderDate || todayISODate();
      const confirmedQuote: Quote = {
        ...source,
        status: 'aprovado',
        orderDate,
        customer: savedCust ? { ...source.customer, customerId: savedCust.id } : source.customer,
        updatedAt: new Date().toISOString(),
      };

      // Upsert quote in saved history
      setQuotes((prev) => {
        const exists = prev.some((q) => q.id === confirmedQuote.id);
        if (exists) {
          return prev.map((q) => (q.id === confirmedQuote.id ? confirmedQuote : q));
        }
        bumpQuoteSequence(confirmedQuote.number);
        return [confirmedQuote, ...prev];
      });

      if (activeQuote.id === confirmedQuote.id) {
        setActiveQuote(confirmedQuote);
      }

      // Launch boletos if not yet launched (or replace if regenerate === true)
      const existingForQuote = boletos.filter((b) => b.quoteId === confirmedQuote.id);
      if (existingForQuote.length > 0 && !regenerate) {
        pushToast(
          `Pedido ${confirmedQuote.number} já possui ${existingForQuote.length} boletos no Financeiro.`,
          'info'
        );
        return;
      }

      const newBoletos = buildBoletosForQuote(confirmedQuote, settings, orderDate);
      setBoletos((prev) => {
        const withoutOld = regenerate
          ? prev.filter((b) => b.quoteId !== confirmedQuote.id)
          : prev;
        return [...newBoletos, ...withoutOld];
      });

      const datesSummary = newBoletos.map((b) => formatDateBR(b.dueDate)).join(', ');
      pushToast(
        `Pedido ${confirmedQuote.number} efetuado! ${newBoletos.length} ${
          newBoletos.length === 1 ? 'boleto lançado' : 'boletos lançados'
        } no Financeiro (${datesSummary}).`,
        'success'
      );
    },
    [activeQuote, boletos, handleAutoSaveCustomer, settings, pushToast]
  );

  const handleNewQuote = useCallback(() => {
    const fresh = createEmptyQuote(quotes, settings);
    setActiveQuote(fresh);
    setActiveTab('builder');
    pushToast(`Novo orçamento iniciado (${fresh.number}).`, 'info');
  }, [quotes, settings, pushToast]);

  const handleExportPDF = useCallback(
    async (quoteToExport: Quote) => {
      if (quoteToExport.items.length === 0) {
        pushToast('Adicione pelo menos um item para gerar o PDF.', 'warning');
        return;
      }
      const savedCust = handleAutoSaveCustomer(quoteToExport.customer, { silent: true });
      if (!quotes.some((q) => q.id === quoteToExport.id)) {
        const toStore: Quote = {
          ...quoteToExport,
          customer: savedCust
            ? { ...quoteToExport.customer, customerId: savedCust.id }
            : quoteToExport.customer,
          updatedAt: new Date().toISOString(),
        };
        bumpQuoteSequence(toStore.number);
        setQuotes((prev) => [toStore, ...prev]);
      }
      await generateQuotePDF(quoteToExport, settings);
      pushToast(`PDF gerado para o orçamento ${quoteToExport.number}.`, 'success');
    },
    [quotes, settings, handleAutoSaveCustomer, pushToast]
  );

  const handleCopyWhatsApp = useCallback(async () => {
    if (activeQuote.items.length === 0) return;
    const text = formatQuoteWhatsAppText(activeQuote, settings);
    try {
      await navigator.clipboard.writeText(text);
      pushToast('Resumo do orçamento copiado para a área de transferência.', 'success');
    } catch {
      pushToast('Não foi possível copiar automaticamente. Use o botão Gerar PDF.', 'warning');
    }
  }, [activeQuote, settings, pushToast]);

  const handleOpenSavedQuote = useCallback(
    (quote: Quote) => {
      setActiveQuote(quote);
      setActiveTab('builder');
      pushToast(`Orçamento ${quote.number} carregado para edição.`, 'info');
    },
    [pushToast]
  );

  const handleOpenQuoteById = useCallback(
    (quoteId: string) => {
      const found = quotes.find((q) => q.id === quoteId);
      if (found) {
        handleOpenSavedQuote(found);
      }
    },
    [quotes, handleOpenSavedQuote]
  );

  const handleDuplicateQuote = useCallback(
    (quote: Quote) => {
      const nextNum = getNextQuoteNumber(quotes);
      const copy: Quote = {
        ...quote,
        id: `quote-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        number: nextNum,
        createdAt: todayISODate(),
        updatedAt: new Date().toISOString(),
        validUntil: addDaysISODate(7),
        orderDate: undefined,
        status: 'rascunho',
        items: quote.items.map((it) => ({
          ...it,
          id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        })),
      };
      bumpQuoteSequence(nextNum);
      setQuotes((prev) => [copy, ...prev]);
      setActiveQuote(copy);
      setActiveTab('builder');
      pushToast(`Orçamento duplicado como ${nextNum}.`, 'success');
    },
    [quotes, pushToast]
  );

  const handleDeleteQuote = useCallback(
    (quoteId: string) => {
      const target = quotes.find((q) => q.id === quoteId);
      setQuotes((prev) => prev.filter((q) => q.id !== quoteId));
      if (target) {
        pushToast(`Orçamento ${target.number} excluído.`, 'warning');
      }
    },
    [quotes, pushToast]
  );

  const handleChangeQuoteStatus = useCallback(
    (quoteId: string, status: QuoteStatus) => {
      const target = quotes.find((q) => q.id === quoteId);
      if (status === 'aprovado' && target && !boletos.some((b) => b.quoteId === quoteId)) {
        handleConfirmOrder({ ...target, status: 'aprovado' }, false);
        return;
      }
      setQuotes((prev) =>
        prev.map((q) =>
          q.id === quoteId ? { ...q, status, updatedAt: new Date().toISOString() } : q
        )
      );
      if (activeQuote.id === quoteId) {
        setActiveQuote((prev) => ({ ...prev, status, updatedAt: new Date().toISOString() }));
      }
    },
    [quotes, boletos, activeQuote.id, handleConfirmOrder]
  );

  // Finance handlers
  const handleToggleBoletoPaid = useCallback(
    (boletoId: string) => {
      const target = boletos.find((b) => b.id === boletoId);
      if (!target) return;
      const nextStatus = target.status === 'pago' ? 'em_aberto' : 'pago';
      setBoletos((prev) =>
        prev.map((b) =>
          b.id === boletoId
            ? {
                ...b,
                status: nextStatus,
                paidAt: nextStatus === 'pago' ? todayISODate() : undefined,
              }
            : b
        )
      );
      pushToast(
        nextStatus === 'pago'
          ? `Baixa registrada: ${target.customerName} (${formatBRL(target.amount)}).`
          : `Boleto reaberto: ${target.customerName} (${formatBRL(target.amount)}).`,
        nextStatus === 'pago' ? 'success' : 'info'
      );
    },
    [boletos, pushToast]
  );

  const handleUpdateBoleto = useCallback((boletoId: string, patch: Partial<BoletoEntry>) => {
    setBoletos((prev) => prev.map((b) => (b.id === boletoId ? { ...b, ...patch } : b)));
  }, []);

  const handleDeleteBoleto = useCallback(
    (boletoId: string) => {
      setBoletos((prev) => prev.filter((b) => b.id !== boletoId));
      pushToast('Boleto removido do Financeiro.', 'warning');
    },
    [pushToast]
  );

  const handleAddManualBoleto = useCallback(
    (payload: {
      customerName: string;
      quoteNumber: string;
      dueDate: string;
      amount: number;
      notes: string;
    }) => {
      const savedCust = handleAutoSaveCustomer(
        { name: payload.customerName, document: '', phone: '', city: '' },
        { silent: true }
      );
      const entry: BoletoEntry = {
        id: `bol-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        quoteNumber: payload.quoteNumber,
        customerId: savedCust?.id,
        customerName: payload.customerName,
        customerDocument: savedCust?.document,
        customerPhone: savedCust?.phone,
        installmentNumber: 1,
        installmentTotal: 1,
        termDays: 0,
        issueDate: todayISODate(),
        dueDate: payload.dueDate,
        amount: payload.amount,
        status: 'em_aberto',
        notes: payload.notes || undefined,
      };
      setBoletos((prev) => [entry, ...prev]);
      pushToast(
        `Boleto lançado para ${entry.customerName} · Venc. ${formatDateBR(entry.dueDate)} (${formatBRL(entry.amount)}).`,
        'success'
      );
    },
    [handleAutoSaveCustomer, pushToast]
  );

  const handleSaveSettings = useCallback(
    (next: CompanySettings) => {
      setSettings(next);
      pushToast('Configurações da empresa salvas.', 'success');
    },
    [pushToast]
  );

  const handleImportBackup = useCallback(
    (payload: BackupPayload) => {
      setProducts(payload.products);
      setQuotes(payload.quotes);
      if (Array.isArray(payload.customers)) setCustomers(payload.customers);
      if (Array.isArray(payload.boletos)) setBoletos(payload.boletos);
      if (payload.settings) {
        setSettings((prev) => ({ ...prev, ...payload.settings }));
      }
      pushToast(
        `Backup restaurado: ${payload.products.length} produtos, ${payload.customers?.length ?? 0} clientes, ${payload.quotes.length} orçamentos e ${payload.boletos?.length ?? 0} boletos.`,
        'success'
      );
    },
    [pushToast]
  );

  const handleRestorePaliferCatalog = useCallback(() => {
    const customItems = products.filter((p) => p.source === 'custom');
    const originalCatalog = getDefaultCatalogProducts();
    setProducts([...customItems, ...originalCatalog]);
    pushToast(
      `Tabela Palifer 2026 restaurada (${originalCatalog.length} itens). Seus ${customItems.length} produtos próprios foram mantidos.`,
      'info'
    );
  }, [products, pushToast]);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        quotesCount={quotes.length}
        customersCount={customers.length}
        openBoletosCount={openBoletosCount}
        productsCount={products.length}
        customProductsCount={customProductsCount}
        settings={settings}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1-2 single-line primary actions on right */}
        <header className="sticky top-0 z-20 h-15 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav
              aria-label="Localização"
              className="flex items-center gap-2 text-sm min-w-0 truncate"
            >
              <span className="font-display font-semibold text-slate-500 hidden sm:inline whitespace-nowrap">
                {settings.companyName || 'G-leds'}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-display font-bold text-slate-900 truncate">
                {TAB_BREADCRUMB[activeTab]}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab === 'dashboard' && (
              <button
                type="button"
                onClick={handleNewQuote}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo Orçamento
              </button>
            )}

            {activeTab === 'builder' && (
              <>
                <button
                  type="button"
                  onClick={handleSaveQuote}
                  disabled={activeQuote.items.length === 0}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  Salvar
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPDF(activeQuote)}
                  disabled={activeQuote.items.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Gerar PDF
                </button>
              </>
            )}

            {activeTab === 'customers' && (
              <button
                type="button"
                onClick={() => {
                  setEditingCustomer(null);
                  setCustomerModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo Cliente
              </button>
            )}

            {activeTab === 'catalog' && (
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  setProductModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Incluir Produto
              </button>
            )}

            {activeTab === 'quotes' && (
              <button
                type="button"
                onClick={handleNewQuote}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo Orçamento
              </button>
            )}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              settings={settings}
              activeQuote={activeQuote}
              quotes={quotes}
              customers={customers}
              boletos={boletos}
              products={products}
              onNavigate={setActiveTab}
              onStartNewQuote={handleNewQuote}
              onOpenQuote={handleOpenSavedQuote}
              onExportPDF={handleExportPDF}
              onToggleBoletoPaid={handleToggleBoletoPaid}
              onOpenNewCustomer={() => {
                setEditingCustomer(null);
                setCustomerModalOpen(true);
              }}
              onOpenNewProduct={() => {
                setEditingProduct(null);
                setProductModalOpen(true);
              }}
            />
          )}

          {activeTab === 'builder' && (
            <QuoteBuilder
              quote={activeQuote}
              products={products}
              customers={customers}
              settings={settings}
              isSavedInHistory={isSavedInHistory}
              quoteBoletosCount={boletosCountByQuoteId.get(activeQuote.id) || 0}
              onChangeQuote={setActiveQuote}
              onSaveQuote={handleSaveQuote}
              onConfirmOrder={handleConfirmOrder}
              onNewQuote={handleNewQuote}
              onGeneratePDF={() => handleExportPDF(activeQuote)}
              onCopyWhatsApp={handleCopyWhatsApp}
              onAutoSaveCustomer={handleAutoSaveCustomer}
              onAutoSaveProduct={handleAutoSaveProduct}
              onOpenNewProductModal={() => {
                setEditingProduct(null);
                setProductModalOpen(true);
              }}
              onOpenFinanceTab={() => setActiveTab('finance')}
            />
          )}

          {activeTab === 'quotes' && (
            <SavedQuotes
              quotes={quotes}
              activeQuoteId={activeQuote.id}
              boletosCountByQuoteId={boletosCountByQuoteId}
              onOpenQuote={handleOpenSavedQuote}
              onConfirmOrder={(q) => handleConfirmOrder(q, false)}
              onDuplicateQuote={handleDuplicateQuote}
              onDeleteQuote={handleDeleteQuote}
              onChangeStatus={handleChangeQuoteStatus}
              onExportPDF={handleExportPDF}
              onCreateNew={handleNewQuote}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              customers={customers}
              quotes={quotes}
              boletos={boletos}
              onOpenNewCustomer={() => {
                setEditingCustomer(null);
                setCustomerModalOpen(true);
              }}
              onEditCustomer={(customer) => {
                setEditingCustomer(customer);
                setCustomerModalOpen(true);
              }}
              onDeleteCustomer={handleDeleteCustomer}
              onStartQuoteForCustomer={handleStartQuoteForCustomer}
            />
          )}

          {activeTab === 'finance' && (
            <FinanceView
              boletos={boletos}
              customers={customers}
              quotes={quotes}
              onTogglePaid={handleToggleBoletoPaid}
              onUpdateBoleto={handleUpdateBoleto}
              onDeleteBoleto={handleDeleteBoleto}
              onAddManualBoleto={handleAddManualBoleto}
              onOpenQuoteById={handleOpenQuoteById}
            />
          )}

          {activeTab === 'catalog' && (
            <ProductCatalog
              products={products}
              onAddProductToQuote={handleAddCatalogProductToQuote}
              onOpenNewProduct={() => {
                setEditingProduct(null);
                setProductModalOpen(true);
              }}
              onEditProduct={(product) => {
                setEditingProduct(product);
                setProductModalOpen(true);
              }}
              onQuickUpdatePrice={handleQuickUpdatePrice}
              onDeleteProduct={handleDeleteProduct}
            />
          )}

          {activeTab === 'settings' && (
            <CompanySettingsView
              settings={settings}
              productsCount={products.length}
              quotesCount={quotes.length}
              customersCount={customers.length}
              boletosCount={boletos.length}
              onSaveSettings={handleSaveSettings}
              onExportBackup={() => {
                exportBackupJSON(products, quotes, customers, boletos, settings);
                pushToast('Backup JSON exportado.', 'success');
              }}
              onImportBackup={handleImportBackup}
              onRestorePaliferCatalog={handleRestorePaliferCatalog}
            />
          )}
        </main>
      </div>

      {/* New / Edit Product Modal */}
      <NewProductModal
        isOpen={productModalOpen}
        editingProduct={editingProduct}
        suggestedCode={suggestedCode}
        existingBrands={existingBrands}
        onClose={() => setProductModalOpen(false)}
        onSave={handleSaveProductModal}
      />

      {/* New / Edit Customer Modal */}
      <CustomerModal
        isOpen={customerModalOpen}
        editingCustomer={editingCustomer}
        onClose={() => setCustomerModalOpen(false)}
        onSave={handleSaveCustomerModal}
      />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs font-medium bg-white ${
                toast.tone === 'success'
                  ? 'border-emerald-200 text-slate-800'
                  : toast.tone === 'warning'
                    ? 'border-amber-200 text-slate-800'
                    : 'border-slate-200 text-slate-800'
              }`}
            >
              {toast.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Info
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    toast.tone === 'warning' ? 'text-amber-600' : 'text-[#162C42]'
                  }`}
                />
              )}
              <span className="flex-1 leading-relaxed">{toast.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-slate-400 hover:text-slate-700 p-0.5"
                aria-label="Fechar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
