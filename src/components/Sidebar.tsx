import {
  FileSpreadsheet,
  FolderClock,
  LayoutDashboard,
  LogOut,
  Package,
  PackagePlus,
  Settings,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ActiveTab, CompanySettings, SellerProfile } from '../types';
import { formatBRL } from '../utils/format';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  quotesCount: number;
  customersCount: number;
  openBoletosCount: number;
  productsCount: number;
  customProductsCount: number;
  stockEntriesCount: number;
  sellersCount: number;
  currentSeller: SellerProfile;
  isAdmin: boolean;
  onSignOut: () => void;
  settings: CompanySettings;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  quotesCount,
  customersCount,
  openBoletosCount,
  productsCount,
  customProductsCount,
  stockEntriesCount,
  sellersCount,
  currentSeller,
  isAdmin,
  onSignOut,
  settings,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    meta?: string;
    icon: typeof FileSpreadsheet;
  }> = [
    {
      id: 'dashboard',
      label: 'Início / Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'builder',
      label: 'Digitar Orçamento',
      icon: FileSpreadsheet,
    },
    {
      id: 'quotes',
      label: 'Orçamentos Salvos',
      meta: String(quotesCount),
      icon: FolderClock,
    },
    {
      id: 'customers',
      label: 'Clientes',
      meta: String(customersCount),
      icon: Users,
    },
    {
      id: 'finance',
      label: 'Financeiro',
      meta: String(openBoletosCount),
      icon: Wallet,
    },
    {
      id: 'catalog',
      label: 'Catálogo e Preços',
      meta: String(productsCount),
      icon: Package,
    },
    {
      id: 'stock',
      label: 'Entrada / Estoque',
      meta: String(stockEntriesCount),
      icon: PackagePlus,
    },
    {
      id: 'sellers',
      label: isAdmin ? 'Vendedores' : 'Meu Perfil',
      meta: isAdmin ? String(sellersCount) : undefined,
      icon: UserCheck,
    },
    {
      id: 'settings',
      label: 'Empresa e Backup',
      icon: Settings,
    },
  ];

  const handleSelect = (tab: ActiveTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#12263A] text-slate-100 select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-3 min-w-0 text-left hover:opacity-95 transition-opacity"
        >
          <BrandLogo size="md" />
          <div className="min-w-0">
            <div className="font-display text-base font-bold tracking-tight text-white truncate">
              {settings.companyName || 'G-leds'}
            </div>
            <div className="text-[11px] tracking-wide text-slate-300/80 truncate">
              Sistema de Orçamentos
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Navegação principal">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-white/12 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/6'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#F5A623]' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.meta !== undefined && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-[#F5A623]' : 'text-slate-400'
                  }`}
                >
                  {item.meta}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Commercial Reference & Logged Seller Footer */}
      <div className="px-4 py-3.5 border-t border-white/10 text-xs text-slate-300/85 space-y-3">
        <div className="space-y-1 text-slate-300/80">
          <div className="flex items-center justify-between gap-2">
            <span>Pedido mínimo</span>
            <span className="font-mono tabular-nums text-white">
              {formatBRL(settings.minOrderValue)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Boleto mínimo</span>
            <span className="font-mono tabular-nums text-white">
              {formatBRL(settings.minBoletoValue)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Itens próprios</span>
            <span className="font-mono tabular-nums text-white">{customProductsCount}</span>
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{currentSeller.name}</div>
            <div className="text-[11px] text-slate-400 truncate">
              {isAdmin ? 'Administrador' : 'Vendedor'} · {currentSeller.email}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            title="Sair da conta"
            aria-label="Sair da conta"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 h-screen sticky top-0 border-r border-slate-800/30">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[268px] max-w-[82vw] h-full shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
