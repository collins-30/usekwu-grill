/**
 * Server-side pricing engine. The ONLY source of truth for what an order costs: prices
 * sent by the apps are never used (acceptance test SHOP-05).
 *
 * - `priceCart` is pure: cart lines + a catalog snapshot + a delivery zone in, a quote out
 *   (or a 422 CART_INVALID error listing every problem line, SHOP-06).
 * - `loadCatalog` reads the current products, sizes and add-ons from the database.
 * - `quoteCart` does both.
 *
 * Money is integer kobo. Add-ons are priced per unit: 2 x Grilled Chicken with Extra Chips
 * means 2 portions, each with Extra Chips.
 */
import type { PrismaClient } from '../db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { HttpError } from '../http/errors.js';

export const CART_INVALID = 'CART_INVALID';
export const MAX_QUANTITY = 50;
export const MAX_LINES = 50;
/** Orders above this (₦2,000,000) must be placed by phone. Also keeps totals well inside int32 kobo. */
export const MAX_ORDER_TOTAL_KOBO = 200_000_000;

// ───────────────────────────── Types ─────────────────────────────

export interface CartLine {
  productId: string;
  variantId: string;
  addOnIds: string[];
  quantity: number;
}

interface CatalogOption {
  id: string;
  name: string;
  priceKobo: number;
  isAvailable: boolean;
}

/** A product as currently stored, with ALL its sizes and add-ons (available or not). */
export interface CatalogProduct {
  id: string;
  name: string;
  isAvailable: boolean;
  /** A hidden category hides all its products from the menu, so they can't be ordered either. */
  categoryIsAvailable: boolean;
  variants: CatalogOption[];
  addOns: CatalogOption[];
}

export type Catalog = ReadonlyMap<string, CatalogProduct>;

export interface PricingZone {
  id: string;
  name: string;
  feeKobo: number;
}

export interface QuoteLine {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  /** Price of the chosen size, per unit */
  unitPriceKobo: number;
  addOns: { id: string; name: string; priceKobo: number }[];
  /** Size + add-ons, per unit */
  unitTotalKobo: number;
  quantity: number;
  lineTotalKobo: number;
}

export interface Quote {
  lines: QuoteLine[];
  subtotalKobo: number;
  deliveryZone: PricingZone;
  deliveryFeeKobo: number;
  totalKobo: number;
}

export type LineProblemCode =
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_UNAVAILABLE'
  | 'VARIANT_NOT_FOUND'
  | 'VARIANT_UNAVAILABLE'
  | 'ADDON_NOT_FOUND'
  | 'ADDON_UNAVAILABLE'
  | 'DUPLICATE_ADDON'
  | 'INVALID_QUANTITY';

export interface LineProblem {
  code: LineProblemCode;
  message: string;
  addOnId?: string;
}

/** One entry per cart line that needs fixing, in the `details` of a CART_INVALID error. */
export interface ProblemLine {
  /** Position of the line in the cart sent by the app (0-based) */
  index: number;
  productId: string;
  variantId: string;
  /** Known when the product still exists */
  productName: string | null;
  /** Summary for the customer, e.g. "Grilled Chicken is no longer available" */
  message: string;
  problems: LineProblem[];
}

const cartInvalid = (message: string, details: ProblemLine[] = []) =>
  new HttpError(422, message, details, CART_INVALID);

// ───────────────────────────── Pricing (pure) ─────────────────────────────

function checkLine(line: CartLine, catalog: Catalog): LineProblem[] {
  const problems: LineProblem[] = [];

  if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_QUANTITY) {
    problems.push({
      code: 'INVALID_QUANTITY',
      message: `Quantity must be a whole number from 1 to ${MAX_QUANTITY}`,
    });
  }
  if (new Set(line.addOnIds).size !== line.addOnIds.length) {
    problems.push({ code: 'DUPLICATE_ADDON', message: 'The same extra was added twice' });
  }

  const product = catalog.get(line.productId);
  if (!product) {
    problems.push({ code: 'PRODUCT_NOT_FOUND', message: 'This item is no longer on the menu' });
    return problems;
  }
  if (!product.isAvailable || !product.categoryIsAvailable) {
    problems.push({
      code: 'PRODUCT_UNAVAILABLE',
      message: `${product.name} is no longer available`,
    });
  }

  // Sizes and add-ons only count if they belong to THIS product.
  const variant = product.variants.find((v) => v.id === line.variantId);
  if (!variant) {
    problems.push({
      code: 'VARIANT_NOT_FOUND',
      message: `The chosen size of ${product.name} is no longer offered`,
    });
  } else if (!variant.isAvailable) {
    problems.push({
      code: 'VARIANT_UNAVAILABLE',
      message: `${product.name} (${variant.name}) is no longer available`,
    });
  }

  for (const addOnId of new Set(line.addOnIds)) {
    const addOn = product.addOns.find((a) => a.id === addOnId);
    if (!addOn) {
      problems.push({
        code: 'ADDON_NOT_FOUND',
        message: `An extra chosen for ${product.name} is no longer offered`,
        addOnId,
      });
    } else if (!addOn.isAvailable) {
      problems.push({
        code: 'ADDON_UNAVAILABLE',
        message: `${addOn.name} is no longer available for ${product.name}`,
        addOnId,
      });
    }
  }
  return problems;
}

/**
 * Prices a cart against a catalog snapshot. Throws 422 CART_INVALID listing every line
 * that needs fixing; otherwise returns the line snapshots and totals.
 */
export function priceCart(lines: CartLine[], catalog: Catalog, zone: PricingZone): Quote {
  if (lines.length === 0) throw cartInvalid('Your cart is empty');
  if (lines.length > MAX_LINES) {
    throw cartInvalid(`A cart can hold up to ${MAX_LINES} different items`);
  }

  const problemLines: ProblemLine[] = [];
  lines.forEach((line, index) => {
    const problems = checkLine(line, catalog);
    if (problems.length > 0) {
      problemLines.push({
        index,
        productId: line.productId,
        variantId: line.variantId,
        productName: catalog.get(line.productId)?.name ?? null,
        message: problems[0]!.message,
        problems,
      });
    }
  });
  if (problemLines.length > 0) {
    throw cartInvalid(
      problemLines.length === 1
        ? 'An item in your cart needs attention'
        : `${problemLines.length} items in your cart need attention`,
      problemLines,
    );
  }

  // Every line is valid from here on, so the lookups below cannot fail.
  const quoteLines = lines.map((line): QuoteLine => {
    const product = catalog.get(line.productId)!;
    const variant = product.variants.find((v) => v.id === line.variantId)!;
    const addOns = line.addOnIds.map((id) => {
      const addOn = product.addOns.find((a) => a.id === id)!;
      return { id: addOn.id, name: addOn.name, priceKobo: addOn.priceKobo };
    });
    const unitTotalKobo = variant.priceKobo + addOns.reduce((sum, a) => sum + a.priceKobo, 0);
    return {
      productId: product.id,
      variantId: variant.id,
      productName: product.name,
      variantName: variant.name,
      unitPriceKobo: variant.priceKobo,
      addOns,
      unitTotalKobo,
      quantity: line.quantity,
      lineTotalKobo: unitTotalKobo * line.quantity,
    };
  });

  const subtotalKobo = quoteLines.reduce((sum, l) => sum + l.lineTotalKobo, 0);
  const totalKobo = subtotalKobo + zone.feeKobo;
  if (totalKobo > MAX_ORDER_TOTAL_KOBO) {
    throw cartInvalid('This order is too large to place in the app. Please call us to arrange it.');
  }

  return {
    lines: quoteLines,
    subtotalKobo,
    deliveryZone: { id: zone.id, name: zone.name, feeKobo: zone.feeKobo },
    deliveryFeeKobo: zone.feeKobo,
    totalKobo,
  };
}

// ───────────────────────────── Loading current prices ─────────────────────────────

const optionSelect = { id: true, name: true, priceKobo: true, isAvailable: true } as const;

/** Loads the current state of every product in the cart, with all its sizes and add-ons. */
export async function loadCatalog(
  db: PrismaClient | Prisma.TransactionClient,
  lines: CartLine[],
): Promise<Catalog> {
  const ids = [...new Set(lines.map((l) => l.productId))];
  const products = await db.product.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      isAvailable: true,
      category: { select: { isAvailable: true } },
      variants: { select: optionSelect },
      addOns: { select: optionSelect },
    },
  });
  return new Map(
    products.map(({ category, ...p }) => [
      p.id,
      { ...p, categoryIsAvailable: category.isAvailable },
    ]),
  );
}

/** Prices a cart with the current database prices. */
export async function quoteCart(
  db: PrismaClient | Prisma.TransactionClient,
  lines: CartLine[],
  zone: PricingZone,
): Promise<Quote> {
  return priceCart(lines, await loadCatalog(db, lines), zone);
}
