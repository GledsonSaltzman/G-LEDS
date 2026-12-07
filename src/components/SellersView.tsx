import { FormEvent, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FolderClock,
  Pencil,
  Save,
  Shield,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { Customer, Quote, SellerProfile, SellerRole } from '../types';
import { calculateQuoteTotals, formatBRL } from '../utils/format';

interface SellersViewProps {
  currentSeller: SellerProfile;
  isAdmin: boolean;
  isBootstrappedAdmin: boolean;
  sellers: SellerProfile[];
  quotes: Quote[];
  customers: Customer[];
  onUpdateSeller: (
    target: SellerProfile,
    patch: { name?: string; phone?: string; role?: SellerRole; active?: boolean }
  ) => Promise<void>;
  onFilterQuotesBySeller: (sellerId: string) => void;
}

export function SellersView({
  currentSeller,
  isAdmin,
  isBootstrappedAdmin,
  sellers,
  quotes,
  customers,
  onUpdateSeller,
  onFilterQuotesBySeller,
}: SellersViewProps) {
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [saving, setSaving] = useState(false);

  const [myName, setMyName] = useState(currentSeller.name);
  const [myPhone, setMyPhone] = useState(currentSeller.phone);
  const [savingSelf, setSavingSelf] = useState(false);

  const statsBySeller = useMemo(() => {
    const map = new Map<
      string,
      { quotesCount: number; approvedCount: number; approvedTotal: number; customersCount: number }
    >();
    const ensure = (uid: string) => {
      if (!map.has(uid)) {
        map.set(uid, { quotesCount: 0, approvedCount: 0, approvedTotal: 0, customersCount: 0 });
      }
      return map.get(uid)!;
    };

    for (const q of quotes) {
      if (!q.sellerId) continue;
      const entry = ensure(q.sellerId);
      entry.quotesCount += 1;
      if (q.status === 'aprovado') {
        const totals = calculateQuoteTotals(
          q.items,
          q.discountPercent,
          q.freightType,
          q.freightValue
        );
        entry.approvedCount += 1;
        entry.approvedTotal += totals.total;
      }
    }

    for (const c of customers) {
      if (!c.sellerId) continue;
      ensure(c.sellerId).customersCount += 1;
    }

    return map;
  }, [quotes, customers]);

  const teamMetrics = useMemo(() => {
    const activeCount = sellers.filter((s) => s.active).length;
    let approvedTotal = 0;
    let approvedCount = 0;
    for (const q of quotes) {
      if (q.status === 'aprovado') {
        const t = calculateQuoteTotals(q.items, q.discountPercent, q.freightType, q.freightValue);
        approvedTotal += t.total;
        approvedCount += 1;
      }
    }
    return {
      totalSellers: sellers.length,
      activeCount,
      totalQuotes: quotes.length,
      approvedCount,
      approvedTotal,
    };
  }, [sellers, quotes]);

  const handleSaveSelf = async (e: FormEvent) => {
    e.preventDefault();
    if (!myName.trim()) return;
    setSavingSelf(true);
    try {
      await onUpdateSeller(currentSeller, {
        name: myName.trim(),
        phone: myPhone.trim(),
      });
    } finally {
      setSavingSelf(false);
    }
  };

  const startEditRow = (seller: SellerProfile) => {
    setEditingUid(seller.uid);
    setEditName(seller.name);
    setEditPhone(seller.phone);
  };

  const saveEditRow = async (seller: SellerProfile) => {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      await onUpdateSeller(seller, { name: editName.trim(), phone: editPhone.trim() });
      setEditingUid(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Personal Seller Profile Card */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Meu Cadastro de Vendedor
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Estes dados identificam os orçamentos e clientes salvos por você no banco de dados.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#162C42] font-mono">
            {isAdmin ? 'Perfil Administrador' : 'Perfil Vendedor'}
          </span>
        </div>

        <form onSubmit={handleSaveSelf} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nome do Vendedor *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              WhatsApp / Telefone
            </label>
            <input
              type="text"
              maxLength={40}
              value={myPhone}
              onChange={(e) => setMyPhone(e.target.value)}
              placeholder="(16) 99999-0000"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Login (E-mail)</div>
              <div className="text-xs font-mono text-slate-800 truncate">{currentSeller.email}</div>
            </div>
            <button
              type="submit"
              disabled={savingSelf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSelf ? 'Salvando...' : 'Salvar Perfil'}
            </button>
          </div>
        </form>
      </section>

      {/* Admin Team Management Section */}
      {isAdmin && (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
              <div className="text-xs font-medium text-slate-500">Vendedores Cadastrados</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 mt-1">
                {teamMetrics.totalSellers}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {teamMetrics.activeCount} ativo(s) no sistema
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
              <div className="text-xs font-medium text-slate-500">Orçamentos no Banco</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-[#162C42] mt-1">
                {teamMetrics.totalQuotes}
              </div>
              <div className="text-xs text-slate-500 mt-1">Somando toda a equipe</div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
              <div className="text-xs font-medium text-slate-500">Pedidos Aprovados</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-emerald-700 mt-1">
                {formatBRL(teamMetrics.approvedTotal)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {teamMetrics.approvedCount} pedido(s) efetuado(s)
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
              <div className="text-xs font-medium text-slate-500">Como adicionar vendedor</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Cada vendedor cria seu próprio usuário e senha na tela de login e já aparece
                automaticamente nesta lista.
              </p>
            </div>
          </section>

          <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Equipe de Vendedores Cadastrados
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Acompanhe o desempenho por vendedor, controle acessos e filtre os orçamentos de
                  cada integrante.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 pl-5 pr-3">Vendedor</th>
                    <th className="py-3 px-3">Contato</th>
                    <th className="py-3 px-3 w-32">Perfil</th>
                    <th className="py-3 px-3 w-24">Status</th>
                    <th className="py-3 px-3 w-28 text-right">Orçamentos</th>
                    <th className="py-3 px-3 w-36 text-right">Aprovados</th>
                    <th className="py-3 pl-3 pr-5 text-right w-52">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {sellers.map((seller) => {
                    const st = statsBySeller.get(seller.uid) || {
                      quotesCount: 0,
                      approvedCount: 0,
                      approvedTotal: 0,
                      customersCount: 0,
                    };
                    const isSelf = seller.uid === currentSeller.uid;
                    const isEditing = editingUid === seller.uid;

                    return (
                      <tr key={seller.uid} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pl-5 pr-3">
                          {isEditing ? (
                            <input
                              type="text"
                              maxLength={120}
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full px-2.5 py-1 text-sm rounded border border-slate-300 bg-white"
                            />
                          ) : (
                            <div>
                              <div className="font-medium text-slate-900">
                                {seller.name}
                                {isSelf && (
                                  <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                                    (você)
                                  </span>
                                )}
                              </div>
                              <div className="text-xs font-mono text-slate-500">{seller.email}</div>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 text-xs text-slate-600">
                          {isEditing ? (
                            <input
                              type="text"
                              maxLength={40}
                              value={editPhone}
                              onChange={(e) => setEditPhone(e.target.value)}
                              placeholder="WhatsApp"
                              className="w-full px-2.5 py-1 text-xs rounded border border-slate-300 bg-white"
                            />
                          ) : (
                            <span>{seller.phone || '—'}</span>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          {isBootstrappedAdmin && !isSelf ? (
                            <select
                              aria-label={`Perfil de ${seller.name}`}
                              value={seller.role}
                              onChange={(e) =>
                                void onUpdateSeller(seller, {
                                  role: e.target.value as SellerRole,
                                })
                              }
                              className="text-xs font-semibold border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-800 focus:outline-none focus:border-[#162C42]"
                            >
                              <option value="vendedor">Vendedor</option>
                              <option value="admin">Administrador</option>
                            </select>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                              {seller.role === 'admin' && (
                                <Shield className="w-3.5 h-3.5 text-[#F5A623]" />
                              )}
                              {seller.role === 'admin' ? 'Administrador' : 'Vendedor'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              seller.active ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {seller.active ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {st.quotesCount}
                          <div className="text-[11px] font-sans text-slate-400">
                            {st.customersCount} cli.
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                          {formatBRL(st.approvedTotal)}
                        </td>

                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void saveEditRow(seller)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#162C42] rounded-md"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Salvar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingUid(null)}
                                  className="p-1 text-slate-500 hover:text-slate-800"
                                  aria-label="Cancelar edição"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onFilterQuotesBySeller(seller.uid)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors"
                                  title="Ver orçamentos deste vendedor"
                                >
                                  <FolderClock className="w-3.5 h-3.5" />
                                  Orçamentos
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditRow(seller)}
                                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                  title="Editar nome e telefone"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {!isSelf && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onUpdateSeller(seller, { active: !seller.active })
                                    }
                                    className={`p-1.5 rounded-md transition-colors ${
                                      seller.active
                                        ? 'text-slate-400 hover:text-rose-700 hover:bg-rose-50'
                                        : 'text-emerald-700 hover:bg-emerald-50'
                                    }`}
                                    title={seller.active ? 'Desativar vendedor' : 'Reativar vendedor'}
                                  >
                                    {seller.active ? (
                                      <UserX className="w-3.5 h-3.5" />
                                    ) : (
                                      <UserCheck className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
