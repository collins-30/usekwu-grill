/**
 * Seeds the starting menu and delivery zones. Safe to run repeatedly: it only CREATES items
 * that are missing (matched by name) and never changes or deletes existing ones, so prices,
 * fees and settings edited in the admin dashboard are kept.
 *
 *   npm run db:seed -w services/api
 *
 * Prices below are in naira (stored as kobo). To change a live price, use the admin dashboard:
 * editing it here does not update an item that already exists.
 */
import { createPrisma } from '../src/db.js';
import { naira } from '../src/lib/money.js';

try {
  process.loadEnvFile('.env');
} catch {
  // ignore
}

type Option = [name: string, priceNaira: number];
interface SeedProduct {
  name: string;
  description?: string;
  variants: Option[];
  addOns?: Option[];
}
interface SeedCategory {
  name: string;
  description?: string;
  products: SeedProduct[];
}

// ─────────────── EDIT ME: placeholder menu (prices in NAIRA) ───────────────
const MENU: SeedCategory[] = [
  {
    name: 'Grills',
    description: 'Fresh off the grill',
    products: [
      {
        name: 'Grilled Gizzard',
        variants: [['Regular', 4000]],
        addOns: [['Extra Chips', 500]],
      },
      {
        name: 'Grilled Chicken',
        variants: [
          ['Small', 5000],
          ['Large', 7000],
        ],
        addOns: [['Extra Chips', 500]],
      },
      {
        name: 'Grilled Beef',
        variants: [
          ['Small', 3500],
          ['Large', 5000],
        ],
        addOns: [['Extra Chips', 500]],
      },
    ],
  },
  {
    name: 'Grill & Chips',
    description: 'Grills served with chips',
    products: [
      {
        name: 'Grilled Catfish & Chips',
        variants: [
          ['Small', 15000],
          ['Large', 20000],
        ],
        addOns: [['Extra Chips', 500]],
      },
      {
        name: 'Grilled Chicken & Chips',
        variants: [
          ['Small', 6500],
          ['Large', 8500],
        ],
        addOns: [['Extra Chips', 500]],
      },
    ],
  },
];

// TODO: starting list of Port Harcourt delivery areas. Every zone is created INACTIVE with a
// ₦0 fee so nothing goes live with a wrong fee. The owner sets each fee and activates the
// zone in the admin dashboard (Delivery zones). Re-running the seed only adds missing zones;
// it never changes a fee, sort order or active state that already exists.
const DELIVERY_ZONES: string[] = [
  'GRA Phase 1',
  'GRA Phase 2',
  'Old GRA',
  'D-Line',
  'Diobu (Mile 1 to Mile 3)',
  'Old Port Harcourt Township',
  'Borokiri',
  'Trans-Amadi',
  'Woji',
  'Rumuola',
  'Rumuokoro',
  'Rumuomasi',
  'Rumuigbo',
  'Rumuibekwe',
  'Ada George',
  'Eliozu',
  'Elelenwo',
  'Rumuodara',
  'Choba',
  'Alakahia',
];
// ───────────────────────────────────────────────────────────────────────────

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set (services/api/.env)');
  process.exit(1);
}
const prisma = createPrisma(databaseUrl);

/**
 * Creates missing menu items only. Anything that already exists (matched by name) is left
 * exactly as it is, so prices, descriptions, order and availability set in the admin
 * dashboard are never overwritten.
 */
async function seedMenu() {
  let created = 0;
  for (const [categoryIndex, c] of MENU.entries()) {
    let category = await prisma.category.findUnique({ where: { name: c.name } });
    if (!category) {
      category = await prisma.category.create({
        data: { name: c.name, description: c.description, sortOrder: categoryIndex },
      });
      created++;
    }

    for (const [productIndex, p] of c.products.entries()) {
      let product = await prisma.product.findUnique({
        where: { categoryId_name: { categoryId: category.id, name: p.name } },
      });
      if (!product) {
        product = await prisma.product.create({
          data: {
            categoryId: category.id,
            name: p.name,
            description: p.description,
            sortOrder: productIndex,
          },
        });
        created++;
      }

      for (const [i, [name, price]] of p.variants.entries()) {
        const where = { productId_name: { productId: product.id, name } };
        if (await prisma.variant.findUnique({ where })) continue;
        await prisma.variant.create({
          data: { productId: product.id, name, priceKobo: naira(price), sortOrder: i },
        });
        created++;
      }
      for (const [i, [name, price]] of (p.addOns ?? []).entries()) {
        const where = { productId_name: { productId: product.id, name } };
        if (await prisma.addOn.findUnique({ where })) continue;
        await prisma.addOn.create({
          data: { productId: product.id, name, priceKobo: naira(price), sortOrder: i },
        });
        created++;
      }
    }
  }
  console.log(`Menu: ${created} item(s) created; existing items left unchanged.`);
}

/** Creates missing zones only: owner-set fees, sort order and active state are never overwritten. */
async function seedZones() {
  let created = 0;
  for (const [i, name] of DELIVERY_ZONES.entries()) {
    const existing = await prisma.deliveryZone.findUnique({
      where: { name },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.deliveryZone.create({
      data: { name, feeKobo: 0, isActive: false, sortOrder: i },
    });
    created++;
  }
  console.log(
    `Delivery zones: ${created} created (inactive, ₦0 fee), ${DELIVERY_ZONES.length - created} already existed.`,
  );
}

try {
  await seedMenu();
  await seedZones();
  const [categories, products, variants, zones] = await Promise.all([
    prisma.category.count(),
    prisma.product.count(),
    prisma.variant.count(),
    prisma.deliveryZone.count(),
  ]);
  console.log(
    `Seeded. Totals: ${categories} categories, ${products} products, ${variants} variants, ${zones} delivery zones.`,
  );
} finally {
  await prisma.$disconnect();
}
