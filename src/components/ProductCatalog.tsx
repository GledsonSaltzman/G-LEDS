import { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { Product } from '../types';
import {
  formatBRL,
  formatDecimalBR,
  normalizeSearch,
  parseBRNumber,
} from '../utils/format';

interface ProductCatalogProps {
  products: Product[];
  onAddProductToQuote: (product: Product) => void;
  onOpenNewProduct: () => void;
  onOpenStockEntry: () => void;
  onEditProduct: (product: Product) => void;
  onQuickUpdatePrice: (productId: string, newPrice: number) => void;
  onDeleteProduct: (productId: string) => void;
}

const PAGE_SIZE = 50;

export function ProductCatalog({
  products,
  onAddProductToQuote,
  onOpenNewProduct,
  onOpenStockEntry,
  onEditProduct,
  onQuickUpdatePrice,
  onDeleteProduct,
}: ProductCatalogProps) {
  const [search, setSearch] = useState('');
  const [selectedBrand, setSelectedBrand] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState('');

  const brandSummary = useMemo(() => {
    const counts = new Map<string, number>();
    let customCount = 0;
    let inStockCount = 0;
    for (const p of products) {
      counts.set(p.brand, (counts.get(p.brand) || 0) + 1);
      if (p.source === 'custom') customCount += 1;
      if ((p.stock ?? 0) > 0) inStockCount += 1;
    }
    const brands = Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return { brands, customCount, inStockCount };
  }, [products]);

  const filtered = useMemo(() => {
    const norm = normalizeSearch(search);
    const tokens = norm ? norm.split(/\s+/).filter(Boolean) : [];

    return products.filter((p) => {
      if (selectedBrand === 'CUSTOM' && p.source !== 'custom') return false;
      if (selectedBrand === 'IN_STOCK' && (p.stock ?? 0) <= 0) return false;
      if (
        selectedBrand !== 'ALL' &&
        selectedBrand !== 'CUSTOM' &&
        selectedBrand !== 'IN_STOCK' &&
        p.brand !== selectedBrand
      ) {
        return false;
      }
      if (tokens.length === 0) return true;
      const haystack = normalizeSearch(`${p.code} ${p.name} ${p.brand}`);
      return tokens.every((t) => haystack.includes(t));
    });
  }, [products, search, selectedBrand]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const handleSelectBrand = (brandKey: string) => {
    setSelectedBrand(brandKey);
    setPage(1);
  };

  const startInlinePriceEdit = (p: Product) => {
    setEditingPriceId(p.id);
    setEditingPriceValue(formatDecimalBR(p.price));
  };

  const commitInlinePriceEdit = (productId: string) => {
    const parsed = parseBRNumber(editingPriceValue);
    if (parsed > 0) {
      onQuickUpdatePrice(productId, Math.round(parsed * 100) / 100);
    }
    setEditingPriceId(null);
  };

  return (
    <div className="space-y-5">
      {/* Header & Search Controls */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Catálogo de Produtos e Preços
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {products.length} produtos armazenados · {brandSummary.customCount} cadastrados manualmente · Clique no preço para editar rapidamente
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenStockEntry}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#162C42] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Entrada via Excel
            </button>
            <button
              type="button"
              onClick={onOpenNewProduct}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Incluir Novo Produto
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative max-w-xl">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filtrar por código, descrição ou fabricante..."
            className="w-full pl-10 pr-9 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/12"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              aria-label="Limpar busca"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Interactive Manufacturer Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => handleSelectBrand('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              selectedBrand === 'ALL'
                ? 'bg-[#162C42] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
            }`}
          >
            Todos ({products.length})
          </button>
          <button
            type="button"
            onClick={() => handleSelectBrand('IN_STOCK')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              selectedBrand === 'IN_STOCK'
                ? 'bg-[#162C42] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
            }`}
          >
            Com Estoque ({brandSummary.inStockCount})
          </button>
          <button
            type="button"
            onClick={() => handleSelectBrand('CUSTOM')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              selectedBrand === 'CUSTOM'
                ? 'bg-[#162C42] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
            }`}
          >
            Meus Produtos ({brandSummary.customCount})
          </button>
          {brandSummary.brands.map(([brand, count]) => (
            <button
              key={brand}
              type="button"
              onClick={() => handleSelectBrand(brand)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                selectedBrand === brand
                  ? 'bg-[#162C42] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
              }`}
            >
              {brand} ({count})
            </button>
          ))}
        </div>
      </section>

      {/* Catalog Table */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-slate-800">
              Nenhum produto encontrado
            </p>
            <p className="text-sm text-slate-500 mt-1">
              Ajuste o filtro de busca ou cadastre um novo produto no catálogo.
            </p>
            <button
              type="button"
              onClick={onOpenNewProduct}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              Incluir Novo Produto
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 pl-5 pr-3 w-24">Código</th>
                    <th className="py-3 px-3 min-w-[260px]">Produto</th>
                    <th className="py-3 px-3 w-32">Fabricante</th>
                    <th className="py-3 px-3 text-right w-20">Múlt.</th>
                    <th className="py-3 px-3 text-right w-24">Estoque</th>
                    <th className="py-3 px-3 text-right w-36">Preço Unit.</th>
                    <th className="py-3 pl-3 pr-5 text-right w-48">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {pageItems.map((p) => {
                    const isEditingPrice = editingPriceId === p.id;
                    const stockQty = p.stock ?? 0;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 pl-5 pr-3 font-mono text-xs font-semibold text-[#162C42] whitespace-nowrap">
                          {p.code}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900 leading-snug">{p.name}</div>
                          {p.source === 'custom' && (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              Cadastrado manualmente
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {p.brand}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {p.multiple}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <span
                            className={
                              stockQty > 0
                                ? 'font-bold text-emerald-700'
                                : 'text-slate-400'
                            }
                          >
                            {stockQty.toLocaleString('pt-BR')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {isEditingPrice ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoFocus
                                value={editingPriceValue}
                                onChange={(e) => setEditingPriceValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitInlinePriceEdit(p.id);
                                  if (e.key === 'Escape') setEditingPriceId(null);
                                }}
                                className="w-24 px-2 py-1 text-right font-mono text-xs tabular-nums rounded border border-[#162C42] bg-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => commitInlinePriceEdit(p.id)}
                                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                aria-label="Salvar novo preço"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startInlinePriceEdit(p)}
                              title="Clique para editar preço rapidamente"
                              className="font-mono text-sm font-semibold tabular-nums text-slate-900 hover:text-[#162C42] hover:underline underline-offset-4"
                            >
                              {formatBRL(p.price)}
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onAddProductToQuote(p)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#162C42] bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-md transition-colors whitespace-nowrap"
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              + Orçamento
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditProduct(p)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                              aria-label={`Editar ${p.name}`}
                              title="Editar produto"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteProduct(p.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                              aria-label={`Excluir ${p.name}`}
                              title="Excluir do catálogo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                Mostrando{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)}
                </strong>{' '}
                de{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {filtered.length}
                </strong>{' '}
                produtos
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Anterior
                </button>
                <span className="font-mono tabular-nums text-slate-700 px-1">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none"
                >
                  Próxima
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
