import { StepType } from '../types/enums';

export interface StepDefinition {
  label: string;
  statuses: string[];
}

export const STEP_DEFINITIONS: Record<StepType, StepDefinition> = {
  [StepType.CUSTOM]: {
    label: 'Custom Process',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.RAW_MATERIAL_ISSUE]: {
    label: 'Raw Material',
    statuses: ['NA', 'REQUESTED', 'PENDING', 'ISSUED', 'NO_STOCK'],
  },
  [StepType.CUTTING]: {
    label: 'Cutting',
    statuses: ['NA', 'START_CUT', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.CNC_PROCESSING]: {
    label: 'CNC',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.EDGE_BANDING]: {
    label: 'Edge Banding',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.DRILLING]: {
    label: 'Drilling',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.FIRST_QC]: {
    label: 'First QC',
    statuses: ['NA', 'PART_QUALITY_ISSUE', 'REWORK_REQUIRED', 'REJECTED', 'QUALITY_APPROVED'],
  },
  [StepType.ACCESSORIES_ISSUE]: {
    label: 'Accessories',
    statuses: ['NA', 'REQUESTED', 'ISSUED', 'NO_STOCK'],
  },
  [StepType.ASSEMBLY]: {
    label: 'Assembly',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.FINAL_QA_PACKING]: {
    label: 'Final QA',
    statuses: ['PACKING', 'WAITING_FOR_DELIVERY', 'HOLD', 'REJECTED', 'DELIVERED'],
  },
  [StepType.METAL_FABRICATION]: {
    label: 'Metal Fab',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.METAL_PAINTING]: {
    label: 'Metal Paint',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.UPHOLSTERY_CARPENTRY]: {
    label: 'Carpentry',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.UPHOLSTERY_FINISHING]: {
    label: 'Finishing',
    statuses: ['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED'],
  },
  [StepType.QUALITY_CONTROL]: {
    label: 'QC',
    statuses: ['NA', 'PART_QUALITY_ISSUE', 'REWORK_REQUIRED', 'REJECTED', 'QUALITY_APPROVED'],
  },
  [StepType.PACKAGING]: {
    label: 'Packing',
    statuses: ['PACKING', 'WAITING_FOR_DELIVERY', 'HOLD', 'REJECTED', 'DELIVERED'],
  },
};

export const STEP_VALID_STATUSES: Record<StepType, string[]> = Object.fromEntries(
  Object.entries(STEP_DEFINITIONS).map(([stepType, definition]) => [stepType, definition.statuses]),
) as Record<StepType, string[]>;

export const START_STATUSES: readonly string[] = ['START_CUT', 'STARTED', 'PACKING', 'REQUESTED'];

export const TERMINAL_STATUSES: readonly string[] = ['NA', 'FINISHED', 'ISSUED', 'QUALITY_APPROVED', 'DELIVERED'];

export const MACHINE_REQUIRED_STEPS: readonly StepType[] = [
  StepType.CUTTING,
  StepType.EDGE_BANDING,
  StepType.DRILLING,
  StepType.CNC_PROCESSING,
  StepType.METAL_FABRICATION,
  StepType.METAL_PAINTING,
] as const;
