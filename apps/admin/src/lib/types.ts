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
}
