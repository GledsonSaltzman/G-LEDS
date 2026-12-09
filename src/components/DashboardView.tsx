import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  CloudUpload,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  FolderClock,
  FolderOpen,
  Package,
  PackagePlus,
  Plus,
  Settings,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  ActiveTab,
  BoletoEntry,
  CompanySettings,
  Customer,
  Product,
  Quote,
  QuoteStatus,
  SellerProfile,
} from '../types';
import {
  calculateQuoteTotals,
  diffDaysFromToday,
  formatBRL,
  formatDateBR,
} from '../utils/format';
import { BrandLogo } from './BrandLogo';

interface DashboardViewProps {
  settings: CompanySettings;
  currentSeller: SellerProfile;
  isAdmin: boolean;
  sellersCount: number;
  localMigrationCount: number;
  migratingLocal: boolean;
  onMigrateLocalData: () => void;
  activeQuote: Quote;
  quotes: Quote[];
  customers: Customer[];
  boletos: BoletoEntry[];
  products: Product[];
  onNavigate: (tab: ActiveTab) => void;
  onStartNewQuote: () => void;
  onOpenQuote: (quote: Quote) => void;
  onExportPDF: (quote: Quote) => void;
  onToggleBoletoPaid: (boletoId: string) => void;
  onOpenNewCustomer: () => void;
  onOpenNewProduct: () => void;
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

export function DashboardView({
  settings,
  currentSeller,
  isAdmin,
  sellersCount,
  localMigrationCount,
  migratingLocal,
  onMigrateLocalData,
  activeQuote,
  quotes,
  customers,
  boletos,
  products,
  onNavigate,
  onStartNewQuote,
  onOpenQuote,
  onExportPDF,
  onToggleBoletoPaid,
  onOpenNewCustomer,
  onOpenNewProduct,
}: DashboardViewProps) {
  const todayLabel = useMemo(() => {
    const formatted = new Date().toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  }, []);

  const draftTotals = useMemo(
    () =>
      calculateQuoteTotals(
        activeQuote.items,
        activeQuote.discountPercent,
        activeQuote.freightType,
        activeQuote.freightValue
      ),
    [activeQuote]
  );

  const metrics = useMemo(() => {
    let approvedTotal = 0;
    let approvedCount = 0;
    let pendingQuotesCount = 0;

    for (const q of quotes) {
      const t = calculateQuoteTotals(q.items, q.discountPercent, q.freightType, q.freightValue);
      if (q.status === 'aprovado') {
        approvedTotal += t.total;
        approvedCount += 1;
      } else {
        pendingQuotesCount += 1;
      }
    }

    let openTotal = 0;
    let openCount = 0;
    let overdueTotal = 0;
    let overdueCount = 0;
    let next7Count = 0;
    let paidTotal = 0;
    let paidCount = 0;

    for (const b of boletos) {
      if (b.status === 'pago') {
        paidTotal += b.amount;
        paidCount += 1;
      } else {
        openTotal += b.amount;
        openCount += 1;
        const diff = diffDaysFromToday(b.dueDate);
        if (diff < 0) {
          overdueTotal += b.amount;
          overdueCount += 1;
        } else if (diff <= 7) {
          next7Count += 1;
        }
      }
    }

    const customProductsCount = products.filter((p) => p.source === 'custom').length;

    return {
      approvedTotal,
      approvedCount,
      pendingQuotesCount,
      openTotal,
      openCount,
      overdueTotal,
      overdueCount,
      next7Count,
      paidTotal,
      paidCount,
      customProductsCount,
    };
  }, [quotes, boletos, products]);

  const upcomingBoletos = useMemo(
    () =>
      boletos
        .filter((b) => b.status === 'em_aberto')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.installmentNumber - b.installmentNumber)
        .slice(0, 6),
    [boletos]
  );

  const recentQuotes = useMemo(
    () => [...quotes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6),
    [quotes]
  );

  const menuCards: Array<{
    id: ActiveTab;
    title: string;
    description: string;
    metric: string;
    icon: typeof FileSpreadsheet;
  }> = [
    {
      id: 'builder',
      title: 'Digitar Orçamento',
      description:
        activeQuote.items.length > 0
          ? `Continuar ${activeQuote.number} (${activeQuote.items.length} ${
              activeQuote.items.length === 1 ? 'item' : 'itens'
            } · ${formatBRL(draftTotals.total)})`
          : 'Lançar itens, buscar no catálogo e gerar PDF comercial',
      metric: activeQuote.items.length > 0 ? 'Em andamento' : 'Pronto',
      icon: FileSpreadsheet,
    },
    {
      id: 'quotes',
      title: 'Orçamentos Salvos',
      description: isAdmin
        ? 'Consultar histórico de todos os vendedores, aprovar e baixar PDFs'
        : 'Consultar seus orçamentos salvos na nuvem, duplicar e baixar PDFs',
      metric: `${quotes.length} ${quotes.length === 1 ? 'salvo' : 'salvos'}`,
      icon: FolderClock,
    },
    {
      id: 'customers',
      title: 'Clientes',
      description: 'Editar cadastros, consultar CNPJ, contatos e histórico de compras',
      metric: `${customers.length} ${customers.length === 1 ? 'cliente' : 'clientes'}`,
      icon: Users,
    },
    {
      id: 'finance',
      title: 'Financeiro',
      description: 'Controlar datas de vencimento dos boletos, atrasos e baixas',
      metric:
        metrics.overdueCount > 0
          ? `${metrics.overdueCount} vencido(s)`
          : `${metrics.openCount} em aberto`,
      icon: Wallet,
    },
    {
      id: 'catalog',
      title: 'Catálogo e Preços',
      description: 'Pesquisar produtos por fabricante, editar valores e incluir itens',
      metric: `${products.length} itens`,
      icon: Package,
    },
    isAdmin
      ? {
          id: 'sellers',
          title: 'Vendedores',
          description: 'Gerenciar vendedores cadastrados, permissões e volume por vendedor',
          metric: `${sellersCount} ${sellersCount === 1 ? 'vendedor' : 'vendedores'}`,
          icon: UserCheck,
        }
      : {
          id: 'settings',
          title: 'Empresa e Backup',
          description: 'Consultar dados da G-leds para PDF e exportar backup em JSON',
          metric: settings.whatsapp || 'Configurar',
          icon: Settings,
        },
  ];

  return (
    <div className="space-y-6">
      {/* Optional One-Click Local Data Migration Banner */}
      {localMigrationCount > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-amber-950">
            <CloudUpload className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Encontramos <strong>{localMigrationCount} registro(s)</strong> salvos localmente neste
              navegador antes do login. Deseja enviar para a sua conta no banco de dados?
            </span>
          </div>
          <button
            type="button"
            disabled={migratingLocal}
            onClick={onMigrateLocalData}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {migratingLocal ? 'Enviando...' : 'Importar para a Nuvem'}
          </button>
        </section>
      )}

      {/* Executive Welcome & Primary Action */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <BrandLogo size="lg" />
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">
              {todayLabel} · {isAdmin ? 'Visão da Equipe (Admin)' : `Vendedor: ${currentSeller.name}`}
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight mt-0.5 truncate">
              Olá, {currentSeller.name.split(' ')[0]} — {settings.companyName || 'G-leds'}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {settings.subtitle}
              {settings.whatsapp ? ` · WhatsApp ${settings.whatsapp}` : ''}
              {' · '}
              Pedido mínimo {formatBRL(settings.minOrderValue)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {activeQuote.items.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('builder')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap"
            >
              <FolderOpen className="w-4 h-4" />
              Continuar {activeQuote.number}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('stock')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#162C42] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <PackagePlus className="w-4 h-4" />
            Entrada Mercadorias (Excel)
          </button>
          <button
            type="button"
            onClick={onStartNewQuote}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            Novo Orçamento
          </button>
        </div>
      </section>

      {/* 4-Column Live KPI Strip */}
      <section aria-label="Indicadores principais" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Pedidos Efetuados</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#162C42] mt-1">
            {formatBRL(metrics.approvedTotal)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {metrics.approvedCount} {metrics.approvedCount === 1 ? 'pedido aprovado' : 'pedidos aprovados'}
            {metrics.pendingQuotesCount > 0 ? ` · ${metrics.pendingQuotesCount} em negociação` : ''}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Boletos a Receber</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 mt-1">
            {formatBRL(metrics.openTotal)}
          </div>
          <div className="text-xs mt-1.5">
            {metrics.overdueCount > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {metrics.overdueCount} vencido(s) ({formatBRL(metrics.overdueTotal)})
              </span>
            ) : (
              <span className="text-slate-500">
                {metrics.openCount} em aberto
                {metrics.next7Count > 0 ? ` · ${metrics.next7Count} nos próx. 7d` : ''}
              </span>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Recebidos (Pagos)</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-emerald-700 mt-1">
            {formatBRL(metrics.paidTotal)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {metrics.paidCount} {metrics.paidCount === 1 ? 'boleto baixado' : 'boletos baixados'}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Base Cadastrada</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 mt-1">
            {customers.length} <span className="font-sans text-sm font-medium text-slate-500">clientes</span>
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {products.length} produtos no catálogo
            {metrics.customProductsCount > 0 ? ` · ${metrics.customProductsCount} próprios` : ''}
          </div>
        </div>
      </section>

      {/* Main Navigation Menu Grid */}
      <section aria-labelledby="main-menu-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="main-menu-heading" className="font-display text-base font-semibold text-slate-900">
            Menu Principal
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-[#162C42] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors whitespace-nowrap"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              Entrada Excel
            </button>
            <button
              type="button"
              onClick={onOpenNewCustomer}
              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 rounded-md transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Cadastrar Cliente
            </button>
            <button
              type="button"
              onClick={onOpenNewProduct}
              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 rounded-md transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Incluir Produto
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {menuCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="group text-left bg-white rounded-xl border border-slate-200 hover:border-[#162C42]/50 hover:bg-slate-50/40 p-5 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#12263A] text-[#F5A623] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                    {card.metric}
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-slate-900 group-hover:text-[#162C42] transition-colors">
                      {card.title}
                    </h3>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#162C42] group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {card.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2-Column Live Operational Panels */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left: Upcoming Boleto Due Dates */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Próximos Vencimentos (Boletos)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Títulos em aberto ordenados pela data mais próxima
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-semibold text-[#162C42] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Ver Financeiro
            </button>
          </div>

          {upcomingBoletos.length === 0 ? (
            <div className="px-6 py-12 text-center flex-1 flex flex-col items-center justify-center">
              <p className="text-sm font-semibold text-slate-800">
                Nenhum boleto pendente no momento
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Ao efetuar um pedido, as parcelas e vencimentos aparecerão automaticamente aqui.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors"
              >
                Abrir Financeiro
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {upcomingBoletos.map((b) => {
                const diff = diffDaysFromToday(b.dueDate);
                const isOverdue = diff < 0;
                const isSoon = diff >= 0 && diff <= 7;

                return (
                  <div
                    key={b.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {b.customerName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mt-0.5">
                        <span className="font-mono text-slate-500">
                          {b.quoteNumber} · {b.installmentNumber}/{b.installmentTotal}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isOverdue
                              ? 'text-rose-700'
                              : isSoon
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {isOverdue ? (
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                          ) : isSoon ? (
                            <CalendarClock className="w-3 h-3 shrink-0" />
                          ) : (
                            <Clock className="w-3 h-3 shrink-0" />
                          )}
                          {formatDateBR(b.dueDate)}
                          {isOverdue
                            ? ` (vencido há ${Math.abs(diff)}d)`
                            : diff === 0
                              ? ' (hoje)'
                              : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {formatBRL(b.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleBoletoPaid(b.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap"
                        title="Dar baixa como pago"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Baixar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Recent Quotes */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Orçamentos Recentes
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Últimos orçamentos e pedidos salvos no banco de dados
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('quotes')}
              className="text-xs font-semibold text-[#162C42] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Ver Todos
            </button>
          </div>

          {recentQuotes.length === 0 ? (
            <div className="px-6 py-12 text-center flex-1 flex flex-col items-center justify-center">
              <p className="text-sm font-semibold text-slate-800">
                Nenhum orçamento salvo ainda
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Crie seu primeiro orçamento com busca rápida no catálogo de {products.length} itens.
              </p>
              <button
                type="button"
                onClick={onStartNewQuote}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Criar Primeiro Orçamento
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {recentQuotes.map((q) => {
                const t = calculateQuoteTotals(
                  q.items,
                  q.discountPercent,
                  q.freightType,
                  q.freightValue
                );
                return (
                  <div
                    key={q.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {q.customer.name.trim() || 'Cliente não informado'}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs mt-0.5">
                        <span className="font-mono font-semibold text-[#162C42]">
                          {q.number}
                        </span>
                        {isAdmin && q.sellerName && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="text-slate-600 truncate max-w-[120px]">
                              {q.sellerName}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono text-slate-500">
                          {formatDateBR(q.createdAt)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className={`font-semibold ${STATUS_TEXT_CLASS[q.status]}`}>
                          {STATUS_LABELS[q.status]}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {formatBRL(t.total)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenQuote(q)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors"
                      >
                        Abrir
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportPDF(q)}
                        className="p-1.5 rounded-md text-[#162C42] hover:bg-slate-100 transition-colors"
                        title="Gerar PDF"
                        aria-label={`Baixar PDF do orçamento ${q.number}`}
                      >
                        <FileDown className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
