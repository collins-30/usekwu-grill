import { describe, expect, it } from 'vitest';
import {
  type CartLine,
  type Catalog,
  type CatalogProduct,
  MAX_QUANTITY,
  priceCart,
  type ProblemLine,
} from '../src/checkout/pricing.js';
import { HttpError } from '../src/http/errors.js';

// A catalog shaped like the real Usekwu Spot menu (prices in kobo).
const opt = (id: string, name: string, naira: number, isAvailable = true) => ({
  id,
  name,
  priceKobo: naira * 100,
  isAvailable,
});
const chips = opt('chips-c', 'Extra Chips', 500);

const chicken: CatalogProduct = {
  id: 'chicken',
  name: 'Grilled Chicken',
  isAvailable: true,
  categoryIsAvailable: true,
  variants: [opt('chicken-s', 'Small', 5000), opt('chicken-l', 'Large', 7000)],
  addOns: [chips, opt('pepper-c', 'Extra Pepper', 200)],
};
const beef: CatalogProduct = {
  id: 'beef',
  name: 'Grilled Beef',
  isAvailable: true,
  categoryIsAvailable: true,
  variants: [opt('beef-s', 'Small', 3500), opt('beef-l', 'Large', 5000)],
  addOns: [opt('chips-b', 'Extra Chips', 500)],
};

const catalogOf = (...products: CatalogProduct[]): Catalog =>
  new Map(products.map((p) => [p.id, p]));
const catalog = catalogOf(chicken, beef);
const zone = { id: 'gra2', name: 'GRA Phase 2', feeKobo: 150000 };

const line = (over: Partial<CartLine> = {}): CartLine => ({
  productId: 'chicken',
  variantId: 'chicken-l',
  addOnIds: [],
  quantity: 1,
  ...over,
});

/** Runs priceCart expecting a 422 CART_INVALID; returns the error for inspection. */
function expectCartInvalid(lines: CartLine[], cat: Catalog = catalog) {
  try {
    priceCart(lines, cat, zone);
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    const httpError = error as HttpError;
    expect(httpError.statusCode).toBe(422);
    expect(httpError.code).toBe('CART_INVALID');
    return { message: httpError.message, details: httpError.details as ProblemLine[] };
  }
  throw new Error('expected CART_INVALID');
}
const codes = (problem: ProblemLine) => problem.problems.map((p) => p.code);

describe('priceCart', () => {
  describe('prices (SHOP-02: sizes and extras)', () => {
    it('prices the chosen size, per-unit add-ons, quantity, delivery fee and totals', () => {
      const quote = priceCart(
        [
          line({ variantId: 'chicken-l', addOnIds: ['chips-c'], quantity: 2 }),
          line({ productId: 'beef', variantId: 'beef-s' }),
        ],
        catalog,
        zone,
      );

      expect(quote.lines).toEqual([
        {
          productId: 'chicken',
          variantId: 'chicken-l',
          productName: 'Grilled Chicken',
          variantName: 'Large',
          unitPriceKobo: 700000,
          addOns: [{ id: 'chips-c', name: 'Extra Chips', priceKobo: 50000 }],
          unitTotalKobo: 750000,
          quantity: 2,
          lineTotalKobo: 1500000,
        },
        {
          productId: 'beef',
          variantId: 'beef-s',
          productName: 'Grilled Beef',
          variantName: 'Small',
          unitPriceKobo: 350000,
          addOns: [],
          unitTotalKobo: 350000,
          quantity: 1,
          lineTotalKobo: 350000,
        },
      ]);
      expect(quote.subtotalKobo).toBe(1850000); // ₦15,000 + ₦3,500
      expect(quote.deliveryFeeKobo).toBe(150000);
      expect(quote.deliveryZone).toEqual(zone);
      expect(quote.totalKobo).toBe(2000000); // ₦20,000
    });

    it('uses a different price for each size', () => {
      const small = priceCart([line({ variantId: 'chicken-s' })], catalog, zone);
      const large = priceCart([line({ variantId: 'chicken-l' })], catalog, zone);
      expect(small.subtotalKobo).toBe(500000);
      expect(large.subtotalKobo).toBe(700000);
    });

    it('adds several add-ons, keeping the order they were chosen in', () => {
      const quote = priceCart(
        [line({ variantId: 'chicken-s', addOnIds: ['pepper-c', 'chips-c'] })],
        catalog,
        zone,
      );
      expect(quote.lines[0]!.addOns.map((a) => a.name)).toEqual(['Extra Pepper', 'Extra Chips']);
      expect(quote.lines[0]!.unitTotalKobo).toBe(500000 + 20000 + 50000);
    });

    it('allows a ₦0 delivery fee', () => {
      const quote = priceCart([line()], catalog, { ...zone, feeKobo: 0 });
      expect(quote.totalKobo).toBe(quote.subtotalKobo);
    });

    it('keeps identical lines separate', () => {
      const quote = priceCart([line(), line()], catalog, zone);
      expect(quote.lines).toHaveLength(2);
      expect(quote.subtotalKobo).toBe(1400000);
    });

    it('accepts quantities from 1 to the maximum', () => {
      expect(priceCart([line({ quantity: 1 })], catalog, zone).subtotalKobo).toBe(700000);
      expect(priceCart([line({ quantity: MAX_QUANTITY })], catalog, zone).subtotalKobo).toBe(
        700000 * MAX_QUANTITY,
      );
    });
  });

  describe('invalid carts (SHOP-06: 422 CART_INVALID listing each problem line)', () => {
    it('rejects an empty cart', () => {
      expect(expectCartInvalid([]).message).toBe('Your cart is empty');
    });

    it('rejects a product that no longer exists', () => {
      const { details } = expectCartInvalid([line({ productId: 'gone', variantId: 'x' })]);
      expect(details).toEqual([
        expect.objectContaining({ index: 0, productId: 'gone', productName: null }),
      ]);
      expect(codes(details[0]!)).toEqual(['PRODUCT_NOT_FOUND']);
    });

    it('rejects an unavailable product', () => {
      const cat = catalogOf({ ...chicken, isAvailable: false }, beef);
      const { details } = expectCartInvalid([line()], cat);
      expect(codes(details[0]!)).toEqual(['PRODUCT_UNAVAILABLE']);
      expect(details[0]!.message).toBe('Grilled Chicken is no longer available');
      expect(details[0]!.productName).toBe('Grilled Chicken');
    });

    it('rejects a product whose category is hidden', () => {
      const cat = catalogOf({ ...chicken, categoryIsAvailable: false }, beef);
      expect(codes(expectCartInvalid([line()], cat).details[0]!)).toEqual(['PRODUCT_UNAVAILABLE']);
    });

    it('rejects a size that is unavailable', () => {
      const cat = catalogOf(
        {
          ...chicken,
          variants: [chicken.variants[0]!, { ...chicken.variants[1]!, isAvailable: false }],
        },
        beef,
      );
      const { details } = expectCartInvalid([line({ variantId: 'chicken-l' })], cat);
      expect(codes(details[0]!)).toEqual(['VARIANT_UNAVAILABLE']);
      expect(details[0]!.message).toBe('Grilled Chicken (Large) is no longer available');
    });

    it('rejects a size that no longer exists', () => {
      const { details } = expectCartInvalid([line({ variantId: 'deleted-size' })]);
      expect(codes(details[0]!)).toEqual(['VARIANT_NOT_FOUND']);
    });

    it("rejects another product's size (mismatch)", () => {
      const { details } = expectCartInvalid([line({ productId: 'chicken', variantId: 'beef-s' })]);
      expect(codes(details[0]!)).toEqual(['VARIANT_NOT_FOUND']);
    });

    it('rejects an add-on that is unavailable', () => {
      const cat = catalogOf({ ...chicken, addOns: [{ ...chips, isAvailable: false }] }, beef);
      const { details } = expectCartInvalid([line({ addOnIds: ['chips-c'] })], cat);
      expect(details[0]!.problems).toEqual([
        {
          code: 'ADDON_UNAVAILABLE',
          message: 'Extra Chips is no longer available for Grilled Chicken',
          addOnId: 'chips-c',
        },
      ]);
    });

    it("rejects another product's add-on and unknown add-ons (mismatch)", () => {
      const { details } = expectCartInvalid([line({ addOnIds: ['chips-b', 'nope'] })]);
      expect(details[0]!.problems.map((p) => [p.code, p.addOnId])).toEqual([
        ['ADDON_NOT_FOUND', 'chips-b'],
        ['ADDON_NOT_FOUND', 'nope'],
      ]);
    });

    it('rejects duplicate add-on ids', () => {
      const { details } = expectCartInvalid([line({ addOnIds: ['chips-c', 'chips-c'] })]);
      expect(codes(details[0]!)).toEqual(['DUPLICATE_ADDON']);
    });

    it.each([0, -1, MAX_QUANTITY + 1, 1.5, Number.NaN])('rejects quantity %s', (quantity) => {
      const { details } = expectCartInvalid([line({ quantity })]);
      expect(codes(details[0]!)).toEqual(['INVALID_QUANTITY']);
    });

    it('lists every problem line with its cart position, leaving valid lines out', () => {
      const cat = catalogOf({ ...chicken, isAvailable: false }, beef);
      const { message, details } = expectCartInvalid(
        [
          line({ productId: 'beef', variantId: 'beef-s' }), // fine
          line(), // chicken unavailable
          line({ productId: 'beef', variantId: 'beef-l', quantity: 0 }), // bad quantity
        ],
        cat,
      );
      expect(message).toBe('2 items in your cart need attention');
      expect(details.map((d) => [d.index, codes(d)])).toEqual([
        [1, ['PRODUCT_UNAVAILABLE']],
        [2, ['INVALID_QUANTITY']],
      ]);
    });

    it('reports several problems on the same line', () => {
      const cat = catalogOf({ ...chicken, isAvailable: false }, beef);
      const { details } = expectCartInvalid(
        [line({ variantId: 'beef-s', addOnIds: ['nope'], quantity: 0 })],
        cat,
      );
      expect(codes(details[0]!)).toEqual([
        'INVALID_QUANTITY',
        'PRODUCT_UNAVAILABLE',
        'VARIANT_NOT_FOUND',
        'ADDON_NOT_FOUND',
      ]);
    });

    it('rejects an order above the in-app limit', () => {
      const pricey: CatalogProduct = {
        ...chicken,
        id: 'platter',
        variants: [opt('platter-x', 'Party', 1_000_000)],
        addOns: [],
      };
      const { message } = expectCartInvalid(
        [line({ productId: 'platter', variantId: 'platter-x', quantity: 3 })],
        catalogOf(pricey),
      );
      expect(message).toMatch(/too large/);
    });
  });
});
