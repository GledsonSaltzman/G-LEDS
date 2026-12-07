import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Customer } from '../types';

interface CustomerModalProps {
  isOpen: boolean;
  editingCustomer: Customer | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    document: string;
    phone: string;
    email: string;
    city: string;
    address: string;
    defaultPaymentTerms: string;
    notes: string;
  }) => void;
}

export function CustomerModal({
  isOpen,
  editingCustomer,
  onClose,
  onSave,
}: CustomerModalProps) {
  const [name, setName] = useState('');
  const [document, setDocument] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [defaultPaymentTerms, setDefaultPaymentTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingCustomer) {
      setName(editingCustomer.name);
      setDocument(editingCustomer.document);
      setPhone(editingCustomer.phone);
      setEmail(editingCustomer.email);
      setCity(editingCustomer.city);
      setAddress(editingCustomer.address);
      setDefaultPaymentTerms(editingCustomer.defaultPaymentTerms);
      setNotes(editingCustomer.notes);
    } else {
      setName('');
      setDocument('');
      setPhone('');
      setEmail('');
      setCity('');
      setAddress('');
      setDefaultPaymentTerms('Boleto 28/42/56 dias');
      setNotes('');
    }
    setTimeout(() => nameRef.current?.focus(), 40);
  }, [isOpen, editingCustomer]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Informe o nome ou razão social do cliente.');
      nameRef.current?.focus();
      return;
    }

    onSave({
      id: editingCustomer?.id,
      name: name.trim(),
      document: document.trim(),
      phone: phone.trim(),
      email: email.trim(),
      city: city.trim(),
      address: address.trim(),
      defaultPaymentTerms: defaultPaymentTerms.trim(),
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-modal-title"
    >
      <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <h2
            id="customer-modal-title"
            className="font-display text-base font-semibold text-slate-900"
          >
            {editingCustomer ? 'Editar Dados do Cliente' : 'Cadastrar Novo Cliente'}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="c-name" className="block text-xs font-medium text-slate-700 mb-1">
              Razão Social / Nome do Cliente *
            </label>
            <input
              ref={nameRef}
              id="c-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Elétrica Central Ltda"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42] focus:ring-2 focus:ring-[#162C42]/12"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="c-doc" className="block text-xs font-medium text-slate-700 mb-1">
                CNPJ / CPF
              </label>
              <input
                id="c-doc"
                type="text"
                value={document}
                onChange={(e) => setDocument(e.target.value)}
                placeholder="00.000.000/0001-00"
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
              />
            </div>

            <div>
              <label htmlFor="c-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Telefone / WhatsApp
              </label>
              <input
                id="c-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(16) 99999-9999"
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="c-email" className="block text-xs font-medium text-slate-700 mb-1">
                E-mail
              </label>
              <input
                id="c-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="compras@empresa.com.br"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
              />
            </div>

            <div>
              <label htmlFor="c-city" className="block text-xs font-medium text-slate-700 mb-1">
                Cidade / UF
              </label>
              <input
                id="c-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ribeirão Preto - SP"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="c-address" className="block text-xs font-medium text-slate-700 mb-1">
              Endereço Completo
            </label>
            <input
              id="c-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Rua, número, bairro, CEP"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
            />
          </div>

          <div>
            <label htmlFor="c-terms" className="block text-xs font-medium text-slate-700 mb-1">
              Prazo / Condição de Pagamento Padrão
            </label>
            <input
              id="c-terms"
              type="text"
              value={defaultPaymentTerms}
              onChange={(e) => setDefaultPaymentTerms(e.target.value)}
              placeholder="Ex.: Boleto 28/42/56 dias"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
            />
          </div>

          <div>
            <label htmlFor="c-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Observações Internas
            </label>
            <textarea
              id="c-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contato do comprador, limite de crédito, transportadora preferencial..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
            />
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
              {editingCustomer ? 'Salvar Alterações' : 'Salvar Cliente'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
