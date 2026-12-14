// Shapes returned by the Usekwu API. Money is always integer kobo.

export type Role = 'CUSTOMER' | 'MANAGER' | 'KITCHEN' | 'DISPATCHER' | 'RIDER';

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
