import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  CheckCircle2,
  FileDown,
  Info,
  Loader2,
  Menu,
  Plus,
  Save,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { BrandLogo } from './components/BrandLogo';
import { CompanySettingsView } from './components/CompanySettingsView';
import { CustomerModal } from './components/CustomerModal';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { FinanceView } from './components/FinanceView';
import { NewProductModal } from './components/NewProductModal';
import { ProductCatalog } from './components/ProductCatalog';
import { QuoteBuilder } from './components/QuoteBuilder';
import { SavedQuotes } from './components/SavedQuotes';
import { SellersView } from './components/SellersView';
import { Sidebar } from './components/Sidebar';
import { StockCommitPayload, StockEntryView } from './components/StockEntryView';
import { auth } from './firebase';
import {
  confirmOrderAtomicBatch,
  createBoletoDoc,
  deleteBoletoDoc,
  deleteCustomerDoc,
  deleteCustomProductDoc,
  deleteQuoteDoc,
  deleteStockEntryDoc,
  ensureSellerProfile,
  isBootstrappedAdminEmail,
  loadCompanySettingsDoc,
  recordStockEntryBatch,
  sanitizeDocId,
  saveCompanySettingsDoc,
  saveCustomerDoc,
  saveCustomProductDoc,
  saveQuoteDoc,
  subscribeBoletos,
  subscribeCustomers,
  subscribeCustomProducts,
  subscribeQuotes,
  subscribeSellers,
  subscribeStockEntries,
  updateBoletoDoc,
  updateSellerProfileDoc,
} from './services/firestoreService';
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
  SellerProfile,
  SellerRole,
  StockEntry,
  StockEntryItem,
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
  saveDraftQuote,
  saveSettings,
} from './utils/storage';

const TAB_BREADCRUMB: Record<ActiveTab, string> = {
  dashboard: 'Início / Dashboard',
  builder: 'Digitar Orçamento',
  quotes: 'Orçamentos Salvos',
  customers: 'Clientes',
  finance: 'Financeiro',
  catalog: 'Catálogo e Preços',
  stock: 'Entrada de Mercadorias',
  sellers: 'Vendedores',
  settings: 'Empresa e Backup',
};

const BASE_CATALOG = getDefaultCatalogProducts();

export default function App() {
  // Authentication & Seller State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [currentSeller, setCurrentSeller] = useState<SellerProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const pendingRegMetaRef = useRef<{ name: string; phone: string } | null>(null);

  // Cloud-Synced Collections
  const [settings, setSettings] = useState<CompanySettings>(() => loadSettings());
  const [sellers, setSellers] = useState<SellerProfile[]>([]);
  const [cloudCustomProducts, setCloudCustomProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [boletos, setBoletos] = useState<BoletoEntry[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [stockEntries, setStockEntries] = useState<StockEntry[]>([]);
  const [cloudLoaded, setCloudLoaded] = useState(false);

  const [activeQuote, setActiveQuote] = useState<Quote>(() => {
    const draft = loadDraftQuote();
    if (draft) return draft;
    return createEmptyQuote([], loadSettings());
  });

  // UI Navigation & Modals
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [quoteSellerFilter, setQuoteSellerFilter] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [migratingLocal, setMigratingLocal] = useState(false);
  const [migrationDismissed, setMigrationDismissed] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Merge base 781-item catalog with Firestore seller custom products & price overrides
  const products = useMemo<Product[]>(() => {
    const overridesById = new Map<string, Product>();
    const customList: Product[] = [];

    for (const item of cloudCustomProducts) {
      if (item.source === 'catalog') {
        overridesById.set(item.id, item);
      } else {
        customList.push(item);
      }
    }

    const mergedBase = BASE_CATALOG.map((baseItem) => {
      const override = overridesById.get(baseItem.id);
      return override ? { ...baseItem, ...override, source: 'catalog' as const } : baseItem;
    });

    return [...customList, ...mergedBase];
  }, [cloudCustomProducts]);

  // Keep draft quote saved locally per browser session (no Firestore write on keystrokes)
  useEffect(() => {
    saveDraftQuote(activeQuote);
  }, [activeQuote]);

  // Listen to Firebase Auth state
  const hydrateSellerProfile = useCallback(async (user: User) => {
    setProfileLoading(true);
    try {
      const result = await ensureSellerProfile(user, pendingRegMetaRef.current || undefined);
      pendingRegMetaRef.current = null;
      setCurrentSeller(result.profile);
      setIsAdmin(result.isAdmin);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user || !user.emailVerified) {
        setCurrentSeller(null);
        setIsAdmin(false);
        setSellers([]);
        setQuotes([]);
        setCustomers([]);
        setBoletos([]);
        setCloudCustomProducts([]);
        setStockEntries([]);
        setCloudLoaded(false);
        return;
      }

      void hydrateSellerProfile(user);
    });
    return unsub;
  }, [hydrateSellerProfile]);

  const handleEmailVerifiedRefresh = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed);
    if (refreshed.emailVerified) {
      await hydrateSellerProfile(refreshed);
    }
  }, [hydrateSellerProfile]);

  const uid = firebaseUser?.emailVerified ? currentSeller?.uid : undefined;
  const sellerActive = Boolean(currentSeller?.active);

  // Attach bounded Firestore live listeners once verified + active
  useEffect(() => {
    if (!authReady || !uid || !sellerActive) return;

    const unsubSellers = subscribeSellers(uid, isAdmin, (list) => {
      setSellers(list);
      const mine = list.find((s) => s.uid === uid);
      if (mine) {
        setCurrentSeller(mine);
      }
    });

    const unsubQuotes = subscribeQuotes(uid, isAdmin, (list) => {
      setQuotes(list);
      setCloudLoaded(true);
    });

    const unsubCustomers = subscribeCustomers(uid, isAdmin, setCustomers);
    const unsubBoletos = subscribeBoletos(uid, isAdmin, setBoletos);
    const unsubProducts = subscribeCustomProducts(uid, isAdmin, setCloudCustomProducts);
    const unsubStockEntries = subscribeStockEntries(uid, isAdmin, setStockEntries);

    void loadCompanySettingsDoc()
      .then((cloudSettings) => {
        if (cloudSettings) {
          setSettings((prev) => {
            const merged = { ...prev, ...cloudSettings };
            saveSettings(merged);
            return merged;
          });
        }
      })
      .catch(() => {
        // Fallback cleanly to default G-leds settings
      });

    return () => {
      unsubSellers();
      unsubQuotes();
      unsubCustomers();
      unsubBoletos();
      unsubProducts();
      unsubStockEntries();
    };
  }, [authReady, uid, isAdmin, sellerActive]);

  // Detect pre-login localStorage data for optional one-time migration
  const localMigrationCount = useMemo(() => {
    if (!cloudLoaded || migrationDismissed || quotes.length > 0 || customers.length > 0) return 0;
    const localQ = loadQuotes();
    const localC = loadCustomers();
    const localB = loadBoletos();
    const localCustomP = loadProducts().filter((p) => p.source === 'custom');
    return localQ.length + localC.length + localB.length + localCustomP.length;
  }, [cloudLoaded, migrationDismissed, quotes.length, customers.length]);

  const handleMigrateLocalData = useCallback(async () => {
    if (!currentSeller) return;
    setMigratingLocal(true);
    try {
      const localQ = loadQuotes();
      const localC = loadCustomers();
      const localB = loadBoletos();
      const localCustomP = loadProducts().filter((p) => p.source === 'custom');

      for (const c of localC) {
        await saveCustomerDoc(c, currentSeller, false);
      }
      for (const p of localCustomP) {
        await saveCustomProductDoc(p, currentSeller, false);
      }
      for (const q of localQ) {
        await saveQuoteDoc(q, currentSeller, false);
      }
      for (const b of localB) {
        await createBoletoDoc(b, currentSeller);
      }

      setMigrationDismissed(true);
      pushToast(
        `Dados locais importados para o banco de dados (${localQ.length} orçamentos, ${localC.length} clientes, ${localB.length} boletos).`,
        'success'
      );
    } catch {
      pushToast('Não foi possível importar todos os dados locais. Tente novamente.', 'warning');
    } finally {
      setMigratingLocal(false);
    }
  }, [currentSeller, pushToast]);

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

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    setActiveTab('dashboard');
  }, []);

  // Auto-register or sync customer to Firestore
  const handleAutoSaveCustomer = useCallback(
    (customerData: QuoteCustomer, options?: { silent?: boolean }): Customer | null => {
      if (!currentSeller) return null;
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
        void saveCustomerDoc(updated, currentSeller, true);
        return updated;
      }

      const created: Customer = {
        id: sanitizeDocId(`cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'cust'),
        sellerId: currentSeller.uid,
        sellerName: currentSeller.name,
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
      void saveCustomerDoc(created, currentSeller, false);
      if (!options?.silent) {
        pushToast(`Cliente salvo no banco: ${created.name}`, 'success');
      }
      return created;
    },
    [currentSeller, customers, settings.defaultPaymentTerms, pushToast]
  );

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
      if (!currentSeller) return;
      const now = new Date().toISOString();
      if (data.id) {
        const existing = customers.find((c) => c.id === data.id);
        if (!existing) return;
        const updated: Customer = { ...existing, ...data, updatedAt: now };
        void saveCustomerDoc(updated, currentSeller, true);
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
        id: sanitizeDocId(`cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'cust'),
        sellerId: currentSeller.uid,
        sellerName: currentSeller.name,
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
      void saveCustomerDoc(created, currentSeller, false);
      pushToast(`Cliente cadastrado no banco: ${created.name}`, 'success');
    },
    [currentSeller, customers, pushToast]
  );

  const handleDeleteCustomer = useCallback(
    (customerId: string) => {
      const target = customers.find((c) => c.id === customerId);
      void deleteCustomerDoc(customerId);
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
        sellerId: currentSeller?.uid,
        sellerName: currentSeller?.name,
        sellerEmail: currentSeller?.email,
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
    [quotes, settings, currentSeller, pushToast]
  );

  // Auto-save new product or price update to Firestore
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
        if (currentSeller) {
          const existsInCloud = cloudCustomProducts.some((p) => p.id === updated.id);
          void saveCustomProductDoc(updated, currentSeller, existsInCloud);
        }
        pushToast(
          `Preço atualizado no catálogo: ${updated.name} — ${formatBRL(updated.price)}`,
          'info'
        );
        return updated;
      }

      const newProduct: Product = {
        id: sanitizeDocId(`custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'custom'),
        sellerId: currentSeller?.uid,
        code: payload.code.trim() || generateNextCustomCode(products),
        name: payload.name.trim().toUpperCase(),
        brand: payload.brand.trim() || 'Próprio',
        price: payload.price,
        multiple: payload.multiple.trim() || '1',
        source: 'custom',
        updatedAt: now,
      };

      if (currentSeller) {
        void saveCustomProductDoc(newProduct, currentSeller, false);
      }
      pushToast(
        `Novo produto salvo no banco: ${newProduct.name} (${formatBRL(newProduct.price)})`,
        'success'
      );
      return newProduct;
    },
    [products, cloudCustomProducts, currentSeller, pushToast]
  );

  const handleSaveProductModal = useCallback(
    (data: {
      id?: string;
      code: string;
      name: string;
      brand: string;
      price: number;
      multiple: string;
      stock?: number;
    }) => {
      if (!currentSeller) return;
      const now = new Date().toISOString();
      if (data.id) {
        const existing = products.find((p) => p.id === data.id);
        const updated: Product = {
          id: data.id,
          code: data.code,
          name: data.name,
          brand: data.brand,
          price: data.price,
          multiple: data.multiple,
          stock: data.stock !== undefined ? data.stock : existing?.stock,
          source: existing?.source || 'custom',
          sellerId: existing?.sellerId || currentSeller.uid,
          updatedAt: now,
        };
        const existsInCloud = cloudCustomProducts.some((p) => p.id === data.id);
        void saveCustomProductDoc(updated, currentSeller, existsInCloud);
        pushToast(`Produto atualizado: ${data.name} (${formatBRL(data.price)})`);
        return;
      }

      const created: Product = {
        id: sanitizeDocId(`custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'custom'),
        sellerId: currentSeller.uid,
        code: data.code,
        name: data.name,
        brand: data.brand,
        price: data.price,
        multiple: data.multiple,
        stock: data.stock,
        source: 'custom',
        updatedAt: now,
      };
      void saveCustomProductDoc(created, currentSeller, false);
      pushToast(`Produto incluído no catálogo: ${created.name} (${formatBRL(created.price)})`);
    },
    [currentSeller, products, cloudCustomProducts, pushToast]
  );

  // Goods Intake / Stock Entry batch commit (Excel or Manual)
  const handleCommitStockEntry = useCallback(
    async (payload: StockCommitPayload) => {
      if (!currentSeller || payload.items.length === 0) return;
      const nowISO = new Date().toISOString();

      const byId = new Map<string, Product>();
      const byCode = new Map<string, Product>();
      const byName = new Map<string, Product>();
      for (const p of products) {
        byId.set(p.id, p);
        const nc = normalizeSearch(p.code);
        if (nc) byCode.set(nc, p);
        const nn = normalizeSearch(p.name);
        if (nn) byName.set(nn, p);
      }

      const cloudIds = new Set(cloudCustomProducts.map((p) => p.id));
      const pendingProducts = new Map<string, { product: Product; existsInCloud: boolean }>();
      const workingCatalog: Product[] = [...products];
      const entryItems: StockEntryItem[] = [];

      for (let i = 0; i < payload.items.length; i += 1) {
        const raw = payload.items[i];
        const qty = Math.max(1, Math.round(raw.quantity));
        const unitPrice = Math.max(0, Math.round(raw.unitPrice * 100) / 100);
        const normCode = normalizeSearch(raw.code);
        const normName = normalizeSearch(raw.name);

        const existing =
          (raw.productId ? byId.get(raw.productId) : undefined) ||
          (normCode ? byCode.get(normCode) : undefined) ||
          (normName ? byName.get(normName) : undefined);

        if (existing) {
          const pending = pendingProducts.get(existing.id);
          const currentProd = pending ? pending.product : existing;
          const prevStock = currentProd.stock ?? 0;
          const nextStock = prevStock + qty;

          const updatedProduct: Product = {
            ...currentProd,
            price:
              payload.updateCatalogPrice && unitPrice > 0
                ? unitPrice
                : currentProd.price,
            stock: nextStock,
            updatedAt: nowISO,
          };

          pendingProducts.set(updatedProduct.id, {
            product: updatedProduct,
            existsInCloud: cloudIds.has(updatedProduct.id),
          });
          byId.set(updatedProduct.id, updatedProduct);

          entryItems.push({
            productId: updatedProduct.id,
            code: updatedProduct.code,
            name: updatedProduct.name,
            brand: updatedProduct.brand,
            quantity: qty,
            unitPrice: unitPrice > 0 ? unitPrice : updatedProduct.price,
            previousStock: prevStock,
            newStock: nextStock,
            isNewProduct: false,
          });
        } else {
          const newCode = raw.code.trim() || generateNextCustomCode(workingCatalog);
          const newId = sanitizeDocId(
            `custom-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
            'custom'
          );
          const createdProduct: Product = {
            id: newId,
            sellerId: currentSeller.uid,
            code: newCode,
            name: raw.name.trim().toUpperCase(),
            brand: raw.brand.trim() || 'Próprio',
            price: unitPrice,
            multiple: raw.multiple.trim() || '1',
            stock: qty,
            source: 'custom',
            updatedAt: nowISO,
          };

          workingCatalog.push(createdProduct);
          byId.set(createdProduct.id, createdProduct);
          if (normalizeSearch(createdProduct.code)) {
            byCode.set(normalizeSearch(createdProduct.code), createdProduct);
          }
          if (normalizeSearch(createdProduct.name)) {
            byName.set(normalizeSearch(createdProduct.name), createdProduct);
          }

          pendingProducts.set(createdProduct.id, {
            product: createdProduct,
            existsInCloud: false,
          });

          entryItems.push({
            productId: createdProduct.id,
            code: createdProduct.code,
            name: createdProduct.name,
            brand: createdProduct.brand,
            quantity: qty,
            unitPrice,
            previousStock: 0,
            newStock: qty,
            isNewProduct: true,
          });
        }
      }

      const totalQuantity = entryItems.reduce((s, it) => s + it.quantity, 0);
      const totalCost = entryItems.reduce((s, it) => s + it.quantity * it.unitPrice, 0);

      const entry: StockEntry = {
        id: sanitizeDocId(`stock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'stock'),
        sellerId: currentSeller.uid,
        sellerName: currentSeller.name,
        entryDate: payload.entryDate || todayISODate(),
        supplier: payload.supplier,
        invoiceNumber: payload.invoiceNumber,
        source: payload.source,
        fileName: payload.fileName,
        notes: payload.notes,
        totalItems: entryItems.length,
        totalQuantity,
        totalCost,
        items: entryItems,
        createdAt: nowISO,
      };

      await recordStockEntryBatch(entry, Array.from(pendingProducts.values()), currentSeller);
      const newProductsCount = entryItems.filter((i) => i.isNewProduct).length;
      pushToast(
        `Entrada registrada no estoque: +${totalQuantity.toLocaleString('pt-BR')} un. em ${entryItems.length} ${
          entryItems.length === 1 ? 'item' : 'itens'
        }${newProductsCount > 0 ? ` (${newProductsCount} novos no catálogo)` : ''}.`,
        'success'
      );
    },
    [currentSeller, products, cloudCustomProducts, pushToast]
  );

  const handleDeleteStockEntry = useCallback(
    (entryId: string) => {
      void deleteStockEntryDoc(entryId);
      pushToast('Registro de entrada removido do histórico.', 'warning');
    },
    [pushToast]
  );

  const handleQuickUpdatePrice = useCallback(
    (productId: string, newPrice: number) => {
      if (!currentSeller) return;
      const target = products.find((p) => p.id === productId);
      if (!target) return;
      const updated: Product = {
        ...target,
        price: newPrice,
        updatedAt: new Date().toISOString(),
      };
      const existsInCloud = cloudCustomProducts.some((p) => p.id === productId);
      void saveCustomProductDoc(updated, currentSeller, existsInCloud);
      pushToast(`Preço de ${target.code} atualizado para ${formatBRL(newPrice)}`, 'info');
    },
    [currentSeller, products, cloudCustomProducts, pushToast]
  );

  const handleDeleteProduct = useCallback(
    (productId: string) => {
      const target = cloudCustomProducts.find((p) => p.id === productId);
      if (!target) {
        pushToast('Itens da tabela base não podem ser removidos; edite o preço se precisar.', 'info');
        return;
      }
      void deleteCustomProductDoc(productId);
      pushToast(`Produto removido do catálogo: ${target.name}`, 'warning');
    },
    [cloudCustomProducts, pushToast]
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
          id: sanitizeDocId(`item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'item'),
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
    if (!currentSeller) return;
    if (activeQuote.items.length === 0) {
      pushToast('Inclua ao menos um item antes de salvar o orçamento.', 'warning');
      return;
    }

    const existingCloud = quotes.find((q) => q.id === activeQuote.id);
    if (existingCloud && existingCloud.status === 'aprovado' && !isAdmin) {
      pushToast(
        'Pedidos já aprovados só podem ser alterados por um administrador. Use "Duplicar" para criar um novo orçamento.',
        'warning'
      );
      return;
    }

    const savedCust = handleAutoSaveCustomer(activeQuote.customer, { silent: true });
    const updatedQuote: Quote = {
      ...activeQuote,
      id: sanitizeDocId(activeQuote.id, 'quote'),
      sellerId: existingCloud?.sellerId || currentSeller.uid,
      sellerName: existingCloud?.sellerName || currentSeller.name,
      sellerEmail: existingCloud?.sellerEmail || currentSeller.email,
      customer: savedCust
        ? { ...activeQuote.customer, customerId: savedCust.id }
        : activeQuote.customer,
      updatedAt: new Date().toISOString(),
    };

    if (!existingCloud) {
      bumpQuoteSequence(updatedQuote.number);
    }
    setActiveQuote(updatedQuote);
    void saveQuoteDoc(updatedQuote, currentSeller, Boolean(existingCloud)).then(() => {
      pushToast(`Orçamento ${updatedQuote.number} salvo no banco de dados.`, 'success');
    });
  }, [activeQuote, currentSeller, quotes, isAdmin, handleAutoSaveCustomer, pushToast]);

  const handleConfirmOrder = useCallback(
    (targetQuote?: Quote, regenerate = false) => {
      if (!currentSeller) return;
      const source = targetQuote || activeQuote;
      if (source.items.length === 0) {
        pushToast('Adicione itens antes de efetuar o pedido.', 'warning');
        return;
      }

      const existingCloud = quotes.find((q) => q.id === source.id);
      if (existingCloud && existingCloud.status === 'aprovado' && !isAdmin && regenerate) {
        pushToast('Somente administradores podem regerar boletos de um pedido já aprovado.', 'warning');
        return;
      }

      const savedCust = handleAutoSaveCustomer(source.customer, { silent: true });
      const orderDate = source.orderDate || todayISODate();
      const safeQuoteId = sanitizeDocId(source.id, 'quote');
      const confirmedQuote: Quote = {
        ...source,
        id: safeQuoteId,
        sellerId: existingCloud?.sellerId || currentSeller.uid,
        sellerName: existingCloud?.sellerName || currentSeller.name,
        sellerEmail: existingCloud?.sellerEmail || currentSeller.email,
        status: 'aprovado',
        orderDate,
        customer: savedCust ? { ...source.customer, customerId: savedCust.id } : source.customer,
        updatedAt: new Date().toISOString(),
      };

      const existingForQuote = boletos.filter((b) => b.quoteId === safeQuoteId);
      if (existingForQuote.length > 0 && !regenerate) {
        pushToast(
          `Pedido ${confirmedQuote.number} já possui ${existingForQuote.length} boletos no Financeiro.`,
          'info'
        );
        return;
      }

      const newBoletos = buildBoletosForQuote(confirmedQuote, settings, orderDate).map((b) => ({
        ...b,
        id: sanitizeDocId(b.id, 'bol'),
        sellerId: currentSeller.uid,
        sellerName: currentSeller.name,
      }));
      const oldIdsToDelete = regenerate ? existingForQuote.map((b) => b.id) : [];

      if (!existingCloud) {
        bumpQuoteSequence(confirmedQuote.number);
      }
      if (activeQuote.id === source.id) {
        setActiveQuote(confirmedQuote);
      }

      void confirmOrderAtomicBatch(
        confirmedQuote,
        newBoletos,
        oldIdsToDelete,
        currentSeller,
        Boolean(existingCloud)
      ).then(() => {
        const datesSummary = newBoletos.map((b) => formatDateBR(b.dueDate)).join(', ');
        pushToast(
          `Pedido ${confirmedQuote.number} efetuado e salvo no banco! ${newBoletos.length} ${
            newBoletos.length === 1 ? 'boleto lançado' : 'boletos lançados'
          } (${datesSummary}).`,
          'success'
        );
      });
    },
    [activeQuote, boletos, currentSeller, isAdmin, quotes, handleAutoSaveCustomer, settings, pushToast]
  );

  const handleNewQuote = useCallback(() => {
    const fresh = createEmptyQuote(quotes, settings);
    setActiveQuote({
      ...fresh,
      sellerId: currentSeller?.uid,
      sellerName: currentSeller?.name,
      sellerEmail: currentSeller?.email,
    });
    setActiveTab('builder');
    pushToast(`Novo orçamento iniciado (${fresh.number}).`, 'info');
  }, [quotes, settings, currentSeller, pushToast]);

  const handleExportPDF = useCallback(
    async (quoteToExport: Quote) => {
      if (quoteToExport.items.length === 0) {
        pushToast('Adicione pelo menos um item para gerar o PDF.', 'warning');
        return;
      }
      const savedCust = handleAutoSaveCustomer(quoteToExport.customer, { silent: true });
      if (currentSeller && !quotes.some((q) => q.id === quoteToExport.id)) {
        const toStore: Quote = {
          ...quoteToExport,
          id: sanitizeDocId(quoteToExport.id, 'quote'),
          sellerId: currentSeller.uid,
          sellerName: currentSeller.name,
          sellerEmail: currentSeller.email,
          customer: savedCust
            ? { ...quoteToExport.customer, customerId: savedCust.id }
            : quoteToExport.customer,
          updatedAt: new Date().toISOString(),
        };
        bumpQuoteSequence(toStore.number);
        void saveQuoteDoc(toStore, currentSeller, false);
      }
      await generateQuotePDF(quoteToExport, settings);
      pushToast(`PDF gerado para o orçamento ${quoteToExport.number}.`, 'success');
    },
    [currentSeller, quotes, settings, handleAutoSaveCustomer, pushToast]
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
      if (!currentSeller) return;
      const nextNum = getNextQuoteNumber(quotes);
      const copy: Quote = {
        ...quote,
        id: sanitizeDocId(`quote-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'quote'),
        number: nextNum,
        sellerId: currentSeller.uid,
        sellerName: currentSeller.name,
        sellerEmail: currentSeller.email,
        createdAt: todayISODate(),
        updatedAt: new Date().toISOString(),
        validUntil: addDaysISODate(7),
        orderDate: undefined,
        status: 'rascunho',
        items: quote.items.map((it) => ({
          ...it,
          id: sanitizeDocId(`item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'item'),
        })),
      };
      bumpQuoteSequence(nextNum);
      void saveQuoteDoc(copy, currentSeller, false);
      setActiveQuote(copy);
      setActiveTab('builder');
      pushToast(`Orçamento duplicado como ${nextNum}.`, 'success');
    },
    [currentSeller, quotes, pushToast]
  );

  const handleDeleteQuote = useCallback(
    (quoteId: string) => {
      const target = quotes.find((q) => q.id === quoteId);
      if (!target) return;
      if (target.status === 'aprovado' && !isAdmin) {
        pushToast('Somente administradores podem excluir pedidos aprovados.', 'warning');
        return;
      }
      void deleteQuoteDoc(quoteId);
      pushToast(`Orçamento ${target.number} excluído.`, 'warning');
    },
    [quotes, isAdmin, pushToast]
  );

  const handleChangeQuoteStatus = useCallback(
    (quoteId: string, status: QuoteStatus) => {
      if (!currentSeller) return;
      const target = quotes.find((q) => q.id === quoteId);
      if (!target) return;
      if (target.status === 'aprovado' && !isAdmin) {
        pushToast('Somente administradores podem alterar status de pedidos aprovados.', 'warning');
        return;
      }
      if (status === 'aprovado' && !boletos.some((b) => b.quoteId === quoteId)) {
        handleConfirmOrder({ ...target, status: 'aprovado' }, false);
        return;
      }
      const updated: Quote = { ...target, status, updatedAt: new Date().toISOString() };
      void saveQuoteDoc(updated, currentSeller, true);
      if (activeQuote.id === quoteId) {
        setActiveQuote(updated);
      }
    },
    [currentSeller, quotes, boletos, isAdmin, activeQuote.id, handleConfirmOrder, pushToast]
  );

  // Finance handlers
  const handleToggleBoletoPaid = useCallback(
    (boletoId: string) => {
      const target = boletos.find((b) => b.id === boletoId);
      if (!target) return;
      if (target.status === 'pago' && !isAdmin) {
        pushToast('Somente administradores podem reabrir um boleto já baixado como pago.', 'warning');
        return;
      }
      const nextStatus = target.status === 'pago' ? 'em_aberto' : 'pago';
      void updateBoletoDoc(boletoId, {
        status: nextStatus,
        paidAt: nextStatus === 'pago' ? todayISODate() : '',
      });
      pushToast(
        nextStatus === 'pago'
          ? `Baixa registrada: ${target.customerName} (${formatBRL(target.amount)}).`
          : `Boleto reaberto: ${target.customerName} (${formatBRL(target.amount)}).`,
        nextStatus === 'pago' ? 'success' : 'info'
      );
    },
    [boletos, isAdmin, pushToast]
  );

  const handleUpdateBoleto = useCallback(
    (boletoId: string, patch: Partial<BoletoEntry>) => {
      const target = boletos.find((b) => b.id === boletoId);
      if (target?.status === 'pago' && !isAdmin) {
        pushToast('Somente administradores podem editar boletos já pagos.', 'warning');
        return;
      }
      void updateBoletoDoc(boletoId, patch);
    },
    [boletos, isAdmin, pushToast]
  );

  const handleDeleteBoleto = useCallback(
    (boletoId: string) => {
      const target = boletos.find((b) => b.id === boletoId);
      if (target?.status === 'pago' && !isAdmin) {
        pushToast('Somente administradores podem excluir boletos já pagos.', 'warning');
        return;
      }
      void deleteBoletoDoc(boletoId);
      pushToast('Boleto removido do Financeiro.', 'warning');
    },
    [boletos, isAdmin, pushToast]
  );

  const handleAddManualBoleto = useCallback(
    (payload: {
      customerName: string;
      quoteNumber: string;
      dueDate: string;
      amount: number;
      notes: string;
    }) => {
      if (!currentSeller) return;
      const savedCust = handleAutoSaveCustomer(
        { name: payload.customerName, document: '', phone: '', city: '' },
        { silent: true }
      );
      const entry: BoletoEntry = {
        id: sanitizeDocId(`bol-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'bol'),
        sellerId: currentSeller.uid,
        sellerName: currentSeller.name,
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
      void createBoletoDoc(entry, currentSeller);
      pushToast(
        `Boleto lançado para ${entry.customerName} · Venc. ${formatDateBR(entry.dueDate)} (${formatBRL(entry.amount)}).`,
        'success'
      );
    },
    [currentSeller, handleAutoSaveCustomer, pushToast]
  );

  // Seller profile & team management handler
  const handleUpdateSeller = useCallback(
    async (
      target: SellerProfile,
      patch: { name?: string; phone?: string; role?: SellerRole; active?: boolean }
    ) => {
      await updateSellerProfileDoc(target, patch, {
        isAdminActor: isAdmin,
        isBootstrappedAdminActor: isBootstrappedAdminEmail(firebaseUser?.email),
      });
      pushToast(`Cadastro de vendedor atualizado: ${patch.name || target.name}`, 'success');
    },
    [isAdmin, firebaseUser?.email, pushToast]
  );

  const handleSaveSettings = useCallback(
    (next: CompanySettings) => {
      setSettings(next);
      saveSettings(next);
      if (isAdmin) {
        void saveCompanySettingsDoc(next);
        pushToast('Configurações da empresa salvas no banco de dados.', 'success');
      } else {
        pushToast(
          'Configurações atualizadas para sua sessão. Apenas administradores alteram o padrão global da empresa.',
          'info'
        );
      }
    },
    [isAdmin, pushToast]
  );

  const handleImportBackup = useCallback(
    (payload: BackupPayload) => {
      if (!currentSeller) return;
      void (async () => {
        const customProds = payload.products.filter((p) => p.source === 'custom');
        for (const p of customProds) {
          await saveCustomProductDoc(p, currentSeller, cloudCustomProducts.some((x) => x.id === p.id));
        }
        if (Array.isArray(payload.customers)) {
          for (const c of payload.customers) {
            await saveCustomerDoc(c, currentSeller, customers.some((x) => x.id === c.id));
          }
        }
        for (const q of payload.quotes) {
          await saveQuoteDoc(q, currentSeller, quotes.some((x) => x.id === q.id));
        }
        if (Array.isArray(payload.boletos)) {
          for (const b of payload.boletos) {
            if (!boletos.some((x) => x.id === b.id)) {
              await createBoletoDoc(b, currentSeller);
            }
          }
        }
        if (payload.settings && isAdmin) {
          const merged = { ...settings, ...payload.settings };
          setSettings(merged);
          await saveCompanySettingsDoc(merged);
        }
        pushToast(
          `Backup importado para o banco de dados: ${payload.quotes.length} orçamentos e ${payload.customers?.length ?? 0} clientes.`,
          'success'
        );
      })();
    },
    [currentSeller, cloudCustomProducts, customers, quotes, boletos, isAdmin, settings, pushToast]
  );

  const handleRestorePaliferCatalog = useCallback(() => {
    const catalogOverrides = cloudCustomProducts.filter((p) => p.source === 'catalog');
    for (const ov of catalogOverrides) {
      void deleteCustomProductDoc(ov.id);
    }
    pushToast(
      `Tabela base 2026 restaurada (${BASE_CATALOG.length} itens). Seus produtos próprios foram mantidos.`,
      'info'
    );
  }, [cloudCustomProducts, pushToast]);

  // =========================================================================
  // Auth Gate
  // =========================================================================
  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4 p-6">
        <BrandLogo size="lg" />
        <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-[#162C42]" />
          Carregando sistema G-leds...
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthScreen
        pendingVerificationUser={null}
        inactiveSellerEmail={null}
        onEmailVerifiedRefresh={handleEmailVerifiedRefresh}
        onPendingRegistrationMeta={(meta) => {
          pendingRegMetaRef.current = meta;
        }}
      />
    );
  }

  if (!firebaseUser.emailVerified) {
    return (
      <AuthScreen
        pendingVerificationUser={firebaseUser}
        inactiveSellerEmail={null}
        onEmailVerifiedRefresh={handleEmailVerifiedRefresh}
        onPendingRegistrationMeta={(meta) => {
          pendingRegMetaRef.current = meta;
        }}
      />
    );
  }

  if (!currentSeller || !currentSeller.active) {
    return (
      <AuthScreen
        pendingVerificationUser={null}
        inactiveSellerEmail={currentSeller?.email || firebaseUser.email || 'sua conta'}
        onEmailVerifiedRefresh={handleEmailVerifiedRefresh}
        onPendingRegistrationMeta={(meta) => {
          pendingRegMetaRef.current = meta;
        }}
      />
    );
  }

  // =========================================================================
  // Authenticated Application Shell
  // =========================================================================
  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab !== 'quotes') setQuoteSellerFilter('all');
          setActiveTab(tab);
        }}
        quotesCount={quotes.length}
        customersCount={customers.length}
        openBoletosCount={openBoletosCount}
        productsCount={products.length}
        customProductsCount={customProductsCount}
        stockEntriesCount={stockEntries.length}
        sellersCount={sellers.length}
        currentSeller={currentSeller}
        isAdmin={isAdmin}
        onSignOut={() => void handleSignOut()}
        settings={settings}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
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
                {activeTab === 'sellers' && !isAdmin ? 'Meu Perfil' : TAB_BREADCRUMB[activeTab]}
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
              currentSeller={currentSeller}
              isAdmin={isAdmin}
              sellersCount={sellers.length}
              localMigrationCount={localMigrationCount}
              migratingLocal={migratingLocal}
              onMigrateLocalData={() => void handleMigrateLocalData()}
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
              sellers={sellers}
              isAdmin={isAdmin}
              initialSellerFilter={quoteSellerFilter}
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
              onOpenStockEntry={() => setActiveTab('stock')}
              onEditProduct={(product) => {
                setEditingProduct(product);
                setProductModalOpen(true);
              }}
              onQuickUpdatePrice={handleQuickUpdatePrice}
              onDeleteProduct={handleDeleteProduct}
            />
          )}

          {activeTab === 'stock' && (
            <StockEntryView
              products={products}
              stockEntries={stockEntries}
              isAdmin={isAdmin}
              onCommitStockEntry={handleCommitStockEntry}
              onDeleteStockEntry={handleDeleteStockEntry}
            />
          )}

          {activeTab === 'sellers' && (
            <SellersView
              currentSeller={currentSeller}
              isAdmin={isAdmin}
              isBootstrappedAdmin={isBootstrappedAdminEmail(firebaseUser.email)}
              sellers={sellers}
              quotes={quotes}
              customers={customers}
              onUpdateSeller={handleUpdateSeller}
              onFilterQuotesBySeller={(sellerId) => {
                setQuoteSellerFilter(sellerId);
                setActiveTab('quotes');
              }}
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
