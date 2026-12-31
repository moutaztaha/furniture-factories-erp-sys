export const BARCODE_PREFIX = 'PMS';

export type BarcodePayload =
  | { kind: 'ITEM'; itemId: string }
  | { kind: 'ORDER'; orderNumber: string };

export function buildItemBarcode(itemId: string): string {
  return `${BARCODE_PREFIX}:ITEM:${itemId.trim()}`;
}

export function buildOrderBarcode(orderNumber: string): string {
  return `${BARCODE_PREFIX}:ORDER:${orderNumber.trim()}`;
}

export function parseBarcode(code: string): BarcodePayload | null {
  const trimmed = code.trim();
  const parts = trimmed.split(':');

  if (parts.length < 3 || parts[0] !== BARCODE_PREFIX) {
    return null;
  }

  const kind = parts[1];
  const value = parts.slice(2).join(':').trim();

  if (!value) {
    return null;
  }

  if (kind === 'ITEM') {
    return { kind: 'ITEM', itemId: value };
  }

  if (kind === 'ORDER') {
    return { kind: 'ORDER', orderNumber: value };
  }

  return null;
}
