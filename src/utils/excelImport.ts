import * as XLSX from 'xlsx';
import { Product } from '../types';
import { normalizeSearch } from './format';

export interface StockColumnMapping {
  code: string;
  name: string;
  brand: string;
  quantity: string;
  unitPrice: string;
  multiple: string;
}

export interface ParsedSpreadsheet {
  fileName: string;
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: Array<{ excelRowNumber: number; values: Record<string, string> }>;
  suggestedMapping: StockColumnMapping;
}

export interface StockPreviewRow {
  rowKey: string;
  excelRowNumber: number;
  code: string;
  name: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  multiple: string;
  matchedProduct?: Product;
  previousStock: number;
  newStock: number;
  isNewProduct: boolean;
  valid: boolean;
  error?: string;
}

const COLUMN_ALIASES: Record<keyof StockColumnMapping, string[]> = {
  code: [
    'codigo',
    'cod',
    'cod.',
    'codigo produto',
    'cod produto',
    'sku',
    'ref',
    'referencia',
    'ean',
    'gtin',
    'code',
    'part number',
  ],
  name: [
    'produto',
    'descricao',
    'descricao do produto',
    'nome',
    'nome do produto',
    'mercadoria',
    'material',
    'item',
    'desc',
    'desc.',
    'description',
    'product',
    'name',
  ],
  brand: [
    'fabricante',
    'marca',
    'brand',
    'manufacturer',
    'linha',
    'fornecedor',
  ],
  quantity: [
    'quantidade',
    'qtd',
    'qtde',
    'quant',
    'quant.',
    'entrada',
    'qtd entrada',
    'estoque',
    'unidades',
    'un',
    'unid',
    'qty',
    'quantity',
    'volume',
    'saldo',
  ],
  unitPrice: [
    'preco unitario',
    'valor unitario',
    'preco',
    'valor',
    'custo unitario',
    'custo',
    'vlr unit',
    'vlr unitario',
    'vlr',
    'unitario',
    'preco compra',
    'preco venda',
    'price',
    'unit price',
    'cost',
  ],
  multiple: [
    'multiplo',
    'mult',
    'embalagem',
    'emb',
    'caixa',
    'cx',
    'fardo',
    'multiple',
    'pack',
  ],
};

function cleanHeader(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreHeaderMatch(normalizedHeader: string, aliases: string[]): number {
  if (!normalizedHeader) return 0;
  for (const alias of aliases) {
    if (normalizedHeader === alias) return 100;
  }
  for (const alias of aliases) {
    if (alias.length >= 3 && normalizedHeader.includes(alias)) return 70;
    if (normalizedHeader.length >= 3 && alias.includes(normalizedHeader)) return 55;
  }
  return 0;
}

export function autoDetectColumnMapping(headers: string[]): StockColumnMapping {
  const result: StockColumnMapping = {
    code: '',
    name: '',
    brand: '',
    quantity: '',
    unitPrice: '',
    multiple: '',
  };

  const used = new Set<string>();
  const fields: Array<keyof StockColumnMapping> = [
    'quantity',
    'name',
    'code',
    'unitPrice',
    'brand',
    'multiple',
  ];

  for (const field of fields) {
    let bestHeader = '';
    let bestScore = 0;

    for (const h of headers) {
      if (used.has(h)) continue;
      const norm = normalizeSearch(h);
      const score = scoreHeaderMatch(norm, COLUMN_ALIASES[field]);
      if (score > bestScore) {
        bestScore = score;
        bestHeader = h;
      }
    }

    if (bestHeader && bestScore >= 55) {
      result[field] = bestHeader;
      used.add(bestHeader);
    }
  }

  return result;
}

export function parseFlexNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  const raw = String(value ?? '')
    .trim()
    .replace(/^R\$\s*/i, '')
    .replace(/\s+/g, '');

  if (!raw) return 0;

  // Detect Brazilian vs US decimal separators
  const hasComma = raw.includes(',');
  const hasDot = raw.includes('.');
  let normalized = raw;

  if (hasComma && hasDot) {
    // Whichever appears last is the decimal separator
    if (raw.lastIndexOf(',') > raw.lastIndexOf('.')) {
      normalized = raw.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = raw.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = raw.replace(',', '.');
  }

  normalized = normalized.replace(/[^0-9.-]/g, '');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function findHeaderRowIndex(matrix: unknown[][]): number {
  const maxScan = Math.min(matrix.length, 12);
  let bestIdx = 0;
  let bestScore = -1;

  const allAliases = Object.values(COLUMN_ALIASES).flat();

  for (let i = 0; i < maxScan; i += 1) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;

    let nonEmpty = 0;
    let aliasHits = 0;

    for (const cell of row) {
      const text = cleanHeader(cell);
      if (!text) continue;
      nonEmpty += 1;
      const norm = normalizeSearch(text);
      if (allAliases.some((a) => norm === a || (a.length >= 4 && norm.includes(a)))) {
        aliasHits += 1;
      }
    }

    const score = aliasHits * 20 + nonEmpty;
    if (nonEmpty >= 2 && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

export async function parseSpreadsheetFile(
  file: File,
  requestedSheet?: string
): Promise<ParsedSpreadsheet> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('A planilha não possui abas legíveis.');
  }

  const activeSheet =
    requestedSheet && workbook.SheetNames.includes(requestedSheet)
      ? requestedSheet
      : workbook.SheetNames[0];

  const sheet = workbook.Sheets[activeSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!matrix || matrix.length === 0) {
    throw new Error('A aba selecionada está vazia.');
  }

  const headerIdx = findHeaderRowIndex(matrix);
  const rawHeaderRow = matrix[headerIdx] || [];

  const headers: string[] = [];
  const seenHeaders = new Map<string, number>();

  for (let col = 0; col < rawHeaderRow.length; col += 1) {
    let label = cleanHeader(rawHeaderRow[col]);
    if (!label) {
      // Check if column has any data below header before discarding
      const hasDataBelow = matrix
        .slice(headerIdx + 1, headerIdx + 25)
        .some((r) => cleanHeader(r?.[col]) !== '');
      if (!hasDataBelow) {
        headers.push('');
        continue;
      }
      label = `Coluna ${col + 1}`;
    }

    const count = seenHeaders.get(label) || 0;
    seenHeaders.set(label, count + 1);
    headers.push(count > 0 ? `${label} (${count + 1})` : label);
  }

  const usableHeaders = headers.filter((h) => h.length > 0);
  if (usableHeaders.length === 0) {
    throw new Error('Não foi possível identificar cabeçalhos de coluna na planilha.');
  }

  const rows: Array<{ excelRowNumber: number; values: Record<string, string> }> = [];
  for (let r = headerIdx + 1; r < matrix.length; r += 1) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow)) continue;

    const record: Record<string, string> = {};
    let hasValue = false;

    for (let c = 0; c < headers.length; c += 1) {
      const h = headers[c];
      if (!h) continue;
      const val = cleanHeader(rawRow[c]);
      record[h] = val;
      if (val) hasValue = true;
    }

    if (hasValue) {
      rows.push({
        excelRowNumber: r + 1,
        values: record,
      });
    }
  }

  return {
    fileName: file.name,
    sheetNames: workbook.SheetNames,
    activeSheet,
    headers: usableHeaders,
    rows,
    suggestedMapping: autoDetectColumnMapping(usableHeaders),
  };
}

export function buildStockImportPreview(
  rows: Array<{ excelRowNumber: number; values: Record<string, string> }>,
  mapping: StockColumnMapping,
  existingProducts: Product[]
): StockPreviewRow[] {
  const byCode = new Map<string, Product>();
  const byName = new Map<string, Product>();

  for (const p of existingProducts) {
    const normCode = normalizeSearch(p.code);
    if (normCode) byCode.set(normCode, p);
    const normName = normalizeSearch(p.name);
    if (normName) byName.set(normName, p);
  }

  // Track cumulative stock if the same product appears multiple times in the spreadsheet
  const runningStock = new Map<string, number>();

  return rows.map((row, idx) => {
    const rawCode = mapping.code ? (row.values[mapping.code] || '').trim() : '';
    const rawName = mapping.name ? (row.values[mapping.name] || '').trim() : '';
    const rawBrand = mapping.brand ? (row.values[mapping.brand] || '').trim() : '';
    const rawQty = mapping.quantity ? row.values[mapping.quantity] : '';
    const rawPrice = mapping.unitPrice ? row.values[mapping.unitPrice] : '';
    const rawMultiple = mapping.multiple ? (row.values[mapping.multiple] || '').trim() : '';

    const quantity = Math.round(parseFlexNumber(rawQty));
    const parsedPrice = parseFlexNumber(rawPrice);

    const matchedProduct =
      (rawCode ? byCode.get(normalizeSearch(rawCode)) : undefined) ||
      (rawName ? byName.get(normalizeSearch(rawName)) : undefined);

    const finalCode = rawCode || matchedProduct?.code || '';
    const finalName = (rawName || matchedProduct?.name || '').toUpperCase();
    const finalBrand = rawBrand || matchedProduct?.brand || 'Próprio';
    const finalMultiple = rawMultiple || matchedProduct?.multiple || '1';
    const finalPrice = parsedPrice > 0 ? parsedPrice : matchedProduct?.price || 0;

    let error: string | undefined;
    if (!finalName && !finalCode) {
      error = 'Informe o produto ou código';
    } else if (!Number.isFinite(quantity) || quantity <= 0) {
      error = 'Quantidade inválida (deve ser maior que zero)';
    }

    const accumulatorKey = matchedProduct
      ? `prod:${matchedProduct.id}`
      : `new:${normalizeSearch(finalCode || finalName)}`;

    const baseStock = runningStock.has(accumulatorKey)
      ? runningStock.get(accumulatorKey)!
      : matchedProduct?.stock ?? 0;

    const nextStock = error ? baseStock : baseStock + quantity;
    if (!error) {
      runningStock.set(accumulatorKey, nextStock);
    }

    return {
      rowKey: `row-${row.excelRowNumber}-${idx}`,
      excelRowNumber: row.excelRowNumber,
      code: finalCode,
      name: finalName || finalCode,
      brand: finalBrand,
      quantity: Math.max(0, quantity),
      unitPrice: Math.max(0, finalPrice),
      multiple: finalMultiple,
      matchedProduct,
      previousStock: baseStock,
      newStock: nextStock,
      isNewProduct: !matchedProduct,
      valid: !error,
      error,
    };
  });
}

export function downloadStockTemplateXlsx(): void {
  const sampleRows = [
    {
      Código: 'GLED-001',
      Produto: 'REFLETOR LED 100W 6500K IP66 BIVOLT',
      Fabricante: 'G-leds',
      Quantidade: 50,
      'Preço Unitário': 42.9,
      Múltiplo: '1',
    },
    {
      Código: 'GLED-002',
      Produto: 'PAINEL LED EMBUTIR 24W QUADRADO 6500K',
      Fabricante: 'G-leds',
      Quantidade: 120,
      'Preço Unitário': 24.5,
      Múltiplo: '10',
    },
    {
      Código: 'GLED-003',
      Produto: 'LÂMPADA LED BULBO 15W E27 BRANCO FRIO',
      Fabricante: 'G-leds',
      Quantidade: 200,
      'Preço Unitário': 8.9,
      Múltiplo: '10',
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet['!cols'] = [
    { wch: 14 },
    { wch: 46 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 12 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Entrada Mercadorias');
  XLSX.writeFile(workbook, 'Modelo_Entrada_Mercadorias_Gleds.xlsx');
}
