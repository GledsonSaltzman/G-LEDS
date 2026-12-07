import { useMemo, useState } from 'react';
import {
  FilePlus2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BoletoEntry, Customer, Quote } from '../types';
import { calculateQuoteTotals, formatBRL, normalizeSearch } from '../utils/format';

interface CustomersViewProps {
  customers: Customer[];
  quotes: Quote[];
  boletos: BoletoEntry[];
  onOpenNewCustomer: () => void;
  onEditCustomer: (customer: Customer) => void;
  onDeleteCustomer: (customerId: string) => void;
  onStartQuoteForCustomer: (customer: Customer) => void;
}

export function CustomersView({
  customers,
  quotes,
  boletos,
  onOpenNewCustomer,
  onEditCustomer,
  onDeleteCustomer,
  onStartQuoteForCustomer,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Aggregate metrics per customer
  const customerStats = useMemo(() => {
    const map = new Map<
      string,
      { quotesCount: number; approvedCount: number; totalBought: number; openBoletosValue: number }
    >();

    for (const c of customers) {
      map.set(c.id, { quotesCount: 0, approvedCount: 0, totalBought: 0, openBoletosValue: 0 });
    }

    for (const q of quotes) {
      const matched =
        (q.customer.customerId && map.has(q.customer.customerId) ? q.customer.customerId : null) ||
        customers.find((c) => normalizeSearch(c.name) === normalizeSearch(q.customer.name))?.id;
      if (!matched) continue;
      const entry = map.get(matched)!;
      entry.quotesCount += 1;
      if (q.status === 'aprovado') {
        entry.approvedCount += 1;
        const t = calculateQuoteTotals(q.items, q.discountPercent, q.freightType, q.freightValue);
        entry.totalBought += t.total;
      }
    }

    for (const b of boletos) {
      if (b.status !== 'em_aberto') continue;
      const matched =
        (b.customerId && map.has(b.customerId) ? b.customerId : null) ||
        customers.find((c) => normalizeSearch(c.name) === normalizeSearch(b.customerName))?.id;
      if (!matched) continue;
      map.get(matched)!.openBoletosValue += b.amount;
    }

    return map;
  }, [customers, quotes, boletos]);

  const kpis = useMemo(() => {
    let activeBuyers = 0;
    let totalBoughtAll = 0;
    for (const st of customerStats.values()) {
      if (st.approvedCount > 0) activeBuyers += 1;
      totalBoughtAll += st.totalBought;
    }
    return {
      totalCustomers: customers.length,
      activeBuyers,
      totalBoughtAll,
    };
  }, [customers.length, customerStats]);

  const filtered = useMemo(() => {
    const norm = normalizeSearch(search);
    const list = customers.filter((c) => {
      if (!norm) return true;
      const haystack = normalizeSearch(
        `${c.name} ${c.document} ${c.phone} ${c.city} ${c.email}`
      );
      return haystack.includes(norm);
    });
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [customers, search]);

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Clientes Cadastrados</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 mt-1">
            {kpis.totalCustomers}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Com Pedidos Efetuados</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#162C42] mt-1">
            {kpis.activeBuyers}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Volume em Pedidos Efetuados</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-emerald-700 mt-1">
            {formatBRL(kpis.totalBoughtAll)}
          </div>
        </div>
      </div>

      {/* Header & Search */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Carteira de Clientes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Todo cliente digitado em um orçamento é salvo automaticamente aqui. Edite dados completos ou inicie novos pedidos com um clique.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewCustomer}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo Cliente
          </button>
        </div>

        <div className="relative max-w-xl">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, CNPJ/CPF, telefone, e-mail ou cidade..."
            className="w-full pl-10 pr-9 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/12"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              aria-label="Limpar busca"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </section>

      {/* Customers Table */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-slate-800">
              {customers.length === 0
                ? 'Nenhum cliente cadastrado ainda'
                : 'Nenhum cliente encontrado nesta busca'}
            </p>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {customers.length === 0
                ? 'Assim que você digitar o nome de um cliente na aba Digitar Orçamento, ele será cadastrado automaticamente aqui — ou clique abaixo para cadastrar agora.'
                : 'Limpe o termo de busca ou cadastre um novo cliente.'}
            </p>
            <button
              type="button"
              onClick={onOpenNewCustomer}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              Cadastrar Primeiro Cliente
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-3 min-w-[220px]">Cliente / Razão Social</th>
                  <th className="py-3 px-3 w-40">CNPJ / CPF</th>
                  <th className="py-3 px-3 w-40">Contato</th>
                  <th className="py-3 px-3 w-36">Cidade / UF</th>
                  <th className="py-3 px-3 w-32 text-right">Em Aberto</th>
                  <th className="py-3 px-3 w-32 text-right">Comprado</th>
                  <th className="py-3 pl-3 pr-5 text-right w-52">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((c) => {
                  const st = customerStats.get(c.id) || {
                    quotesCount: 0,
                    approvedCount: 0,
                    totalBought: 0,
                    openBoletosValue: 0,
                  };
                  const isConfirmingDelete = pendingDeleteId === c.id;

                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-semibold text-slate-900 leading-snug">{c.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {c.defaultPaymentTerms ? `Prazo: ${c.defaultPaymentTerms}` : 'Prazo padrão'}
                          {st.quotesCount > 0
                            ? ` · ${st.quotesCount} ${st.quotesCount === 1 ? 'orçamento' : 'orçamentos'}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {c.document || '—'}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                          {c.phone || '—'}
                        </div>
                        {c.email && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                            {c.email}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {c.city || '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className={st.openBoletosValue > 0 ? 'font-semibold text-amber-700' : 'text-slate-400'}>
                          {formatBRL(st.openBoletosValue)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatBRL(st.totalBought)}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteCustomer(c.id);
                                setPendingDeleteId(null);
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors"
                            >
                              Excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(null)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onStartQuoteForCustomer(c)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#162C42] bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-md transition-colors whitespace-nowrap"
                              title="Iniciar novo orçamento para este cliente"
                            >
                              <FilePlus2 className="w-3.5 h-3.5" />
                              Orçar
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditCustomer(c)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                              aria-label={`Editar ${c.name}`}
                              title="Editar dados do cliente"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(c.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                              aria-label={`Excluir ${c.name}`}
                              title="Excluir cliente"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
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
