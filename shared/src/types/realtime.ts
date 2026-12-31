export interface TrackingStepEvent {
  tenantId: string;
  stepId: string;
  itemId: string;
  departmentId: string;
  stepName?: string;
  productName?: string;
  operatorName?: string;
  nextStepName?: string;
}

export interface TrackingStepUpdateEvent extends TrackingStepEvent {
  type: string;
}

export interface TrackingStepCompletedEvent extends TrackingStepEvent {
  nextStepName?: string;
}

export interface TrackingOrderCompletedEvent {
  tenantId: string;
  orderId: string;
  orderNumber: string;
}

export interface TrackingAlertEvent {
  tenantId: string;
  alertId: string;
  type: string;
  title: string;
  message: string;
  orderId?: string;
  itemId?: string;
  departmentId?: string;
}

export interface TrackingAmendmentEvent {
  tenantId: string;
  amendmentId: string;
  orderId: string;
  orderNumber: string;
  severity: 'WARNING' | 'CRITICAL';
  affectedDepartmentIds: string[];
  changes: Array<{
    itemName: string;
    field: string;
    oldValue: string;
    newValue: string;
    productionStatus: string;
  }>;
  requestedBy: string;
  reason: string;
}

export interface ChatTypingEvent {
  roomId: string;
  userId: string;
  userName: string;
}

export interface ChatMessageEvent<TMessage = any> {
  roomId: string;
  message: TMessage;
}

export interface ChatReadEvent {
  roomId: string;
  userId: string;
  readAt: Date | string;
}

export interface ChatNudgeEvent {
  roomId: string;
  fromUserId: string;
}
