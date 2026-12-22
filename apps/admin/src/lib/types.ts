// Shapes returned by the Usekwu API. Money is always integer kobo.

export type Role = 'CUSTOMER' | 'MANAGER' | 'KITCHEN' | 'DISPATCHER' | 'RIDER';

/** Roles that can open the dashboard. Only managers see more than Orders. */
export const STAFF_ROLES: readonly Role[] = ['MANAGER', 'KITCHEN', 'DISPATCHER'];

export interface Profile {
  id: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  role: Role;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isAvailable: boolean;
  productCount: number;
}

export interface ProductOption {
  id: string;
  name: string;
  priceKobo: number;
  sortOrder: number;
  isAvailable: boolean;
}

export interface Product {
  id: string;
  categoryId: string;
  category: { id: string; name: string };
  name: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isAvailable: boolean;
  variants: ProductOption[];
  addOns: ProductOption[];
}

export interface DeliveryZone {
  id: string;
  name: string;
  feeKobo: number;
  sortOrder: number;
  isActive: boolean;
  orderCount: number;
  addressCount: number;
}

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface OrderSummary {
  id: string;
  number: number;
  status: OrderStatus;
  fulfilment: 'DELIVERY' | 'PICKUP';
  deliveryZoneName: string | null;
  totalKobo: number;
  createdAt: string;
  customer: { name: string | null; email: string | null };
  /** Latest payment attempt, if any */
  payment?: { method: PaymentMethod; status: PaymentStatus } | null;
  needsReview?: boolean;
}

export interface OrderItem {
  id: string;
  productName: string;
  variantName: string;
  unitPriceKobo: number;
  addOns: { id: string; name: string; priceKobo: number }[];
  quantity: number;
  lineTotalKobo: number;
}

export interface OrderDetail extends OrderSummary {
  deliveryAddress: string | null;
  deliveryLandmark: string | null;
  contactPhone: string;
  notes: string | null;
  subtotalKobo: number;
  deliveryFeeKobo: number;
  items: OrderItem[];
  statusHistory: {
    id: string;
    fromStatus: OrderStatus | null;
    toStatus: OrderStatus;
    note: string | null;
    createdAt: string;
  }[];
  /** Managers get ManagerPayment; kitchen and dispatch get only method and status. */
  payments: (StaffPayment | ManagerPayment)[];
}

export type PaymentMethod = 'CARD' | 'TRANSFER';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
export type PaymentEventType =
  | 'CREATED'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'PROVIDER_SUCCEEDED'
  | 'PROVIDER_FAILED'
  | 'REFUNDED'
  | 'LATE_PAYMENT'
  | 'AMOUNT_MISMATCH'
  | 'WEBHOOK_REJECTED'
  | 'REVIEWED'
  | 'REFUND_REQUESTED'
  | 'REFUND_FAILED';

type Person = { name: string | null; email: string | null } | null;

export interface StaffPayment {
  id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  createdAt: string;
}

export interface ManagerPayment extends StaffPayment {
  provider: 'MONNIFY' | 'POS';
  amountKobo: number;
  paymentReference: string | null;
  providerRef: string | null;
  posReceiptRef: string | null;
  expiresAt: string | null;
  failureReason: string | null;
  needsReview: boolean;
  reviewNote: string | null;
  reviewedAt: string | null;
  reviewedBy: Person;
  confirmedAt: string | null;
  confirmedBy: Person;
  /** null when a manager may refund it from admin */
  refundBlockedBecause: string | null;
  events: {
    id: string;
    type: PaymentEventType;
    amountKobo: number | null;
    posReceiptRef: string | null;
    note: string | null;
    createdAt: string;
    actor: Person;
  }[];
}

export interface ReviewPayment extends ManagerPayment {
  order: {
    id: string;
    number: number;
    status: OrderStatus;
    totalKobo: number;
    contactPhone: string;
    customer: { name: string | null; email: string | null };
  };
}

export interface TransferAccount {
  bankName: string;
  accountName: string;
  accountNumber: string;
}

export const isManagerPayment = (p: StaffPayment | ManagerPayment): p is ManagerPayment =>
  'events' in p;
