export type ProductSource = 'catalog' | 'custom';

export type SellerRole = 'vendedor' | 'admin';

export interface SellerProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: SellerRole;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  brand: string;
  price: number;
  multiple: string;
  stock?: number;
  source: ProductSource;
  sellerId?: string;
  updatedAt?: string;
}

export type StockEntrySource = 'excel' | 'manual';

export interface StockEntryItem {
  productId: string;
  code: string;
  name: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  previousStock: number;
  newStock: number;
  isNewProduct: boolean;
}

export interface StockEntry {
  id: string;
  sellerId?: string;
  sellerName?: string;
  entryDate: string;
  supplier: string;
  invoiceNumber: string;
  source: StockEntrySource;
  fileName?: string;
  notes?: string;
  totalItems: number;
  totalQuantity: number;
  totalCost: number;
  items: StockEntryItem[];
  createdAt: string;
}

export interface Customer {
  id: string;
  sellerId?: string;
  sellerName?: string;
  name: string;
  document: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  defaultPaymentTerms: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuoteItem {
  id: string;
  productId?: string;
  code: string;
  name: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  multiple?: string;
}

export type QuoteStatus = 'rascunho' | 'enviado' | 'aprovado';

export interface QuoteCustomer {
  customerId?: string;
  name: string;
  document: string;
  phone: string;
  city: string;
}

export interface Quote {
  id: string;
  number: string;
  sellerId?: string;
  sellerName?: string;
  sellerEmail?: string;
  createdAt: string;
  updatedAt: string;
  validUntil: string;
  orderDate?: string;
  status: QuoteStatus;
  customer: QuoteCustomer;
  items: QuoteItem[];
  discountPercent: number;
  freightType: 'CIF' | 'FOB';
  freightValue: number;
  paymentTerms: string;
  installmentDays?: number[];
  notes: string;
}

export type BoletoStatus = 'em_aberto' | 'pago';

export interface BoletoEntry {
  id: string;
  sellerId?: string;
  sellerName?: string;
  quoteId?: string;
  quoteNumber: string;
  customerId?: string;
  customerName: string;
  customerDocument?: string;
  customerPhone?: string;
  installmentNumber: number;
  installmentTotal: number;
  termDays: number;
  issueDate: string;
  dueDate: string;
  amount: number;
  status: BoletoStatus;
  paidAt?: string;
  notes?: string;
}

export interface CompanySettings {
  companyName: string;
  subtitle: string;
  campaignLabel: string;
  whatsapp: string;
  email: string;
  minOrderValue: number;
  minBoletoValue: number;
  defaultFreight: 'CIF' | 'FOB';
  defaultPaymentTerms: string;
  defaultNotes: string;
}

export type ActiveTab =
  | 'dashboard'
  | 'builder'
  | 'quotes'
  | 'customers'
  | 'finance'
  | 'catalog'
  | 'stock'
  | 'sellers'
  | 'settings';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'info' | 'warning';
}
