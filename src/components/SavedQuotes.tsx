import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FileDown,
  FilePlus2,
  FolderOpen,
  Search,
  Trash2,
} from 'lucide-react';
import { Quote, QuoteStatus, SellerProfile } from '../types';
import {
  calculateQuoteTotals,
  formatBRL,
  formatDateBR,
  normalizeSearch,
} from '../utils/format';

interface SavedQuotesProps {
  quotes: Quote[];
  sellers: SellerProfile[];
  isAdmin: boolean;
  initialSellerFilter?: string;
  activeQuoteId: string;
  boletosCountByQuoteId: Map<string, number>;
  onOpenQuote: (quote: Quote) => void;
  onConfirmOrder: (quote: Quote) => void;
  onDuplicateQuote: (quote: Quote) => void;
  onDeleteQuote: (quoteId: string) => void;
  onChangeStatus: (quoteId: string, status: QuoteStatus) => void;
  onExportPDF: (quote: Quote) => void;
  onCreateNew: () => void;
}

const STATUS_LABELS: Record<QuoteStatus, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  aprovado: 'Aprovado',
};

const STATUS_TEXT_CLASS: Record<QuoteStatus, string> = {
  rascunho: 'text-amber-700',
  enviado: 'text-sky-700',
  aprovado: 'text-emerald-700',
};

export function SavedQuotes({
  quotes,
  sellers,
  isAdmin,
  initialSellerFilter = 'all',
  activeQuoteId,
  boletosCountByQuoteId,
  onOpenQuote,
  onConfirmOrder,
  onDuplicateQuote,
  onDeleteQuote,
  onChangeStatus,
  onExportPDF,
  onCreateNew,
}: SavedQuotesProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | QuoteStatus>('all');
  const [sellerFilter, setSellerFilter] = useState<string>(initialSellerFilter);

  useEffect(() => {
    setSellerFilter(initialSellerFilter);
  }, [initialSellerFilter]);

  const filtered = useMemo(() => {
    const norm = normalizeSearch(search);
    return quotes
      .filter((q) => {
        if (statusFilter !== 'all' && q.status !== statusFilter) return false;
        if (isAdmin && sellerFilter !== 'all' && q.sellerId !== sellerFilter) return false;
        if (!norm) return true;
        const haystack = normalizeSearch(
          `${q.number} ${q.customer.name} ${q.customer.city} ${q.customer.document} ${
            q.sellerName || ''
          } ${q.items.map((i) => `${i.code} ${i.name}`).join(' ')}`
        );
        return haystack.includes(norm);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [quotes, search, statusFilter, isAdmin, sellerFilter]);

  const kpis = useMemo(() => {
    let totalValue = 0;
    let approvedValue = 0;
    let approvedCount = 0;

    for (const q of filtered) {
      const t = calculateQuoteTotals(q.items, q.discountPercent, q.freightType, q.freightValue);
      totalValue += t.total;
      if (q.status === 'aprovado') {
        approvedValue += t.total;
        approvedCount += 1;
      }
    }
    return {
      count: filtered.length,
      totalValue,
      approvedCount,
      approvedValue,
    };
  }, [filtered]);

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Orçamentos Salvos</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 mt-1">
            {kpis.count}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Volume Total Orçado</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#162C42] mt-1">
            {formatBRL(kpis.totalValue)}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Aprovados ({kpis.approvedCount})
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums text-emerald-700 mt-1">
            {formatBRL(kpis.approvedValue)}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Histórico de Orçamentos
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Orçamentos sincronizados no banco de dados em nuvem. Abra para editar, duplicar ou
              gerar PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            Novo Orçamento
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por número, cliente, vendedor, cidade ou produto..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
            />
          </div>

          {isAdmin && sellers.length > 0 && (
            <select
              aria-label="Filtrar por vendedor"
              value={sellerFilter}
              onChange={(e) => setSellerFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#162C42]"
            >
              <option value="all">Todos os vendedores ({sellers.length})</option>
              {sellers.map((s) => (
                <option key={s.uid} value={s.uid}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'rascunho', label: 'Rascunho' },
                { id: 'enviado', label: 'Enviado' },
                { id: 'aprovado', label: 'Aprovado' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Quotes Table */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-slate-800">
              {quotes.length === 0
                ? 'Nenhum orçamento salvo no banco ainda'
                : 'Nenhum orçamento encontrado com este filtro'}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              {quotes.length === 0
                ? 'Monte um orçamento na aba "Digitar Orçamento" e clique em Salvar para armazená-lo na nuvem.'
                : 'Limpe os filtros para visualizar todos os orçamentos salvos.'}
            </p>
            {quotes.length === 0 && (
              <button
                type="button"
                onClick={onCreateNew}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors"
              >
                <FilePlus2 className="w-4 h-4" />
                Criar Primeiro Orçamento
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-3 w-36">Número</th>
                  <th className="py-3 px-3 min-w-[200px]">Cliente</th>
                  {isAdmin && <th className="py-3 px-3 w-36">Vendedor</th>}
                  <th className="py-3 px-3 w-28">Emissão</th>
                  <th className="py-3 px-3 w-24 text-right">Itens</th>
                  <th className="py-3 px-3 w-32">Status</th>
                  <th className="py-3 px-3 w-36 text-right">Total</th>
                  <th className="py-3 pl-3 pr-5 text-right w-56">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((q) => {
                  const totals = calculateQuoteTotals(
                    q.items,
                    q.discountPercent,
                    q.freightType,
                    q.freightValue
                  );
                  const isCurrent = q.id === activeQuoteId;
                  const boletosCount = boletosCountByQuoteId.get(q.id) || 0;
                  const lockedForSeller = !isAdmin && q.status === 'aprovado';

                  return (
                    <tr
                      key={q.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isCurrent ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="py-3 pl-5 pr-3 font-mono text-xs font-semibold text-[#162C42] whitespace-nowrap">
                        <div>{q.number}</div>
                        {isCurrent && (
                          <div className="font-sans text-[11px] font-normal text-amber-700">
                            Aberto no editor
                          </div>
                        )}
                        {boletosCount > 0 && (
                          <div className="font-sans text-[11px] font-normal text-emerald-700">
                            {boletosCount}{' '}
                            {boletosCount === 1 ? 'boleto lançado' : 'boletos lançados'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">
                          {q.customer.name.trim() || 'Cliente não informado'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {[q.customer.city, q.customer.phone].filter(Boolean).join(' · ') || '—'}
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                          {q.sellerName || '—'}
                        </td>
                      )}
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateBR(q.createdAt)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {q.items.length} ({totals.totalUnits} un.)
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          aria-label={`Status do orçamento ${q.number}`}
                          value={q.status}
                          disabled={lockedForSeller}
                          onChange={(e) => onChangeStatus(q.id, e.target.value as QuoteStatus)}
                          className={`text-xs font-semibold bg-transparent border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:border-[#162C42] disabled:opacity-60 ${STATUS_TEXT_CLASS[q.status]}`}
                        >
                          {(['rascunho', 'enviado', 'aprovado'] as const).map((st) => (
                            <option key={st} value={st} className="text-slate-900">
                              {STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-sm font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatBRL(totals.total)}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {boletosCount === 0 && q.items.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onConfirmOrder(q)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors"
                              title="Efetuar pedido e lançar boletos no Financeiro"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Efetuar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenQuote(q)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Abrir
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportPDF(q)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-md transition-colors"
                            title="Baixar PDF"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateQuote(q)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                            title="Duplicar orçamento"
                            aria-label={`Duplicar ${q.number}`}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {!lockedForSeller && (
                            <button
                              type="button"
                              onClick={() => onDeleteQuote(q.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                              title="Excluir orçamento"
                              aria-label={`Excluir ${q.number}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
