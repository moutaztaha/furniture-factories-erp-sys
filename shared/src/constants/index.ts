// ============================================================
// PMS Shared Constants
// ============================================================

import { DepartmentType, MaterialType } from '../types/enums';

// ── Default Department Definitions ────────────────────────────

export const DEFAULT_DEPARTMENTS = [
  { name: 'Panel Saw',           nameAr: 'منشار لوحي',       nameHi: 'पैनल सॉ',         type: DepartmentType.WOOD_CUTTING },
  { name: 'CNC Router',          nameAr: 'راوتر CNC',         nameHi: 'CNC राउटर',        type: DepartmentType.WOOD_CNC },
  { name: 'Edge Banding',        nameAr: 'تلبيس حواف',       nameHi: 'एज बैंडिंग',       type: DepartmentType.WOOD_EDGE_BANDING },
  { name: 'Drilling',            nameAr: 'تخريم',            nameHi: 'ड्रिलिंग',         type: DepartmentType.WOOD_DRILLING },
  { name: 'Wood Assembly',       nameAr: 'تجميع خشب',       nameHi: 'लकड़ी असेंबली',     type: DepartmentType.WOOD_ASSEMBLY },
  { name: 'Metal Fabrication',   nameAr: 'تصنيع معادن',      nameHi: 'धातु निर्माण',      type: DepartmentType.METAL_FABRICATION },
  { name: 'Metal Painting',      nameAr: 'دهان معادن',       nameHi: 'धातु पेंटिंग',      type: DepartmentType.METAL_PAINTING },
  { name: 'Upholstery Carpentry', nameAr: 'نجارة تنجيد',     nameHi: 'असबाब बढ़ईगीरी',    type: DepartmentType.UPHOLSTERY_CARPENTRY },
  { name: 'Upholstery Finishing', nameAr: 'تشطيب تنجيد',     nameHi: 'असबाब फिनिशिंग',   type: DepartmentType.UPHOLSTERY_FINISHING },
  { name: 'Quality Control',     nameAr: 'مراقبة الجودة',    nameHi: 'गुणवत्ता नियंत्रण', type: DepartmentType.QUALITY_CONTROL },
  { name: 'Packaging',           nameAr: 'تغليف',            nameHi: 'पैकेजिंग',          type: DepartmentType.PACKAGING },
] as const;

// ── Default Machine Definitions ───────────────────────────────

export const DEFAULT_MACHINES = [
  { name: 'Gabbiani 1',      code: 'GAB-01',  type: 'Panel Saw',     department: DepartmentType.WOOD_CUTTING,      capacityPerHour: 20, capacityPerDay: 160 },
  { name: 'Gabbiani 2',      code: 'GAB-02',  type: 'Panel Saw',     department: DepartmentType.WOOD_CUTTING,      capacityPerHour: 20, capacityPerDay: 160 },
  { name: 'Table Saw',       code: 'TSAW-01', type: 'Table Saw',     department: DepartmentType.WOOD_CUTTING,      capacityPerHour: 15, capacityPerDay: 120 },
  { name: 'CNC Router',      code: 'CNC-01',  type: 'CNC Router',    department: DepartmentType.WOOD_CNC,          capacityPerHour: 8,  capacityPerDay: 64 },
  { name: 'SCM K360',        code: 'EB-01',   type: 'Edge Bander',   department: DepartmentType.WOOD_EDGE_BANDING, capacityPerHour: 30, capacityPerDay: 240 },
  { name: 'SCM K560',        code: 'EB-02',   type: 'Edge Bander',   department: DepartmentType.WOOD_EDGE_BANDING, capacityPerHour: 40, capacityPerDay: 320 },
  { name: 'Biesse',          code: 'EB-03',   type: 'Edge Bander',   department: DepartmentType.WOOD_EDGE_BANDING, capacityPerHour: 35, capacityPerDay: 280 },
  { name: 'Boring Machine',  code: 'BOR-01',  type: 'Boring Machine', department: DepartmentType.WOOD_DRILLING,    capacityPerHour: 25, capacityPerDay: 200 },
] as const;

// ── Default Workflow Templates ────────────────────────────────

export interface WorkflowTemplateDefinition {
  name: string;
  materialType: MaterialType;
  steps: {
    name: string;
    nameAr: string;
    nameHi: string;
    departmentType: DepartmentType;
    machineCode?: string;
    estimatedDurationMinutes: number;
  }[];
}

export const DEFAULT_WORKFLOW_TEMPLATES: WorkflowTemplateDefinition[] = [
  {
    name: 'Standard Wood Item',
    materialType: MaterialType.WOOD,
    steps: [
      { name: 'Panel Cutting',   nameAr: 'قص الألواح',     nameHi: 'पैनल कटिंग',      departmentType: DepartmentType.WOOD_CUTTING,      machineCode: 'GAB-01', estimatedDurationMinutes: 15 },
      { name: 'CNC Processing',  nameAr: 'معالجة CNC',      nameHi: 'CNC प्रोसेसिंग',   departmentType: DepartmentType.WOOD_CNC,          machineCode: 'CNC-01', estimatedDurationMinutes: 30 },
      { name: 'Edge Banding',    nameAr: 'تلبيس حواف',     nameHi: 'एज बैंडिंग',       departmentType: DepartmentType.WOOD_EDGE_BANDING, machineCode: 'EB-02',  estimatedDurationMinutes: 10 },
      { name: 'Drilling',        nameAr: 'تخريم',           nameHi: 'ड्रिलिंग',         departmentType: DepartmentType.WOOD_DRILLING,     machineCode: 'BOR-01', estimatedDurationMinutes: 10 },
      { name: 'Assembly',        nameAr: 'تجميع',           nameHi: 'असेंबली',           departmentType: DepartmentType.WOOD_ASSEMBLY,                            estimatedDurationMinutes: 45 },
      { name: 'Quality Control', nameAr: 'مراقبة الجودة',   nameHi: 'गुणवत्ता नियंत्रण', departmentType: DepartmentType.QUALITY_CONTROL,                          estimatedDurationMinutes: 15 },
      { name: 'Packaging',       nameAr: 'تغليف',           nameHi: 'पैकेजिंग',          departmentType: DepartmentType.PACKAGING,                                estimatedDurationMinutes: 20 },
    ],
  },
  {
    name: 'Metal Item',
    materialType: MaterialType.METAL,
    steps: [
      { name: 'Metal Fabrication', nameAr: 'تصنيع معادن',   nameHi: 'धातु निर्माण',      departmentType: DepartmentType.METAL_FABRICATION,  estimatedDurationMinutes: 60 },
      { name: 'Metal Painting',    nameAr: 'دهان معادن',    nameHi: 'धातु पेंटिंग',      departmentType: DepartmentType.METAL_PAINTING,     estimatedDurationMinutes: 45 },
      { name: 'Quality Control',   nameAr: 'مراقبة الجودة', nameHi: 'गुणवत्ता नियंत्रण', departmentType: DepartmentType.QUALITY_CONTROL,     estimatedDurationMinutes: 15 },
      { name: 'Packaging',         nameAr: 'تغليف',         nameHi: 'पैकेजिंग',          departmentType: DepartmentType.PACKAGING,            estimatedDurationMinutes: 20 },
    ],
  },
  {
    name: 'Upholstery Item',
    materialType: MaterialType.UPHOLSTERY,
    steps: [
      { name: 'Carpentry',        nameAr: 'نجارة',          nameHi: 'बढ़ईगीरी',           departmentType: DepartmentType.UPHOLSTERY_CARPENTRY, estimatedDurationMinutes: 60 },
      { name: 'Foam & Finishing',  nameAr: 'فوم وتشطيب',    nameHi: 'फोम और फिनिशिंग',  departmentType: DepartmentType.UPHOLSTERY_FINISHING, estimatedDurationMinutes: 45 },
      { name: 'Quality Control',   nameAr: 'مراقبة الجودة', nameHi: 'गुणवत्ता नियंत्रण', departmentType: DepartmentType.QUALITY_CONTROL,      estimatedDurationMinutes: 15 },
      { name: 'Packaging',         nameAr: 'تغليف',         nameHi: 'पैकेजिंग',          departmentType: DepartmentType.PACKAGING,             estimatedDurationMinutes: 20 },
    ],
  },
  {
    name: 'Mixed Item (Wood + Metal)',
    materialType: MaterialType.MIXED,
    steps: [
      { name: 'Panel Cutting',     nameAr: 'قص الألواح',     nameHi: 'पैनल कटिंग',       departmentType: DepartmentType.WOOD_CUTTING,       machineCode: 'GAB-01', estimatedDurationMinutes: 15 },
      { name: 'CNC Processing',    nameAr: 'معالجة CNC',      nameHi: 'CNC प्रोसेसिंग',    departmentType: DepartmentType.WOOD_CNC,           machineCode: 'CNC-01', estimatedDurationMinutes: 30 },
      { name: 'Edge Banding',      nameAr: 'تلبيس حواف',     nameHi: 'एज बैंडिंग',        departmentType: DepartmentType.WOOD_EDGE_BANDING,  machineCode: 'EB-02',  estimatedDurationMinutes: 10 },
      { name: 'Drilling',          nameAr: 'تخريم',           nameHi: 'ड्रिलिंग',          departmentType: DepartmentType.WOOD_DRILLING,      machineCode: 'BOR-01', estimatedDurationMinutes: 10 },
      { name: 'Metal Fabrication', nameAr: 'تصنيع معادن',    nameHi: 'धातु निर्माण',       departmentType: DepartmentType.METAL_FABRICATION,                         estimatedDurationMinutes: 60 },
      { name: 'Metal Painting',    nameAr: 'دهان معادن',     nameHi: 'धातु पेंटिंग',       departmentType: DepartmentType.METAL_PAINTING,                            estimatedDurationMinutes: 45 },
      { name: 'Assembly',          nameAr: 'تجميع',           nameHi: 'असेंबली',            departmentType: DepartmentType.WOOD_ASSEMBLY,                              estimatedDurationMinutes: 45 },
      { name: 'Quality Control',   nameAr: 'مراقبة الجودة',  nameHi: 'गुणवत्ता नियंत्रण',  departmentType: DepartmentType.QUALITY_CONTROL,                            estimatedDurationMinutes: 15 },
      { name: 'Packaging',         nameAr: 'تغليف',           nameHi: 'पैकेजिंग',           departmentType: DepartmentType.PACKAGING,                                  estimatedDurationMinutes: 20 },
    ],
  },
];

// ── Tenant Defaults ───────────────────────────────────────────

export const DEFAULT_TENANT_ID = 'default-tenant';

// ── Arabic Keywords for Smart Parser ──────────────────────────

export const ARABIC_MATERIAL_KEYWORDS: Record<string, MaterialType> = {
  'خشب': MaterialType.WOOD,
  'لوح': MaterialType.WOOD,
  'ألواح': MaterialType.WOOD,
  'MDF': MaterialType.WOOD,
  'HDF': MaterialType.WOOD,
  'ميلامين': MaterialType.WOOD,
  'معدن': MaterialType.METAL,
  'حديد': MaterialType.METAL,
  'ارجل': MaterialType.METAL,
  'أرجل': MaterialType.METAL,
  'ستيل': MaterialType.METAL,
  'ألمنيوم': MaterialType.METAL,
  'دهان': MaterialType.METAL,
  'تنجيد': MaterialType.UPHOLSTERY,
  'قماش': MaterialType.UPHOLSTERY,
  'جلد': MaterialType.UPHOLSTERY,
  'فوم': MaterialType.UPHOLSTERY,
  'اسفنج': MaterialType.UPHOLSTERY,
  'اكسسوار': MaterialType.ACCESSORIES,
  'يد': MaterialType.ACCESSORIES,
  'مقبض': MaterialType.ACCESSORIES,
  'مفصلة': MaterialType.ACCESSORIES,
};
