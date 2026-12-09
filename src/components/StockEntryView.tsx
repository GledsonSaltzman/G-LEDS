import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Product, StockEntry, StockEntrySource } from '../types';
import {
  buildStockImportPreview,
  downloadStockTemplateXlsx,
  ParsedSpreadsheet,
  parseSpreadsheetFile,
  StockColumnMapping,
} from '../utils/excelImport';
import { formatBRL, formatDateBR, normalizeSearch, todayISODate } from '../utils/format';

export interface StockCommitItemInput {
  productId?: string;
  code: string;
  name: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  multiple: string;
}

export interface StockCommitPayload {
  entryDate: string;
  supplier: string;
  invoiceNumber: string;
  source: StockEntrySource;
  fileName?: string;
  notes: string;
  updateCatalogPrice: boolean;
  items: StockCommitItemInput[];
}

interface StockEntryViewProps {
  products: Product[];
  stockEntries: StockEntry[];
  isAdmin: boolean;
  onCommitStockEntry: (payload: StockCommitPayload) => Promise<void>;
  onDeleteStockEntry: (entryId: string) => void;
}

interface ManualDraftRow {
  tempId: string;
  productId?: string;
  code: string;
  name: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  multiple: string;
  previousStock: number;
  isNewProduct: boolean;
}

const MAX_ITEMS_PER_ENTRY = 300;

export function StockEntryView({
  products,
  stockEntries,
  isAdmin,
  onCommitStockEntry,
  onDeleteStockEntry,
}: StockEntryViewProps) {
  const [mode, setMode] = useState<'excel' | 'manual'>('excel');

  // Shared receipt metadata
  const [entryDate, setEntryDate] = useState(todayISODate());
  const [supplier, setSupplier] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [updateCatalogPrice, setUpdateCatalogPrice] = useState(false);

  // Excel import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [parsedSheet, setParsedSheet] = useState<ParsedSpreadsheet | null>(null);
  const [mapping, setMapping] = useState<StockColumnMapping>({
    code: '',
    name: '',
    brand: '',
    quantity: '',
    unitPrice: '',
    multiple: '',
  });
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showAllPreview, setShowAllPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Manual entry state
  const [manualSearch, setManualSearch] = useState('');
  const [manualSelectedProduct, setManualSelectedProduct] = useState<Product | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualBrand, setManualBrand] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [manualPrice, setManualPrice] = useState('');
  const [manualMultiple, setManualMultiple] = useState('1');
  const [manualRows, setManualRows] = useState<ManualDraftRow[]>([]);
  const [manualDropdownOpen, setManualDropdownOpen] = useState(false);

  // History state
  const [historySearch, setHistorySearch] = useState('');
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Top KPIs
  const kpis = useMemo(() => {
    let totalUnitsReceived = 0;
    let totalEntriesCost = 0;
    for (const e of stockEntries) {
      totalUnitsReceived += e.totalQuantity;
      totalEntriesCost += e.totalCost;
    }

    let stockedProductsCount = 0;
    let totalCurrentStockUnits = 0;
    for (const p of products) {
      const qty = p.stock ?? 0;
      if (qty > 0) {
        stockedProductsCount += 1;
        totalCurrentStockUnits += qty;
      }
    }

    return {
      entriesCount: stockEntries.length,
      totalUnitsReceived,
      totalEntriesCost,
      stockedProductsCount,
      totalCurrentStockUnits,
    };
  }, [stockEntries, products]);

  // Excel preview computation
  const previewRows = useMemo(() => {
    if (!parsedSheet) return [];
    return buildStockImportPreview(parsedSheet.rows, mapping, products);
  }, [parsedSheet, mapping, products]);

  const excelSummary = useMemo(() => {
    const validRows = previewRows.filter((r) => r.valid);
    const invalidCount = previewRows.length - validRows.length;
    const matchedCount = validRows.filter((r) => !r.isNewProduct).length;
    const newCount = validRows.filter((r) => r.isNewProduct).length;
    const totalQuantity = validRows.reduce((acc, r) => acc + r.quantity, 0);
    const totalCost = validRows.reduce((acc, r) => acc + r.quantity * r.unitPrice, 0);
    return {
      validRows,
      invalidCount,
      matchedCount,
      newCount,
      totalQuantity,
      totalCost,
    };
  }, [previewRows]);

  const visiblePreviewRows = showAllPreview ? previewRows : previewRows.slice(0, 60);

  // Manual search suggestions
  const manualSuggestions = useMemo(() => {
    const q = normalizeSearch(manualSearch);
    if (!q) return products.slice(0, 8);
    const tokens = q.split(/\s+/).filter(Boolean);
    return products
      .filter((p) => {
        const hay = normalizeSearch(`${p.code} ${p.name} ${p.brand}`);
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 10);
  }, [manualSearch, products]);

  // History filtered list
  const filteredEntries = useMemo(() => {
    const q = normalizeSearch(historySearch);
    if (!q) return stockEntries;
    return stockEntries.filter((e) => {
      const itemText = e.items.map((i) => `${i.code} ${i.name}`).join(' ');
      const hay = normalizeSearch(
        `${e.supplier} ${e.invoiceNumber} ${e.fileName || ''} ${e.sellerName || ''} ${itemText}`
      );
      return hay.includes(q);
    });
  }, [stockEntries, historySearch]);

  const loadExcelFile = async (file: File, sheetName?: string) => {
    setParseError(null);
    try {
      const parsed = await parseSpreadsheetFile(file, sheetName);
      setRawFile(file);
      setParsedSheet(parsed);
      setMapping(parsed.suggestedMapping);
      setShowAllPreview(false);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o arquivo. Verifique se é um Excel (.xlsx, .xls) ou CSV válido.'
      );
      setParsedSheet(null);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void loadExcelFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void loadExcelFile(file);
    }
  };

  const handleSheetChange = (sheetName: string) => {
    if (!rawFile) return;
    void loadExcelFile(rawFile, sheetName);
  };

  const handleClearExcel = () => {
    setRawFile(null);
    setParsedSheet(null);
    setParseError(null);
    setShowAllPreview(false);
  };

  const handleConfirmExcelImport = async () => {
    if (!parsedSheet || excelSummary.validRows.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const cappedRows = excelSummary.validRows.slice(0, MAX_ITEMS_PER_ENTRY);
      await onCommitStockEntry({
        entryDate: entryDate || todayISODate(),
        supplier: supplier.trim(),
        invoiceNumber: invoiceNumber.trim(),
        source: 'excel',
        fileName: parsedSheet.fileName,
        notes: notes.trim(),
        updateCatalogPrice,
        items: cappedRows.map((r) => ({
          productId: r.matchedProduct?.id,
          code: r.code,
          name: r.name,
          brand: r.brand,
          quantity: r.quantity,
          unitPrice: r.unitPrice,
          multiple: r.multiple,
        })),
      });
      handleClearExcel();
      setInvoiceNumber('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectManualProduct = (p: Product) => {
    setManualSelectedProduct(p);
    setManualSearch(`${p.code} — ${p.name}`);
    setManualCode(p.code);
    setManualName(p.name);
    setManualBrand(p.brand);
    setManualPrice(p.price > 0 ? p.price.toFixed(2).replace('.', ',') : '');
    setManualMultiple(p.multiple || '1');
    setManualDropdownOpen(false);
  };

  const handleAddManualRow = () => {
    const nameClean = (manualName || manualSearch).trim().toUpperCase();
    const qtyNum = Math.round(Number.parseFloat(manualQty.replace(',', '.')));
    const priceNum = Number.parseFloat(manualPrice.replace(/\./g, '').replace(',', '.')) || 0;

    if (!nameClean || !Number.isFinite(qtyNum) || qtyNum <= 0) return;

    const matched =
      manualSelectedProduct ||
      products.find(
        (p) =>
          (manualCode.trim() && normalizeSearch(p.code) === normalizeSearch(manualCode)) ||
          normalizeSearch(p.name) === normalizeSearch(nameClean)
      );

    const pendingAdded = manualRows
      .filter((r) => (matched ? r.productId === matched.id : normalizeSearch(r.name) === normalizeSearch(nameClean)))
      .reduce((sum, r) => sum + r.quantity, 0);

    const prevStock = (matched?.stock ?? 0) + pendingAdded;

    setManualRows((prev) => [
      ...prev,
      {
        tempId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: matched?.id,
        code: manualCode.trim() || matched?.code || '',
        name: matched?.name || nameClean,
        brand: manualBrand.trim() || matched?.brand || 'Próprio',
        quantity: qtyNum,
        unitPrice: priceNum > 0 ? priceNum : matched?.price || 0,
        multiple: manualMultiple.trim() || matched?.multiple || '1',
        previousStock: prevStock,
        isNewProduct: !matched,
      },
    ]);

    setManualSelectedProduct(null);
    setManualSearch('');
    setManualCode('');
    setManualName('');
    setManualBrand('');
    setManualQty('1');
    setManualPrice('');
    setManualMultiple('1');
  };

  const handleConfirmManualEntry = async () => {
    if (manualRows.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onCommitStockEntry({
        entryDate: entryDate || todayISODate(),
        supplier: supplier.trim(),
        invoiceNumber: invoiceNumber.trim(),
        source: 'manual',
        notes: notes.trim(),
        updateCatalogPrice,
        items: manualRows.slice(0, MAX_ITEMS_PER_ENTRY).map((r) => ({
          productId: r.productId,
          code: r.code,
          name: r.name,
          brand: r.brand,
          quantity: r.quantity,
          unitPrice: r.unitPrice,
          multiple: r.multiple,
        })),
      });
      setManualRows([]);
      setInvoiceNumber('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  const manualTotalQty = manualRows.reduce((s, r) => s + r.quantity, 0);
  const manualTotalCost = manualRows.reduce((s, r) => s + r.quantity * r.unitPrice, 0);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section aria-label="Resumo de estoque" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Entradas Registradas</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#162C42] mt-1">
            {kpis.entriesCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Lotes salvos no banco de dados</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Unidades Recebidas</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-emerald-700 mt-1">
            +{kpis.totalUnitsReceived.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-500 mt-1">Acumulado em todas as entradas</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Valor Total de Entradas</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 mt-1">
            {formatBRL(kpis.totalEntriesCost)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Custo / valor informado nas notas</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Produtos com Estoque</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 mt-1">
            {kpis.stockedProductsCount}{' '}
            <span className="font-sans text-xs font-medium text-slate-500">itens</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {kpis.totalCurrentStockUnits.toLocaleString('pt-BR')} un. disponíveis no catálogo
          </div>
        </div>
      </section>

      {/* Main Intake Card */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {/* Card Header + Mode Switcher */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-bold text-slate-900">
              Entrada de Mercadorias
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Importe planilhas Excel (.xlsx, .xls, .csv) ou lance mercadorias manualmente para somar ao estoque do catálogo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadStockTemplateXlsx}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#162C42] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar Modelo Excel
            </button>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setMode('excel')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'excel'
                    ? 'bg-[#162C42] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Importar Excel
              </button>
              <button
                type="button"
                onClick={() => setMode('manual')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'manual'
                    ? 'bg-[#162C42] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PackagePlus className="w-3.5 h-3.5" />
                Entrada Manual
              </button>
            </div>
          </div>
        </div>

        {/* Receipt Metadata */}
        <div className="p-5 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="stock-date" className="block text-xs font-medium text-slate-700 mb-1">
              Data da Entrada
            </label>
            <input
              id="stock-date"
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#162C42]/20 focus:border-[#162C42]"
            />
          </div>

          <div>
            <label htmlFor="stock-supplier" className="block text-xs font-medium text-slate-700 mb-1">
              Fornecedor
            </label>
            <input
              id="stock-supplier"
              type="text"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Ex.: Palifer / Importadora LED"
              className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#162C42]/20 focus:border-[#162C42]"
            />
          </div>

          <div>
            <label htmlFor="stock-nf" className="block text-xs font-medium text-slate-700 mb-1">
              Nota Fiscal / Pedido
            </label>
            <input
              id="stock-nf"
              type="text"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Ex.: NF 004821"
              className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#162C42]/20 focus:border-[#162C42]"
            />
          </div>

          <div>
            <label htmlFor="stock-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Observações
            </label>
            <input
              id="stock-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Lote, conferente ou galpão"
              className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#162C42]/20 focus:border-[#162C42]"
            />
          </div>
        </div>

        {/* Mode 1: Excel Import */}
        {mode === 'excel' && (
          <div className="p-5 space-y-5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />

            {!parsedSheet ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`border-2 border-dashed rounded-xl p-8 sm:p-10 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-[#162C42] bg-[#162C42]/5'
                    : 'border-slate-300 hover:border-[#162C42]/60 hover:bg-slate-50/70'
                }`}
              >
                <div className="w-12 h-12 mx-auto rounded-xl bg-[#12263A] text-[#F5A623] flex items-center justify-center">
                  <Upload className="w-6 h-6" />
                </div>
                <h2 className="font-display text-base font-bold text-slate-900 mt-4">
                  Arraste sua planilha Excel aqui ou clique para selecionar
                </h2>
                <p className="text-xs text-slate-500 mt-1.5 max-w-lg mx-auto">
                  Aceita arquivos <span className="font-mono font-semibold text-slate-700">.xlsx</span>,{' '}
                  <span className="font-mono font-semibold text-slate-700">.xls</span> e{' '}
                  <span className="font-mono font-semibold text-slate-700">.csv</span>. O sistema identifica automaticamente as colunas de Código, Produto, Fabricante, Quantidade e Preço.
                </p>
                <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#162C42] rounded-lg">
                  <FileSpreadsheet className="w-4 h-4" />
                  Selecionar Arquivo Excel
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Loaded File Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {parsedSheet.fileName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {parsedSheet.rows.length} linhas detectadas · {parsedSheet.headers.length} colunas
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {parsedSheet.sheetNames.length > 1 && (
                      <select
                        value={parsedSheet.activeSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        aria-label="Selecionar aba da planilha"
                        className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#162C42]"
                      >
                        {parsedSheet.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            Aba: {name}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-lg transition-colors"
                    >
                      Trocar Planilha
                    </button>
                    <button
                      type="button"
                      onClick={handleClearExcel}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors"
                      aria-label="Remover planilha"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Column Mapping Controls */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Mapeamento das Colunas da Planilha
                    </h3>
                    <span className="text-xs text-slate-500">
                      Campos obrigatórios: <strong>Produto</strong> (ou Código) e <strong>Quantidade</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                    {(
                      [
                        { key: 'code', label: 'Código / SKU' },
                        { key: 'name', label: 'Produto / Descrição *' },
                        { key: 'brand', label: 'Fabricante / Marca' },
                        { key: 'quantity', label: 'Quantidade *' },
                        { key: 'unitPrice', label: 'Preço Unitário' },
                        { key: 'multiple', label: 'Múltiplo / Emb.' },
                      ] as Array<{ key: keyof StockColumnMapping; label: string }>
                    ).map((field) => (
                      <div key={field.key}>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          {field.label}
                        </label>
                        <select
                          value={mapping[field.key]}
                          onChange={(e) =>
                            setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className={`w-full h-8 px-2 text-xs bg-white border rounded-lg focus:outline-none focus:border-[#162C42] ${
                            (field.key === 'quantity' || field.key === 'name') && !mapping[field.key]
                              ? 'border-amber-400 bg-amber-50/40'
                              : 'border-slate-200'
                          }`}
                        >
                          <option value="">— Não importar —</option>
                          {parsedSheet.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 pt-1 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={updateCatalogPrice}
                      onChange={(e) => setUpdateCatalogPrice(e.target.checked)}
                      className="rounded border-slate-300 text-[#162C42] focus:ring-[#162C42]"
                    />
                    Atualizar também o preço unitário no catálogo quando a planilha informar valor maior que zero
                  </label>
                </div>

                {/* Preview Summary & Warning */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-semibold text-slate-900">
                      {excelSummary.validRows.length} itens válidos
                    </span>
                    <span className="text-sky-700 font-medium">
                      {excelSummary.matchedCount} já no catálogo (soma estoque)
                    </span>
                    <span className="text-emerald-700 font-medium">
                      {excelSummary.newCount} novos produtos
                    </span>
                    {excelSummary.invalidCount > 0 && (
                      <span className="text-rose-700 font-medium">
                        {excelSummary.invalidCount} ignorados (dados incompletos)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span className="font-semibold text-emerald-700">
                      +{excelSummary.totalQuantity.toLocaleString('pt-BR')} un.
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatBRL(excelSummary.totalCost)}
                    </span>
                  </div>
                </div>

                {excelSummary.validRows.length > MAX_ITEMS_PER_ENTRY && (
                  <div className="flex items-start gap-2.5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      Esta planilha possui <strong>{excelSummary.validRows.length}</strong> itens válidos.
                      Cada lote de entrada registra até <strong>{MAX_ITEMS_PER_ENTRY} itens</strong> por vez;
                      os primeiros {MAX_ITEMS_PER_ENTRY} itens serão importados nesta confirmação.
                    </span>
                  </div>
                )}

                {/* Preview Table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto max-h-[380px]">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3 w-14">Lin.</th>
                          <th className="py-2.5 px-3 w-28">Código</th>
                          <th className="py-2.5 px-3">Produto / Fabricante</th>
                          <th className="py-2.5 px-3 w-36">Situação</th>
                          <th className="py-2.5 px-3 text-right w-24">Entrada</th>
                          <th className="py-2.5 px-3 text-right w-32">Saldo Estoque</th>
                          <th className="py-2.5 px-3 text-right w-28">Valor Unit.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {visiblePreviewRows.map((row) => (
                          <tr
                            key={row.rowKey}
                            className={row.valid ? 'hover:bg-slate-50/80' : 'bg-rose-50/40'}
                          >
                            <td className="py-2.5 px-3 font-mono text-slate-400 tabular-nums">
                              {row.excelRowNumber}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-medium text-slate-700">
                              {row.code || 'AUTO'}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-900">{row.name || '—'}</div>
                              <div className="text-[11px] text-slate-500">{row.brand}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              {!row.valid ? (
                                <span className="font-semibold text-rose-700">{row.error}</span>
                              ) : row.isNewProduct ? (
                                <span className="font-semibold text-emerald-700">
                                  Cadastrar novo
                                </span>
                              ) : (
                                <span className="font-semibold text-sky-700">
                                  Atualizar catálogo
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                              {row.valid ? `+${row.quantity}` : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {row.valid ? (
                                <span>
                                  {row.previousStock} →{' '}
                                  <strong className="text-slate-900">{row.newStock}</strong>
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {row.unitPrice > 0 ? formatBRL(row.unitPrice) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {previewRows.length > 60 && (
                    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                      <span>
                        Exibindo {visiblePreviewRows.length} de {previewRows.length} linhas da planilha
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAllPreview((v) => !v)}
                        className="font-semibold text-[#162C42] hover:underline"
                      >
                        {showAllPreview ? 'Mostrar resumo (60)' : 'Exibir todas as linhas'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Confirm Excel Import Footer */}
                <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleClearExcel}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={excelSummary.validRows.length === 0 || submitting}
                    onClick={() => void handleConfirmExcelImport()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#F5A623]" />
                    )}
                    {submitting
                      ? 'Salvando no banco...'
                      : `Confirmar Entrada (${Math.min(excelSummary.validRows.length, MAX_ITEMS_PER_ENTRY)} itens)`}
                  </button>
                </div>
              </div>
            )}

            {parseError && (
              <div className="flex items-start gap-2.5 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{parseError}</span>
              </div>
            )}
          </div>
        )}

        {/* Mode 2: Manual Quick Entry */}
        {mode === 'manual' && (
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5 relative">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Buscar Produto no Catálogo (ou digitar nome novo) *
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={manualSearch}
                    onFocus={() => setManualDropdownOpen(true)}
                    onBlur={() => window.setTimeout(() => setManualDropdownOpen(false), 180)}
                    onChange={(e) => {
                      setManualSearch(e.target.value);
                      setManualName(e.target.value);
                      setManualSelectedProduct(null);
                      setManualDropdownOpen(true);
                    }}
                    placeholder="Digite código, nome ou fabricante..."
                    className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#162C42]/20 focus:border-[#162C42]"
                  />
                </div>

                {manualDropdownOpen && manualSuggestions.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100">
                    {manualSuggestions.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onMouseDown={() => handleSelectManualProduct(p)}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">{p.name}</div>
                          <div className="text-[11px] text-slate-500">
                            <span className="font-mono">{p.code}</span> · {p.brand} · Estoque:{' '}
                            <strong className="font-mono">{p.stock ?? 0}</strong>
                          </div>
                        </div>
                        <span className="font-mono font-semibold text-slate-700 shrink-0">
                          {formatBRL(p.price)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Código</label>
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Opcional"
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#162C42]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Qtd. Entrada *
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#162C42]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Valor Unit. (R$)
                </label>
                <input
                  type="text"
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                  placeholder="0,00"
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#162C42]"
                />
              </div>

              <div className="md:col-span-1">
                <button
                  type="button"
                  onClick={handleAddManualRow}
                  className="w-full h-9 inline-flex items-center justify-center gap-1 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors"
                  title="Adicionar item à lista de entrada"
                >
                  <Plus className="w-4 h-4" />
                  <span className="md:hidden">Adicionar</span>
                </button>
              </div>
            </div>

            {manualRows.length > 0 ? (
              <div className="space-y-4">
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3 w-28">Código</th>
                          <th className="py-2.5 px-3">Produto</th>
                          <th className="py-2.5 px-3 text-right w-24">Entrada</th>
                          <th className="py-2.5 px-3 text-right w-32">Saldo Estoque</th>
                          <th className="py-2.5 px-3 text-right w-28">Valor Unit.</th>
                          <th className="py-2.5 px-3 text-right w-14"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {manualRows.map((row) => (
                          <tr key={row.tempId} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-mono text-slate-700">
                              {row.code || 'AUTO'}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-900">{row.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {row.brand} ·{' '}
                                {row.isNewProduct ? (
                                  <span className="text-emerald-700 font-medium">Novo produto</span>
                                ) : (
                                  <span className="text-sky-700 font-medium">Catálogo</span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                              +{row.quantity}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {row.previousStock} →{' '}
                              <strong className="text-slate-900">
                                {row.previousStock + row.quantity}
                              </strong>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {formatBRL(row.unitPrice)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setManualRows((prev) =>
                                    prev.filter((x) => x.tempId !== row.tempId)
                                  )
                                }
                                className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors"
                                aria-label="Remover item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={updateCatalogPrice}
                      onChange={(e) => setUpdateCatalogPrice(e.target.checked)}
                      className="rounded border-slate-300 text-[#162C42] focus:ring-[#162C42]"
                    />
                    Atualizar preço unitário no catálogo
                  </label>

                  <div className="flex items-center gap-4">
                    <div className="text-xs font-mono tabular-nums text-slate-700">
                      Total: <strong className="text-emerald-700">+{manualTotalQty} un.</strong> ·{' '}
                      <strong className="text-slate-900">{formatBRL(manualTotalCost)}</strong>
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleConfirmManualEntry()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] disabled:opacity-40 rounded-lg transition-colors"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#F5A623]" />
                      )}
                      {submitting ? 'Registrando...' : 'Registrar Entrada'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-8 border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                Selecione um produto acima, informe a quantidade e clique em <strong>+</strong> para montar a entrada manual.
              </div>
            )}
          </div>
        )}
      </section>

      {/* Goods Intake History */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Histórico de Entradas de Mercadorias
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Todas as entradas importadas por Excel ou lançadas manualmente salvas na nuvem
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Buscar fornecedor, NF ou produto..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#162C42]"
            />
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-800">
              {stockEntries.length === 0
                ? 'Nenhuma entrada de mercadoria registrada ainda'
                : 'Nenhuma entrada encontrada para essa busca'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Importe sua primeira planilha Excel acima ou baixe o modelo pronto para testar.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredEntries.map((entry) => {
              const isExpanded = expandedEntryId === entry.id;
              return (
                <div key={entry.id} className="bg-white">
                  <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <button
                      type="button"
                      onClick={() => setExpandedEntryId(isExpanded ? null : entry.id)}
                      className="flex-1 min-w-[240px] text-left flex items-start gap-3"
                    >
                      <div className="mt-0.5 text-slate-400">
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold text-slate-900">
                            {entry.supplier || 'Fornecedor não informado'}
                          </span>
                          {entry.invoiceNumber && (
                            <span className="font-mono text-xs font-semibold text-[#162C42]">
                              · {entry.invoiceNumber}
                            </span>
                          )}
                          <span className="text-xs font-medium text-slate-500">
                            · {entry.source === 'excel' ? 'Planilha Excel' : 'Manual'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span className="font-mono">{formatDateBR(entry.entryDate)}</span>
                          <span>·</span>
                          <span>
                            {entry.totalItems} {entry.totalItems === 1 ? 'item' : 'itens'}
                          </span>
                          {entry.fileName && (
                            <>
                              <span>·</span>
                              <span className="truncate max-w-[220px]">{entry.fileName}</span>
                            </>
                          )}
                          {isAdmin && entry.sellerName && (
                            <>
                              <span>·</span>
                              <span>Por {entry.sellerName}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-bold text-emerald-700">
                          +{entry.totalQuantity.toLocaleString('pt-BR')} un.
                        </div>
                        <div className="text-xs font-semibold text-slate-900">
                          {formatBRL(entry.totalCost)}
                        </div>
                      </div>

                      {confirmDeleteId === entry.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteStockEntry(entry.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                          title="Excluir registro do histórico"
                          aria-label="Excluir registro do histórico"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-5 pb-4 pt-1 bg-slate-50/50 border-t border-slate-100">
                      {entry.notes && (
                        <p className="text-xs text-slate-600 mb-3">
                          <strong>Obs.:</strong> {entry.notes}
                        </p>
                      )}
                      <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="py-2 px-3 w-28">Código</th>
                              <th className="py-2 px-3">Produto</th>
                              <th className="py-2 px-3 w-28">Fabricante</th>
                              <th className="py-2 px-3 text-right w-24">Qtd.</th>
                              <th className="py-2 px-3 text-right w-28">Saldo</th>
                              <th className="py-2 px-3 text-right w-28">Unitário</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {entry.items.map((item, idx) => (
                              <tr key={`${entry.id}-${item.productId}-${idx}`}>
                                <td className="py-2 px-3 font-mono text-slate-600">
                                  {item.code || '—'}
                                </td>
                                <td className="py-2 px-3 font-medium text-slate-900">
                                  {item.name}
                                </td>
                                <td className="py-2 px-3 text-slate-500">{item.brand}</td>
                                <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                                  +{item.quantity}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-slate-600 tabular-nums">
                                  {item.previousStock} → {item.newStock}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-slate-700 tabular-nums">
                                  {formatBRL(item.unitPrice)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
