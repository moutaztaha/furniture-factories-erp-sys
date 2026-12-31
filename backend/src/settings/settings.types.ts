export interface AcknowledgementSettings {
  firstStepRequired: boolean;
  woodRouteRequiresEveryStep: boolean;
  nonWoodIntermediateAutoAcknowledge: boolean;
}

export interface NotificationSettings {
  pushEnabled: boolean;
  chatEnabled: boolean;
  alertBroadcastEnabled: boolean;
}

export interface RegionalSettings {
  currency: string;
}

export interface ExcelCellMapping {
  orderNumber?: string;   // e.g. "O5" or "L5"
  clientName?: string;    // e.g. "G5"
  salesRep?: string;      // e.g. "K5"
  quoteNumber?: string;   // e.g. "F7"
  workOrderDate?: string; // e.g. "O7"
  deliveryDate?: string;  // e.g. "C7"
  qtyColumn?: string;     // e.g. "L" (column letter for item quantity)
}

export const DEFAULT_EXCEL_MAPPING: ExcelCellMapping = {
  orderNumber: 'O5',
  clientName: 'G5',
  salesRep: 'K5',
  quoteNumber: 'F7',
  workOrderDate: 'O7',
  deliveryDate: 'C7',
  qtyColumn: 'L',
};

export interface OperationalSettings {
  acknowledgements: AcknowledgementSettings;
  excelMapping?: ExcelCellMapping;
  /**
   * Per-PCO sheet usage policy (parametric-bom-cost spec §6).
   *  - CHARGE_FULL_SHEET: each BOM row rounds up its own sheets (legacy).
   *  - POOL_BY_COLOR_WITHIN_ORDER: lines using the same materialId share a
   *    sheet pool across the whole quote; cost is split by net-area share.
   *
   * Default is POOL_BY_COLOR_WITHIN_ORDER because the legacy mode produces
   * absurd estimates for cabinets with many small panels (each panel rounds
   * up to a full sheet of its own). Pooling sums the area first, then
   * rounds — matches what the cutting room actually buys.
   */
  sheetWastePolicy?: 'CHARGE_FULL_SHEET' | 'POOL_BY_COLOR_WITHIN_ORDER';
  /**
   * Trim allowance added to each edged side of every part (cm). Defaults to
   * 6 cm (3 cm start + 3 cm end on the edge-banding machine). Tunable per
   * tenant; used by costBomRows when computing edge-band linear meters.
   */
  edgeBandTrimCmPerSide?: number;
  excelStatusDropdowns?: {
    woodPanels?: string[];
    carpentry?: string[];
    upholstery?: string[];
    metal?: string[];
  };
  delayReasons?: string[];
}

export const DEFAULT_DELAY_REASONS = [
  'تأخر توريد المواد الخام',
  'أعطال وصيانة ماكينات',
  'تعديل مواصفات أو تصميم من العميل',
  'ضغط وجدولة خطوط الإنتاج',
  'تأخر اعتمادات العينات',
];

export interface AppSettingsPayload {
  operations: OperationalSettings;
  notifications: NotificationSettings;
  regional: RegionalSettings;
}

export const DEFAULT_APP_SETTINGS: AppSettingsPayload = {
  operations: {
    acknowledgements: {
      firstStepRequired: true,
      woodRouteRequiresEveryStep: true,
      nonWoodIntermediateAutoAcknowledge: true,
    },
    excelMapping: DEFAULT_EXCEL_MAPPING,
    sheetWastePolicy: 'POOL_BY_COLOR_WITHIN_ORDER',
    edgeBandTrimCmPerSide: 6,
    excelStatusDropdowns: {
      woodPanels: ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
      carpentry: ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
      upholstery: ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
      metal: ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
    },
    delayReasons: DEFAULT_DELAY_REASONS,
  },
  notifications: {
    pushEnabled: true,
    chatEnabled: true,
    alertBroadcastEnabled: true,
  },
  regional: {
    currency: 'SAR',
  },
};
