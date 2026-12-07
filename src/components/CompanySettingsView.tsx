import React, { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Save, Upload } from 'lucide-react';
import { CompanySettings, Product, Quote } from '../types';
import { BackupPayload } from '../utils/storage';
import { BrandLogo } from './BrandLogo';

interface CompanySettingsViewProps {
  settings: CompanySettings;
  productsCount: number;
  quotesCount: number;
  customersCount: number;
  boletosCount: number;
  onSaveSettings: (next: CompanySettings) => void;
  onExportBackup: () => void;
  onImportBackup: (payload: BackupPayload) => void;
  onRestorePaliferCatalog: () => void;
}

export function CompanySettingsView({
  settings,
  productsCount,
  quotesCount,
  customersCount,
  boletosCount,
  onSaveSettings,
  onExportBackup,
  onImportBackup,
  onRestorePaliferCatalog,
}: CompanySettingsViewProps) {
  const [form, setForm] = useState<CompanySettings>(settings);
  const [importError, setImportError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(form);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as BackupPayload;
        if (
          !parsed ||
          !Array.isArray(parsed.products) ||
          !Array.isArray(parsed.quotes)
        ) {
          setImportError('Arquivo de backup inválido. Selecione um JSON exportado por este sistema.');
          return;
        }
        onImportBackup(parsed);
      } catch {
        setImportError('Não foi possível ler o arquivo selecionado.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Company Header & PDF Preferences */}
      <section className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="pb-4 mb-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo size="lg" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {form.companyName || 'G-leds'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {form.subtitle || 'Dados da Empresa e Cabeçalho do PDF'}
                {form.whatsapp ? ` · WhatsApp ${form.whatsapp}` : ''}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Esta logo e os dados abaixo aparecem automaticamente no cabeçalho dos PDFs gerados.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cfg-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nome da Empresa / Distribuidora
              </label>
              <input
                id="cfg-name"
                type="text"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
            </div>

            <div>
              <label htmlFor="cfg-whatsapp" className="block text-xs font-medium text-slate-700 mb-1">
                WhatsApp / Telefone Comercial
              </label>
              <input
                id="cfg-whatsapp"
                type="text"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cfg-subtitle" className="block text-xs font-medium text-slate-700 mb-1">
                Subtítulo Comercial
              </label>
              <input
                id="cfg-subtitle"
                type="text"
                value={form.subtitle}
                onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
            </div>

            <div>
              <label htmlFor="cfg-campaign" className="block text-xs font-medium text-slate-700 mb-1">
                Etiqueta de Tabela / Campanha
              </label>
              <input
                id="cfg-campaign"
                type="text"
                value={form.campaignLabel}
                onChange={(e) => setForm({ ...form, campaignLabel: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cfg-min-order" className="block text-xs font-medium text-slate-700 mb-1">
                Pedido Mínimo (R$)
              </label>
              <input
                id="cfg-min-order"
                type="number"
                min={0}
                step="0.01"
                value={form.minOrderValue}
                onChange={(e) =>
                  setForm({ ...form, minOrderValue: Math.max(0, Number.parseFloat(e.target.value) || 0) })
                }
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
            </div>

            <div>
              <label htmlFor="cfg-min-boleto" className="block text-xs font-medium text-slate-700 mb-1">
                Boleto Mínimo (R$)
              </label>
              <input
                id="cfg-min-boleto"
                type="number"
                min={0}
                step="0.01"
                value={form.minBoletoValue}
                onChange={(e) =>
                  setForm({ ...form, minBoletoValue: Math.max(0, Number.parseFloat(e.target.value) || 0) })
                }
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              />
            </div>

            <div>
              <label htmlFor="cfg-freight" className="block text-xs font-medium text-slate-700 mb-1">
                Frete Padrão
              </label>
              <select
                id="cfg-freight"
                value={form.defaultFreight}
                onChange={(e) =>
                  setForm({ ...form, defaultFreight: e.target.value as 'CIF' | 'FOB' })
                }
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
              >
                <option value="CIF">Frete CIF</option>
                <option value="FOB">Frete FOB</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="cfg-payment" className="block text-xs font-medium text-slate-700 mb-1">
              Condição de Pagamento Padrão
            </label>
            <input
              id="cfg-payment"
              type="text"
              value={form.defaultPaymentTerms}
              onChange={(e) => setForm({ ...form, defaultPaymentTerms: e.target.value })}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
            />
          </div>

          <div>
            <label htmlFor="cfg-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Observações Padrão do PDF
            </label>
            <textarea
              id="cfg-notes"
              rows={2}
              value={form.defaultNotes}
              onChange={(e) => setForm({ ...form, defaultNotes: e.target.value })}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#162C42]"
            />
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              Salvar Configurações
            </button>
          </div>
        </form>
      </section>

      {/* Backup & Catalog Maintenance */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Armazenamento Local e Backup de Dados
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Seus {productsCount} produtos, {customersCount} clientes, {quotesCount} orçamentos e {boletosCount} boletos ficam armazenados automaticamente neste navegador. Exporte cópias em JSON para transferir para outro computador.
          </p>
        </div>

        {importError && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {importError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Exportar Backup (.json)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Importar Backup (.json)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="sm:ml-auto">
            {confirmReset ? (
              <div className="inline-flex items-center gap-2">
                <span className="text-xs text-slate-600">Restaurar tabela Palifer original?</span>
                <button
                  type="button"
                  onClick={() => {
                    onRestorePaliferCatalog();
                    setConfirmReset(false);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar tabela Palifer 2026
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

// Keep unused type imports clean
export type { Product, Quote };
