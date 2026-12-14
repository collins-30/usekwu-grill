/**
 * Seeds PLACEHOLDER menu data and delivery zones. Safe to run repeatedly:
 * items are matched by name and updated, and nothing a manager added is deleted.
 *
 *   npm run db:seed -w services/api
 *
 * Replace the prices below with the real flyer prices (in naira; stored as kobo).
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
        name: 'Beef Suya',
        description: 'Spicy yaji-rubbed beef skewers with onions and tomatoes',
        variants: [
          ['Small', 2000],
          ['Large', 3500],
        ],
        addOns: [
          ['Extra yaji', 200],
          ['Extra onions', 100],
        ],
      },
      {
        name: 'Chicken Suya',
        variants: [
          ['Small', 2500],
          ['Large', 4000],
        ],
        addOns: [['Extra yaji', 200]],
      },
      {
        name: 'Grilled Croaker Fish',
        description: 'Whole fish, peppered and grilled',
        variants: [
          ['Medium', 8000],
          ['Large', 12000],
        ],
        addOns: [
          ['Chips', 1500],
          ['Plantain', 1000],
        ],
      },
      {
        name: 'Grilled Turkey',
        variants: [['Regular', 5000]],
      },
    ],
  },
  {
    name: 'Rice & Mains',
    products: [
      {
        name: 'Jollof Rice',
        variants: [
          ['Small', 1500],
          ['Large', 2500],
        ],
        addOns: [
          ['Chicken', 2000],
          ['Beef', 1000],
          ['Plantain', 500],
        ],
      },
      {
        name: 'Fried Rice',
        variants: [
          ['Small', 1500],
          ['Large', 2500],
        ],
        addOns: [
          ['Chicken', 2000],
          ['Plantain', 500],
        ],
      },
    ],
  },
  {
    name: 'Sides',
    products: [
      { name: 'Fried Plantain (Dodo)', variants: [['Portion', 800]] },
      { name: 'Yam Chips', variants: [['Portion', 1000]] },
      { name: 'Coleslaw', variants: [['Cup', 500]] },
    ],
  },
  {
    name: 'Drinks',
    products: [
      {
        name: 'Zobo',
        variants: [
          ['50cl', 700],
          ['1 litre', 1200],
        ],
      },
      {
        name: 'Chapman',
        variants: [
          ['50cl', 1000],
          ['1 litre', 1800],
        ],
      },
      { name: 'Soft Drink', variants: [['35cl bottle', 500]] },
      { name: 'Bottled Water', variants: [['75cl', 300]] },
    ],
  },
];

const DELIVERY_ZONES: Option[] = [
  ['Zone A (within 3 km)', 1000],
  ['Zone B (3 to 7 km)', 1500],
  ['Zone C (7 to 12 km)', 2500],
];
// ───────────────────────────────────────────────────────────────────────────

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set (services/api/.env)');
  process.exit(1);
}
const prisma = createPrisma(databaseUrl);

async function seedMenu() {
  for (const [categoryIndex, c] of MENU.entries()) {
    const category = await prisma.category.upsert({
      where: { name: c.name },
      create: { name: c.name, description: c.description, sortOrder: categoryIndex },
      update: { description: c.description, sortOrder: categoryIndex },
    });

    for (const [productIndex, p] of c.products.entries()) {
      const product = await prisma.product.upsert({
        where: { categoryId_name: { categoryId: category.id, name: p.name } },
        create: {
          categoryId: category.id,
          name: p.name,
          description: p.description,
          sortOrder: productIndex,
        },
        update: { description: p.description, sortOrder: productIndex },
      });

      for (const [i, [name, price]] of p.variants.entries()) {
        await prisma.variant.upsert({
          where: { productId_name: { productId: product.id, name } },
          create: { productId: product.id, name, priceKobo: naira(price), sortOrder: i },
          update: { priceKobo: naira(price), sortOrder: i },
        });
      }
      for (const [i, [name, price]] of (p.addOns ?? []).entries()) {
        await prisma.addOn.upsert({
          where: { productId_name: { productId: product.id, name } },
          create: { productId: product.id, name, priceKobo: naira(price), sortOrder: i },
          update: { priceKobo: naira(price), sortOrder: i },
        });
      }
    }
  }
}

async function seedZones() {
  for (const [i, [name, fee]] of DELIVERY_ZONES.entries()) {
    await prisma.deliveryZone.upsert({
      where: { name },
      create: { name, feeKobo: naira(fee), sortOrder: i },
      update: { feeKobo: naira(fee), sortOrder: i },
    });
  }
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
