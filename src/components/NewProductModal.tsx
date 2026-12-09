import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Product } from '../types';
import { formatDecimalBR, parseBRNumber } from '../utils/format';

interface NewProductModalProps {
  isOpen: boolean;
  editingProduct: Product | null;
  suggestedCode: string;
  existingBrands: string[];
  onClose: () => void;
  onSave: (data: {
    id?: string;
    code: string;
    name: string;
    brand: string;
    price: number;
    multiple: string;
    stock?: number;
  }) => void;
}

export function NewProductModal({
  isOpen,
  editingProduct,
  suggestedCode,
  existingBrands,
  onClose,
  onSave,
}: NewProductModalProps) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [priceText, setPriceText] = useState('');
  const [multiple, setMultiple] = useState('1');
  const [stockText, setStockText] = useState('');
  const [error, setError] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingProduct) {
      setCode(editingProduct.code);
      setName(editingProduct.name);
      setBrand(editingProduct.brand);
      setPriceText(formatDecimalBR(editingProduct.price));
      setMultiple(editingProduct.multiple || '1');
      setStockText(
        typeof editingProduct.stock === 'number' ? String(editingProduct.stock) : ''
      );
    } else {
      setCode(suggestedCode);
      setName('');
      setBrand('Próprio');
      setPriceText('');
      setMultiple('1');
      setStockText('');
    }
    setTimeout(() => nameInputRef.current?.focus(), 40);
  }, [isOpen, editingProduct, suggestedCode]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Informe a descrição do produto.');
      return;
    }
    const numericPrice = parseBRNumber(priceText);
    if (numericPrice <= 0) {
      setError('Informe um valor unitário maior que zero.');
      return;
    }

    const parsedStock = stockText.trim()
      ? Math.max(0, Math.round(Number.parseFloat(stockText.replace(',', '.')) || 0))
      : undefined;

    onSave({
      id: editingProduct?.id,
      code: code.trim() || suggestedCode,
      name: trimmedName.toUpperCase(),
      brand: brand.trim() || 'Próprio',
      price: Math.round(numericPrice * 100) / 100,
      multiple: multiple.trim() || '1',
      stock: parsedStock,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <h2 id="product-modal-title" className="font-display text-base font-semibold text-slate-900">
            {editingProduct ? 'Editar Produto do Catálogo' : 'Incluir Novo Produto'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Descrição do Produto *
            </label>
            <input
              ref={nameInputRef}
              id="prod-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: DISJUNTOR DIN BIPOLAR 32A CURVA C"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-price" className="block text-xs font-medium text-slate-700 mb-1.5">
                Preço Unitário (R$) *
              </label>
              <input
                id="prod-price"
                type="text"
                inputMode="decimal"
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                placeholder="Ex.: 24,90"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
              />
            </div>

            <div>
              <label htmlFor="prod-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                Código / Referência
              </label>
              <input
                id="prod-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={suggestedCode}
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="prod-brand" className="block text-xs font-medium text-slate-700 mb-1.5">
                Fabricante / Marca
              </label>
              <input
                id="prod-brand"
                type="text"
                list="brand-suggestions"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ex.: G-leds"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
              />
              <datalist id="brand-suggestions">
                <option value="Próprio" />
                {existingBrands.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="prod-multiple" className="block text-xs font-medium text-slate-700 mb-1.5">
                Múltiplo / Emb.
              </label>
              <input
                id="prod-multiple"
                type="text"
                value={multiple}
                onChange={(e) => setMultiple(e.target.value)}
                placeholder="1"
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
              />
            </div>

            <div>
              <label htmlFor="prod-stock" className="block text-xs font-medium text-slate-700 mb-1.5">
                Estoque Atual
              </label>
              <input
                id="prod-stock"
                type="number"
                min={0}
                step={1}
                value={stockText}
                onChange={(e) => setStockText(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/15"
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors whitespace-nowrap"
            >
              {editingProduct ? 'Salvar Alterações' : 'Salvar Produto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
