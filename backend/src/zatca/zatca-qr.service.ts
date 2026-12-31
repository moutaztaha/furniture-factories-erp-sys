import { Injectable } from '@nestjs/common';

/**
 * ZATCA QR Code — TLV (Tag-Length-Value) encoding
 * Tags:
 *   1 = Seller Name
 *   2 = VAT Number
 *   3 = Timestamp (ISO 8601)
 *   4 = Invoice Total (with VAT)
 *   5 = VAT Amount
 *   6 = Hash of XML (SHA-256, base64)
 */
@Injectable()
export class ZatcaQrService {
  generateQrBase64(params: {
    sellerName: string;
    vatNumber: string;
    timestamp: string;
    totalWithVat: number;
    vatAmount: number;
    xmlHash: string;
  }): string {
    const tlvParts: Buffer[] = [];

    tlvParts.push(this.encodeTlv(1, params.sellerName));
    tlvParts.push(this.encodeTlv(2, params.vatNumber));
    tlvParts.push(this.encodeTlv(3, params.timestamp));
    tlvParts.push(this.encodeTlv(4, params.totalWithVat.toFixed(2)));
    tlvParts.push(this.encodeTlv(5, params.vatAmount.toFixed(2)));
    tlvParts.push(this.encodeTlv(6, params.xmlHash));

    const combined = Buffer.concat(tlvParts);
    return combined.toString('base64');
  }

  private encodeTlv(tag: number, value: string): Buffer {
    const valueBuffer = Buffer.from(value, 'utf-8');
    const tagBuffer = Buffer.from([tag]);
    const lengthBuffer = Buffer.from([valueBuffer.length]);
    return Buffer.concat([tagBuffer, lengthBuffer, valueBuffer]);
  }
}
