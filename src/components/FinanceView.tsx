import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BoletoEntry, Customer, Quote } from '../types';
import {
  diffDaysFromToday,
  formatBRL,
  formatDateBR,
  normalizeSearch,
  parseBRNumber,
  todayISODate,
} from '../utils/format';

interface FinanceViewProps {
  boletos: BoletoEntry[];
  customers: Customer[];
  quotes: Quote[];
  onTogglePaid: (boletoId: string) => void;
  onUpdateBoleto: (boletoId: string, patch: Partial<BoletoEntry>) => void;
  onDeleteBoleto: (boletoId: string) => void;
  onAddManualBoleto: (payload: {
    customerName: string;
    quoteNumber: string;
    dueDate: string;
    amount: number;
    notes: string;
  }) => void;
  onOpenQuoteById: (quoteId: string) => void;
}

type FinanceFilter = 'all' | 'em_aberto' | 'vencidos' | 'proximos7' | 'pagos';

export function FinanceView({
  boletos,
  customers,
  quotes,
  onTogglePaid,
  onUpdateBoleto,
  onDeleteBoleto,
  onAddManualBoleto,
  onOpenQuoteById,
}: FinanceViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FinanceFilter>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [showManualForm, setShowManualForm] = useState(false);

  // Manual boleto fields
  const [manualCustomer, setManualCustomer] = useState('');
  const [manualOrderRef, setManualOrderRef] = useState('');
  const [manualDueDate, setManualDueDate] = useState(todayISODate());
  const [manualAmountText, setManualAmountText] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualError, setManualError] = useState('');

  // Available YYYY-MM months from boletos
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const b of boletos) {
      if (b.dueDate && b.dueDate.length >= 7) {
        set.add(b.dueDate.slice(0, 7));
      }
    }
    return Array.from(set).sort();
  }, [boletos]);

  const kpis = useMemo(() => {
    let openTotal = 0;
    let openCount = 0;
    let overdueTotal = 0;
    let overdueCount = 0;
    let next7Total = 0;
    let next7Count = 0;
    let paidTotal = 0;
    let paidCount = 0;

    for (const b of boletos) {
      if (b.status === 'pago') {
        paidTotal += b.amount;
        paidCount += 1;
        continue;
      }
      openTotal += b.amount;
      openCount += 1;
      const diff = diffDaysFromToday(b.dueDate);
      if (diff < 0) {
        overdueTotal += b.amount;
        overdueCount += 1;
      } else if (diff <= 7) {
        next7Total += b.amount;
        next7Count += 1;
      }
    }

    return {
      openTotal,
      openCount,
      overdueTotal,
      overdueCount,
      next7Total,
      next7Count,
      paidTotal,
      paidCount,
    };
  }, [boletos]);

  const filtered = useMemo(() => {
    const norm = normalizeSearch(search);
    return boletos
      .filter((b) => {
        if (monthFilter !== 'all' && !b.dueDate.startsWith(monthFilter)) return false;

        const diff = diffDaysFromToday(b.dueDate);
        if (statusFilter === 'em_aberto' && b.status !== 'em_aberto') return false;
        if (statusFilter === 'pagos' && b.status !== 'pago') return false;
        if (statusFilter === 'vencidos' && !(b.status === 'em_aberto' && diff < 0)) return false;
        if (
          statusFilter === 'proximos7' &&
          !(b.status === 'em_aberto' && diff >= 0 && diff <= 7)
        ) {
          return false;
        }

        if (!norm) return true;
        const haystack = normalizeSearch(
          `${b.customerName} ${b.quoteNumber} ${b.customerDocument || ''} ${b.notes || ''}`
        );
        return haystack.includes(norm);
      })
      .sort((a, b) => {
        // Pending first, then by dueDate ascending
        if (a.status !== b.status) return a.status === 'em_aberto' ? -1 : 1;
        return a.dueDate.localeCompare(b.dueDate) || a.installmentNumber - b.installmentNumber;
      });
  }, [boletos, search, statusFilter, monthFilter]);

  const quoteIdSet = useMemo(() => new Set(quotes.map((q) => q.id)), [quotes]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');
    if (!manualCustomer.trim()) {
      setManualError('Informe o nome do cliente.');
      return;
    }
    const amount = parseBRNumber(manualAmountText);
    if (amount <= 0) {
      setManualError('Informe um valor válido maior que zero.');
      return;
    }
    if (!manualDueDate) {
      setManualError('Informe a data de vencimento.');
      return;
    }
    onAddManualBoleto({
      customerName: manualCustomer.trim(),
      quoteNumber: manualOrderRef.trim() || 'AVULSO',
      dueDate: manualDueDate,
      amount: Math.round(amount * 100) / 100,
      notes: manualNotes.trim(),
    });
    setManualCustomer('');
    setManualOrderRef('');
    setManualAmountText('');
    setManualNotes('');
    setShowManualForm(false);
  };

  const formatMonthLabel = (ym: string) => {
    const [y, m] = ym.split('-');
    const months = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ];
    const idx = Number.parseInt(m, 10) - 1;
    return `${months[idx] || m}/${y}`;
  };

  return (
    <div className="space-y-5">
      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Em Aberto ({kpis.openCount} {kpis.openCount === 1 ? 'boleto' : 'boletos'})
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#162C42] mt-1">
            {formatBRL(kpis.openTotal)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Vencidos ({kpis.overdueCount})
          </div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
              kpis.overdueCount > 0 ? 'text-rose-700' : 'text-slate-400'
            }`}
          >
            {formatBRL(kpis.overdueTotal)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Vencendo em 7 dias ({kpis.next7Count})
          </div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
              kpis.next7Count > 0 ? 'text-amber-700' : 'text-slate-400'
            }`}
          >
            {formatBRL(kpis.next7Total)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Recebidos / Pagos ({kpis.paidCount})
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums text-emerald-700 mt-1">
            {formatBRL(kpis.paidTotal)}
          </div>
        </div>
      </div>

      {/* Controls & Manual Entry */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Agenda Financeira de Boletos
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sempre que um pedido é efetuado (ou aprovado), as parcelas e datas de vencimento são lançadas automaticamente aqui.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowManualForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {showManualForm ? 'Fechar Lançamento' : 'Lançar Boleto Avulso'}
          </button>
        </div>

        {showManualForm && (
          <form
            onSubmit={handleManualSubmit}
            className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-800">
              Novo Lançamento Manual de Boleto
            </div>
            {manualError && (
              <div className="text-xs font-medium text-rose-700">{manualError}</div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Cliente *
                </label>
                <input
                  type="text"
                  list="finance-customer-list"
                  value={manualCustomer}
                  onChange={(e) => setManualCustomer(e.target.value)}
                  placeholder="Nome do cliente"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
                />
                <datalist id="finance-customer-list">
                  {customers.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Referência / Pedido
                </label>
                <input
                  type="text"
                  value={manualOrderRef}
                  onChange={(e) => setManualOrderRef(e.target.value)}
                  placeholder="Ex.: ORC-2026-0001"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Vencimento *
                </label>
                <input
                  type="date"
                  value={manualDueDate}
                  onChange={(e) => setManualDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Valor (R$) *
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={manualAmountText}
                  onChange={(e) => setManualAmountText(e.target.value)}
                  placeholder="350,00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-right rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Observação opcional (ex.: Banco, nº do título)"
                className="flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowManualForm(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap"
                >
                  Salvar Boleto
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por cliente, pedido ou CNPJ..."
              className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                aria-label="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'em_aberto', label: 'Em Aberto' },
                { id: 'vencidos', label: 'Vencidos' },
                { id: 'proximos7', label: 'Próx. 7 dias' },
                { id: 'pagos', label: 'Pagos' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {availableMonths.length > 0 && (
            <select
              aria-label="Filtrar por mês de vencimento"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#162C42]"
            >
              <option value="all">Todos os meses</option>
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {/* Boletos Table */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-slate-800">
              {boletos.length === 0
                ? 'Nenhum boleto lançado no financeiro'
                : 'Nenhum boleto encontrado com os filtros aplicados'}
            </p>
            <p className="text-sm text-slate-500 mt-1 max-w-lg mx-auto">
              {boletos.length === 0
                ? 'Quando você clicar em "Efetuar Pedido" em um orçamento (ou alterar o status para Aprovado), todas as parcelas e vencimentos dos boletos aparecerão aqui automaticamente.'
                : 'Limpe os filtros ou selecione outro mês de vencimento.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-3 w-40">Vencimento</th>
                  <th className="py-3 px-3 w-44">Situação</th>
                  <th className="py-3 px-3 w-36">Pedido / Parcela</th>
                  <th className="py-3 px-3 min-w-[200px]">Cliente</th>
                  <th className="py-3 px-3 text-right w-36">Valor (R$)</th>
                  <th className="py-3 pl-3 pr-5 text-right w-48">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((b) => {
                  const diff = diffDaysFromToday(b.dueDate);
                  const isPaid = b.status === 'pago';
                  const isOverdue = !isPaid && diff < 0;
                  const isDueSoon = !isPaid && diff >= 0 && diff <= 7;

                  let statusText = '';
                  if (isPaid) {
                    statusText = b.paidAt ? `Pago em ${formatDateBR(b.paidAt)}` : 'Pago';
                  } else if (diff < 0) {
                    const late = Math.abs(diff);
                    statusText = `Vencido há ${late} ${late === 1 ? 'dia' : 'dias'}`;
                  } else if (diff === 0) {
                    statusText = 'Vence hoje';
                  } else if (diff <= 7) {
                    statusText = `Vence em ${diff} ${diff === 1 ? 'dia' : 'dias'}`;
                  } else {
                    statusText = `Em aberto (${diff}d)`;
                  }

                  const hasLinkedQuote = Boolean(b.quoteId && quoteIdSet.has(b.quoteId));

                  return (
                    <tr
                      key={b.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isPaid ? 'opacity-75' : ''
                      }`}
                    >
                      <td className="py-2.5 pl-5 pr-3 whitespace-nowrap">
                        <input
                          type="date"
                          aria-label={`Data de vencimento do boleto ${b.quoteNumber} parcela ${b.installmentNumber}`}
                          value={b.dueDate}
                          onChange={(e) => {
                            if (e.target.value) {
                              onUpdateBoleto(b.id, { dueDate: e.target.value });
                            }
                          }}
                          className="px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-200 hover:border-slate-300 focus:border-[#162C42] focus:outline-none bg-white text-slate-900"
                        />
                        <div className="text-[11px] text-slate-400 mt-0.5 pl-0.5">
                          Emissão {formatDateBR(b.issueDate)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            isPaid
                              ? 'text-emerald-700'
                              : isOverdue
                                ? 'text-rose-700'
                                : isDueSoon
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                          }`}
                        >
                          {isPaid ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : isOverdue ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          ) : isDueSoon ? (
                            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          {statusText}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#162C42]">
                          <span>{b.quoteNumber}</span>
                          {hasLinkedQuote && b.quoteId && (
                            <button
                              type="button"
                              onClick={() => onOpenQuoteById(b.quoteId!)}
                              className="text-slate-400 hover:text-[#162C42] transition-colors"
                              title="Abrir pedido original"
                              aria-label={`Abrir pedido ${b.quoteNumber}`}
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                          Parcela {b.installmentNumber}/{b.installmentTotal}
                          {b.termDays > 0 ? ` · ${b.termDays} dias` : ' · À vista'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 leading-snug">
                          {b.customerName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {[b.customerDocument, b.customerPhone, b.notes]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          aria-label={`Valor da parcela ${b.installmentNumber} de ${b.customerName}`}
                          value={b.amount}
                          onChange={(e) =>
                            onUpdateBoleto(b.id, {
                              amount: Math.max(0, Number.parseFloat(e.target.value) || 0),
                            })
                          }
                          className="w-28 px-2 py-1 text-right font-mono text-sm font-semibold tabular-nums rounded-md border border-slate-200 hover:border-slate-300 focus:border-[#162C42] focus:outline-none bg-white text-slate-900"
                        />
                      </td>

                      <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onTogglePaid(b.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                              isPaid
                                ? 'text-slate-700 bg-slate-100 hover:bg-slate-200/80'
                                : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                            }`}
                          >
                            {isPaid ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5" />
                                Reabrir
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Dar Baixa
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteBoleto(b.id)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                            aria-label="Excluir boleto"
                            title="Excluir boleto"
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
        )}
      </section>
    </div>
  );
}
