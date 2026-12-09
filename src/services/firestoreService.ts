import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  BoletoEntry,
  CompanySettings,
  Customer,
  Product,
  Quote,
  SellerProfile,
  SellerRole,
  StockEntry,
} from '../types';
import { todayISODate } from '../utils/format';

// =============================================================================
// Defensive Payload Helpers (Synchronized with firebase-blueprint.json)
// =============================================================================
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function sanitizeDocId(raw: string, prefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  if (cleaned.length > 0 && ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  const str = typeof value === 'string' ? value.trim() : fallback;
  return str.slice(0, maxLen);
}

function clampNumber(value: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeOptionalId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  return value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function isBootstrappedAdminEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
}

// =============================================================================
// Sellers & Admin Resolution
// =============================================================================
export async function ensureSellerProfile(
  user: User,
  overrides?: { name?: string; phone?: string }
): Promise<{ profile: SellerProfile; isAdmin: boolean }> {
  const uid = sanitizeDocId(user.uid, 'seller');
  const sellerPath = `sellers/${uid}`;
  const sellerRef = doc(db, 'sellers', uid);
  const email = clampString(user.email || '', 160);
  const bootstrappedAdmin = isBootstrappedAdminEmail(email);

  let isAdmin = bootstrappedAdmin;
  if (!isAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      if (adminSnap.exists()) {
        isAdmin = true;
      }
    } catch {
      // Non-admin or lookup unavailable; keep false
    }
  }

  try {
    const snap = await getDoc(sellerRef);
    if (snap.exists()) {
      const data = snap.data();
      const role: SellerRole = isAdmin
        ? 'admin'
        : data.role === 'admin'
          ? 'admin'
          : 'vendedor';
      const profile: SellerProfile = {
        uid,
        name: clampString(data.name, 120, user.displayName || email.split('@')[0] || 'Vendedor'),
        email: clampString(data.email, 160, email),
        phone: clampString(data.phone, 40),
        role,
        active: typeof data.active === 'boolean' ? data.active : true,
      };
      return { profile, isAdmin: isAdmin || role === 'admin' };
    }

    const defaultName = clampString(
      overrides?.name || user.displayName || email.split('@')[0] || 'Vendedor',
      120,
      'Vendedor'
    );
    const defaultPhone = clampString(overrides?.phone || '', 40);
    const initialRole: SellerRole = bootstrappedAdmin ? 'admin' : 'vendedor';

    await setDoc(sellerRef, {
      uid,
      name: defaultName,
      email,
      phone: defaultPhone,
      role: initialRole,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (bootstrappedAdmin) {
      try {
        const adminRef = doc(db, 'admins', uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid,
            email,
            createdAt: serverTimestamp(),
          });
        }
      } catch {
        // Bootstrapped admin already passes via email_verified check
      }
    }

    return {
      profile: {
        uid,
        name: defaultName,
        email,
        phone: defaultPhone,
        role: initialRole,
        active: true,
      },
      isAdmin: bootstrappedAdmin,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, sellerPath);
  }
}

export async function updateSellerProfileDoc(
  targetSeller: SellerProfile,
  patch: { name?: string; phone?: string; role?: SellerRole; active?: boolean },
  options: { isAdminActor: boolean; isBootstrappedAdminActor: boolean }
): Promise<void> {
  const path = `sellers/${targetSeller.uid}`;
  const ref = doc(db, 'sellers', targetSeller.uid);

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.name !== undefined) {
    payload.name = clampString(patch.name, 120, targetSeller.name || 'Vendedor');
  }
  if (patch.phone !== undefined) {
    payload.phone = clampString(patch.phone, 40);
  }
  if (options.isAdminActor) {
    if (patch.active !== undefined) {
      payload.active = Boolean(patch.active);
    }
    if (patch.role !== undefined && options.isBootstrappedAdminActor) {
      payload.role = patch.role;
    }
  }

  try {
    await updateDoc(ref, payload);

    if (options.isBootstrappedAdminActor && patch.role !== undefined) {
      const adminRef = doc(db, 'admins', targetSeller.uid);
      if (patch.role === 'admin') {
        await setDoc(adminRef, {
          uid: targetSeller.uid,
          email: clampString(targetSeller.email, 160),
          createdAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(adminRef).catch(() => undefined);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeSellers(
  uid: string,
  isAdmin: boolean,
  onData: (sellers: SellerProfile[]) => void
): () => void {
  const path = 'sellers';
  const q = isAdmin
    ? query(collection(db, path), limit(200))
    : query(collection(db, path), where('uid', '==', uid), limit(1));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SellerProfile[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          name: String(data.name || 'Vendedor'),
          email: String(data.email || ''),
          phone: String(data.phone || ''),
          role: data.role === 'admin' ? 'admin' : 'vendedor',
          active: typeof data.active === 'boolean' ? data.active : true,
        };
      });
      items.sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// =============================================================================
// Quotes
// =============================================================================
function buildQuotePayload(quote: Quote, seller: SellerProfile, isCreate: boolean) {
  const safeId = sanitizeDocId(quote.id, 'quote');
  const nowISO = new Date().toISOString();

  const safeItems = quote.items.slice(0, 120).map((it) => ({
    id: sanitizeDocId(it.id, 'item'),
    productId: sanitizeOptionalId(it.productId),
    code: clampString(it.code, 40),
    name: clampString(it.name, 240, 'PRODUTO'),
    brand: clampString(it.brand, 80),
    quantity: clampNumber(it.quantity, 1, 1000000, 1),
    unitPrice: clampNumber(it.unitPrice, 0, 100000000, 0),
    discountPercent: clampNumber(it.discountPercent, 0, 100, 0),
    multiple: clampString(it.multiple || '1', 30),
  }));

  const safeInstallments = (quote.installmentDays || [])
    .slice(0, 24)
    .map((d) => clampNumber(d, 0, 3650, 30));

  const common = {
    number: clampString(quote.number, 40, 'ORC-001'),
    updatedAtISO: clampString(quote.updatedAt || nowISO, 40, nowISO),
    validUntil: clampString(quote.validUntil, 20),
    orderDate: clampString(quote.orderDate || '', 20),
    status: quote.status === 'aprovado' || quote.status === 'enviado' ? quote.status : 'rascunho',
    customer: {
      customerId: sanitizeOptionalId(quote.customer.customerId),
      name: clampString(quote.customer.name, 160),
      document: clampString(quote.customer.document, 40),
      phone: clampString(quote.customer.phone, 40),
      city: clampString(quote.customer.city, 120),
    },
    items: safeItems,
    discountPercent: clampNumber(quote.discountPercent, 0, 100, 0),
    freightType: quote.freightType === 'FOB' ? 'FOB' : 'CIF',
    freightValue: clampNumber(quote.freightValue, 0, 10000000, 0),
    paymentTerms: clampString(quote.paymentTerms, 200),
    installmentDays: safeInstallments,
    notes: clampString(quote.notes, 2000),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    return {
      ...common,
      id: safeId,
      sellerId: seller.uid,
      sellerName: clampString(seller.name, 120, 'Vendedor'),
      sellerEmail: clampString(seller.email, 160, 'vendedor@gleds.local'),
      createdAtISO: clampString(quote.createdAt || todayISODate(), 40, todayISODate()),
      createdAt: serverTimestamp(),
    };
  }

  return common;
}

export function subscribeQuotes(
  uid: string,
  isAdmin: boolean,
  onData: (quotes: Quote[]) => void
): () => void {
  const path = 'quotes';
  const q = isAdmin
    ? query(collection(db, path), limit(250))
    : query(collection(db, path), where('sellerId', '==', uid), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Quote[] = snapshot.docs.map((d) => {
        const data = d.data();
        const c = (data.customer || {}) as Record<string, unknown>;
        return {
          id: String(data.id || d.id),
          number: String(data.number || ''),
          sellerId: String(data.sellerId || ''),
          sellerName: String(data.sellerName || ''),
          sellerEmail: String(data.sellerEmail || ''),
          createdAt: String(data.createdAtISO || todayISODate()),
          updatedAt: String(data.updatedAtISO || new Date().toISOString()),
          validUntil: String(data.validUntil || ''),
          orderDate: data.orderDate ? String(data.orderDate) : undefined,
          status:
            data.status === 'aprovado' || data.status === 'enviado' ? data.status : 'rascunho',
          customer: {
            customerId: c.customerId ? String(c.customerId) : undefined,
            name: String(c.name || ''),
            document: String(c.document || ''),
            phone: String(c.phone || ''),
            city: String(c.city || ''),
          },
          items: Array.isArray(data.items) ? data.items : [],
          discountPercent: Number(data.discountPercent || 0),
          freightType: data.freightType === 'FOB' ? 'FOB' : 'CIF',
          freightValue: Number(data.freightValue || 0),
          paymentTerms: String(data.paymentTerms || ''),
          installmentDays: Array.isArray(data.installmentDays)
            ? data.installmentDays.map((x: unknown) => Number(x))
            : undefined,
          notes: String(data.notes || ''),
        };
      });
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveQuoteDoc(
  quote: Quote,
  seller: SellerProfile,
  existsInCloud: boolean
): Promise<void> {
  const safeId = sanitizeDocId(quote.id, 'quote');
  const path = `quotes/${safeId}`;
  const ref = doc(db, 'quotes', safeId);

  try {
    if (existsInCloud) {
      await updateDoc(ref, buildQuotePayload({ ...quote, id: safeId }, seller, false));
    } else {
      await setDoc(ref, buildQuotePayload({ ...quote, id: safeId }, seller, true));
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteQuoteDoc(quoteId: string): Promise<void> {
  const safeId = sanitizeDocId(quoteId, 'quote');
  const path = `quotes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'quotes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// Customers
// =============================================================================
function buildCustomerPayload(customer: Customer, seller: SellerProfile, isCreate: boolean) {
  const safeId = sanitizeDocId(customer.id, 'cust');
  const nowISO = new Date().toISOString();

  const common = {
    name: clampString(customer.name, 160, 'Cliente'),
    document: clampString(customer.document, 40),
    phone: clampString(customer.phone, 40),
    email: clampString(customer.email, 160),
    city: clampString(customer.city, 120),
    address: clampString(customer.address, 240),
    defaultPaymentTerms: clampString(customer.defaultPaymentTerms, 200),
    notes: clampString(customer.notes, 1000),
    updatedAtISO: clampString(customer.updatedAt || nowISO, 40, nowISO),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    return {
      ...common,
      id: safeId,
      sellerId: seller.uid,
      sellerName: clampString(seller.name, 120, 'Vendedor'),
      createdAtISO: clampString(customer.createdAt || todayISODate(), 40, todayISODate()),
      createdAt: serverTimestamp(),
    };
  }
  return common;
}

export function subscribeCustomers(
  uid: string,
  isAdmin: boolean,
  onData: (customers: Customer[]) => void
): () => void {
  const path = 'customers';
  const q = isAdmin
    ? query(collection(db, path), limit(300))
    : query(collection(db, path), where('sellerId', '==', uid), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Customer[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          sellerId: String(data.sellerId || ''),
          sellerName: String(data.sellerName || ''),
          name: String(data.name || ''),
          document: String(data.document || ''),
          phone: String(data.phone || ''),
          email: String(data.email || ''),
          city: String(data.city || ''),
          address: String(data.address || ''),
          defaultPaymentTerms: String(data.defaultPaymentTerms || ''),
          notes: String(data.notes || ''),
          createdAt: String(data.createdAtISO || todayISODate()),
          updatedAt: String(data.updatedAtISO || new Date().toISOString()),
        };
      });
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveCustomerDoc(
  customer: Customer,
  seller: SellerProfile,
  existsInCloud: boolean
): Promise<void> {
  const safeId = sanitizeDocId(customer.id, 'cust');
  const path = `customers/${safeId}`;
  const ref = doc(db, 'customers', safeId);

  try {
    if (existsInCloud) {
      await updateDoc(ref, buildCustomerPayload({ ...customer, id: safeId }, seller, false));
    } else {
      await setDoc(ref, buildCustomerPayload({ ...customer, id: safeId }, seller, true));
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteCustomerDoc(customerId: string): Promise<void> {
  const safeId = sanitizeDocId(customerId, 'cust');
  const path = `customers/${safeId}`;
  try {
    await deleteDoc(doc(db, 'customers', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// Boletos (Financial) & Atomic Order Confirmation Batch
// =============================================================================
function buildBoletoCreatePayload(entry: BoletoEntry, seller: SellerProfile) {
  const safeId = sanitizeDocId(entry.id, 'bol');
  return {
    id: safeId,
    sellerId: seller.uid,
    sellerName: clampString(seller.name, 120, 'Vendedor'),
    quoteId: sanitizeOptionalId(entry.quoteId),
    quoteNumber: clampString(entry.quoteNumber, 40),
    customerId: sanitizeOptionalId(entry.customerId),
    customerName: clampString(entry.customerName, 160, 'Cliente'),
    customerDocument: clampString(entry.customerDocument || '', 40),
    customerPhone: clampString(entry.customerPhone || '', 40),
    installmentNumber: clampNumber(entry.installmentNumber, 1, 24, 1),
    installmentTotal: clampNumber(entry.installmentTotal, 1, 24, 1),
    termDays: clampNumber(entry.termDays, 0, 3650, 0),
    issueDate: clampString(entry.issueDate || todayISODate(), 20, todayISODate()),
    dueDate: clampString(entry.dueDate || todayISODate(), 20, todayISODate()),
    amount: clampNumber(entry.amount, 0, 100000000, 0),
    status: entry.status === 'pago' ? 'pago' : 'em_aberto',
    paidAt: clampString(entry.paidAt || '', 20),
    notes: clampString(entry.notes || '', 1000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function subscribeBoletos(
  uid: string,
  isAdmin: boolean,
  onData: (boletos: BoletoEntry[]) => void
): () => void {
  const path = 'boletos';
  const q = isAdmin
    ? query(collection(db, path), limit(400))
    : query(collection(db, path), where('sellerId', '==', uid), limit(400));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: BoletoEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          sellerId: String(data.sellerId || ''),
          sellerName: String(data.sellerName || ''),
          quoteId: data.quoteId ? String(data.quoteId) : undefined,
          quoteNumber: String(data.quoteNumber || ''),
          customerId: data.customerId ? String(data.customerId) : undefined,
          customerName: String(data.customerName || ''),
          customerDocument: data.customerDocument ? String(data.customerDocument) : undefined,
          customerPhone: data.customerPhone ? String(data.customerPhone) : undefined,
          installmentNumber: Number(data.installmentNumber || 1),
          installmentTotal: Number(data.installmentTotal || 1),
          termDays: Number(data.termDays || 0),
          issueDate: String(data.issueDate || todayISODate()),
          dueDate: String(data.dueDate || todayISODate()),
          amount: Number(data.amount || 0),
          status: data.status === 'pago' ? 'pago' : 'em_aberto',
          paidAt: data.paidAt ? String(data.paidAt) : undefined,
          notes: data.notes ? String(data.notes) : undefined,
        };
      });
      list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function confirmOrderAtomicBatch(
  quote: Quote,
  newBoletos: BoletoEntry[],
  oldBoletoIdsToDelete: string[],
  seller: SellerProfile,
  quoteExistsInCloud: boolean
): Promise<void> {
  const safeQuoteId = sanitizeDocId(quote.id, 'quote');
  const batch = writeBatch(db);
  const quoteRef = doc(db, 'quotes', safeQuoteId);

  if (quoteExistsInCloud) {
    batch.update(quoteRef, buildQuotePayload({ ...quote, id: safeQuoteId }, seller, false));
  } else {
    batch.set(quoteRef, buildQuotePayload({ ...quote, id: safeQuoteId }, seller, true));
  }

  for (const oldId of oldBoletoIdsToDelete) {
    batch.delete(doc(db, 'boletos', sanitizeDocId(oldId, 'bol')));
  }

  for (const bol of newBoletos) {
    const safeBolId = sanitizeDocId(bol.id, 'bol');
    batch.set(
      doc(db, 'boletos', safeBolId),
      buildBoletoCreatePayload({ ...bol, id: safeBolId, quoteId: safeQuoteId }, seller)
    );
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `quotes/${safeQuoteId}`);
  }
}

export async function createBoletoDoc(entry: BoletoEntry, seller: SellerProfile): Promise<void> {
  const safeId = sanitizeDocId(entry.id, 'bol');
  const path = `boletos/${safeId}`;
  try {
    await setDoc(doc(db, 'boletos', safeId), buildBoletoCreatePayload({ ...entry, id: safeId }, seller));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBoletoDoc(
  boletoId: string,
  patch: Partial<BoletoEntry>
): Promise<void> {
  const safeId = sanitizeDocId(boletoId, 'bol');
  const path = `boletos/${safeId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.dueDate !== undefined) payload.dueDate = clampString(patch.dueDate, 20, todayISODate());
  if (patch.amount !== undefined) payload.amount = clampNumber(patch.amount, 0, 100000000, 0);
  if (patch.status !== undefined) payload.status = patch.status === 'pago' ? 'pago' : 'em_aberto';
  if (patch.paidAt !== undefined) payload.paidAt = clampString(patch.paidAt || '', 20);
  if (patch.notes !== undefined) payload.notes = clampString(patch.notes || '', 1000);

  try {
    await updateDoc(doc(db, 'boletos', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBoletoDoc(boletoId: string): Promise<void> {
  const safeId = sanitizeDocId(boletoId, 'bol');
  const path = `boletos/${safeId}`;
  try {
    await deleteDoc(doc(db, 'boletos', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// Custom Products, Catalog Price Overrides & Stock Balances
// =============================================================================
export function subscribeCustomProducts(
  _uid: string,
  _isAdmin: boolean,
  onData: (products: Product[]) => void
): () => void {
  const path = 'customProducts';
  const q = query(collection(db, path), limit(1000));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Product[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          sellerId: String(data.sellerId || ''),
          code: String(data.code || ''),
          name: String(data.name || ''),
          brand: String(data.brand || 'Próprio'),
          price: Number(data.price || 0),
          multiple: String(data.multiple || '1'),
          stock: typeof data.stock === 'number' ? Number(data.stock) : undefined,
          source: data.source === 'catalog' ? 'catalog' : 'custom',
          updatedAt: String(data.updatedAtISO || ''),
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function buildCustomProductCommonPayload(product: Product) {
  const nowISO = new Date().toISOString();
  const common: Record<string, unknown> = {
    code: clampString(product.code, 40),
    name: clampString(product.name, 240, 'PRODUTO'),
    brand: clampString(product.brand, 80, 'Próprio'),
    price: clampNumber(product.price, 0, 100000000, 0),
    multiple: clampString(product.multiple, 30, '1'),
    updatedAtISO: clampString(product.updatedAt || nowISO, 40, nowISO),
    updatedAt: serverTimestamp(),
  };
  if (typeof product.stock === 'number' && Number.isFinite(product.stock)) {
    common.stock = clampNumber(product.stock, 0, 10000000, 0);
  }
  return common;
}

export async function saveCustomProductDoc(
  product: Product,
  seller: SellerProfile,
  existsInCloud: boolean
): Promise<void> {
  const safeId = sanitizeDocId(product.id, 'custom');
  const path = `customProducts/${safeId}`;
  const common = buildCustomProductCommonPayload(product);

  try {
    if (existsInCloud) {
      await updateDoc(doc(db, 'customProducts', safeId), common);
    } else {
      await setDoc(doc(db, 'customProducts', safeId), {
        ...common,
        id: safeId,
        sellerId: seller.uid,
        source: product.source === 'catalog' ? 'catalog' : 'custom',
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteCustomProductDoc(productId: string): Promise<void> {
  const safeId = sanitizeDocId(productId, 'custom');
  const path = `customProducts/${safeId}`;
  try {
    await deleteDoc(doc(db, 'customProducts', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// Stock Entries (Goods Intake via Excel or Manual)
// =============================================================================
export function subscribeStockEntries(
  uid: string,
  isAdmin: boolean,
  onData: (entries: StockEntry[]) => void
): () => void {
  const path = 'stockEntries';
  const q = isAdmin
    ? query(collection(db, path), limit(200))
    : query(collection(db, path), where('sellerId', '==', uid), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: StockEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          sellerId: String(data.sellerId || ''),
          sellerName: String(data.sellerName || ''),
          entryDate: String(data.entryDate || todayISODate()),
          supplier: String(data.supplier || ''),
          invoiceNumber: String(data.invoiceNumber || ''),
          source: data.source === 'excel' ? 'excel' : 'manual',
          fileName: data.fileName ? String(data.fileName) : undefined,
          notes: data.notes ? String(data.notes) : undefined,
          totalItems: Number(data.totalItems || 0),
          totalQuantity: Number(data.totalQuantity || 0),
          totalCost: Number(data.totalCost || 0),
          items: Array.isArray(data.items) ? data.items : [],
          createdAt: String(data.createdAtISO || new Date().toISOString()),
        };
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function recordStockEntryBatch(
  entry: StockEntry,
  productUpserts: Array<{ product: Product; existsInCloud: boolean }>,
  seller: SellerProfile
): Promise<void> {
  const safeEntryId = sanitizeDocId(entry.id, 'stock');
  const nowISO = new Date().toISOString();

  const safeItems = entry.items.slice(0, 300).map((it) => ({
    productId: sanitizeDocId(it.productId, 'prod'),
    code: clampString(it.code, 40),
    name: clampString(it.name, 240, 'PRODUTO'),
    brand: clampString(it.brand, 80, 'Próprio'),
    quantity: clampNumber(it.quantity, 1, 1000000, 1),
    unitPrice: clampNumber(it.unitPrice, 0, 100000000, 0),
    previousStock: clampNumber(it.previousStock, 0, 10000000, 0),
    newStock: clampNumber(it.newStock, 0, 10000000, 0),
    isNewProduct: Boolean(it.isNewProduct),
  }));

  const totalItems = Math.max(1, safeItems.length);
  const totalQuantity = clampNumber(
    safeItems.reduce((sum, it) => sum + it.quantity, 0),
    1,
    10000000,
    1
  );
  const totalCost = clampNumber(
    safeItems.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0),
    0,
    1000000000,
    0
  );

  const entryPayload = {
    id: safeEntryId,
    sellerId: seller.uid,
    sellerName: clampString(seller.name, 120, 'Vendedor'),
    entryDate: clampString(entry.entryDate || todayISODate(), 20, todayISODate()),
    supplier: clampString(entry.supplier || '', 160),
    invoiceNumber: clampString(entry.invoiceNumber || '', 60),
    source: entry.source === 'excel' ? 'excel' : 'manual',
    fileName: clampString(entry.fileName || '', 160),
    notes: clampString(entry.notes || '', 1000),
    totalItems,
    totalQuantity,
    totalCost,
    items: safeItems,
    createdAtISO: clampString(entry.createdAt || nowISO, 40, nowISO),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Deduplicate product upserts by sanitized ID (last write wins)
  const deduped = new Map<string, { product: Product; existsInCloud: boolean }>();
  for (const item of productUpserts) {
    const safeProdId = sanitizeDocId(item.product.id, 'custom');
    deduped.set(safeProdId, {
      product: { ...item.product, id: safeProdId },
      existsInCloud: item.existsInCloud,
    });
  }

  const ops = Array.from(deduped.values());
  const CHUNK_SIZE = 380;

  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const slice = ops.slice(i, i + CHUNK_SIZE);
      const isLastChunk = i + CHUNK_SIZE >= ops.length;
      const batch = writeBatch(db);

      for (const { product, existsInCloud } of slice) {
        const ref = doc(db, 'customProducts', product.id);
        const common = buildCustomProductCommonPayload(product);
        if (existsInCloud) {
          batch.update(ref, common);
        } else {
          batch.set(ref, {
            ...common,
            id: product.id,
            sellerId: seller.uid,
            source: product.source === 'catalog' ? 'catalog' : 'custom',
            createdAt: serverTimestamp(),
          });
        }
      }

      if (isLastChunk) {
        batch.set(doc(db, 'stockEntries', safeEntryId), entryPayload);
      }

      await batch.commit();
    }

    if (ops.length === 0) {
      await setDoc(doc(db, 'stockEntries', safeEntryId), entryPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stockEntries/${safeEntryId}`);
  }
}

export async function deleteStockEntryDoc(entryId: string): Promise<void> {
  const safeId = sanitizeDocId(entryId, 'stock');
  const path = `stockEntries/${safeId}`;
  try {
    await deleteDoc(doc(db, 'stockEntries', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// Company Settings (shared doc 'default')
// =============================================================================
export async function loadCompanySettingsDoc(): Promise<Partial<CompanySettings> | null> {
  const path = 'companySettings/default';
  try {
    const snap = await getDoc(doc(db, 'companySettings', 'default'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      companyName: String(data.companyName || 'G-leds'),
      subtitle: String(data.subtitle || ''),
      campaignLabel: String(data.campaignLabel || ''),
      whatsapp: String(data.whatsapp || ''),
      email: String(data.email || ''),
      minOrderValue: Number(data.minOrderValue ?? 1500),
      minBoletoValue: Number(data.minBoletoValue ?? 350),
      defaultFreight: data.defaultFreight === 'FOB' ? 'FOB' : 'CIF',
      defaultPaymentTerms: String(data.defaultPaymentTerms || ''),
      defaultNotes: String(data.defaultNotes || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCompanySettingsDoc(settings: CompanySettings): Promise<void> {
  const path = 'companySettings/default';
  try {
    await setDoc(doc(db, 'companySettings', 'default'), {
      companyName: clampString(settings.companyName, 120, 'G-leds'),
      subtitle: clampString(settings.subtitle, 160),
      campaignLabel: clampString(settings.campaignLabel, 120),
      whatsapp: clampString(settings.whatsapp, 40),
      email: clampString(settings.email, 160),
      minOrderValue: clampNumber(settings.minOrderValue, 0, 10000000, 1500),
      minBoletoValue: clampNumber(settings.minBoletoValue, 0, 10000000, 350),
      defaultFreight: settings.defaultFreight === 'FOB' ? 'FOB' : 'CIF',
      defaultPaymentTerms: clampString(settings.defaultPaymentTerms, 200),
      defaultNotes: clampString(settings.defaultNotes, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
