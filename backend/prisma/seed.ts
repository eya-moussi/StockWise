import {
  MovementDirection,
  PrismaClient,
  RoleName,
  WarehouseType,
  StockMovementType,
} from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const CATEGORY_EPI = 'EPI';
const CATEGORY_CONSUMABLES = 'Consommables médicaux';
const CATEGORY_HYGIENE = 'Hygiène et désinfection';

function getRequiredSeedPassword(name: string): string {
  const value = process.env[name];

  if (!value?.trim()) {
    throw new Error(`Missing required seed environment variable: ${name}`);
  }

  return value;
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function ensureWarehouse(
  type: WarehouseType,
  name: string,
  description: string,
) {
  const existing = await prisma.warehouse.findFirst({
    where: { type },
    orderBy: { id: 'asc' },
  });

  if (existing) {
    return prisma.warehouse.update({
      where: { id: existing.id },
      data: { name, description },
    });
  }

  return prisma.warehouse.create({
    data: { name, type, description },
  });
}

async function main() {
  const adminPassword = getRequiredSeedPassword('SEED_ADMIN_PASSWORD');
  const stockManagerPassword = getRequiredSeedPassword(
    'SEED_STOCK_MANAGER_PASSWORD',
  );
  const viewerPassword = getRequiredSeedPassword('SEED_VIEWER_PASSWORD');

  console.log('Starting medical stock demo seed...');

  // ============================================================
  // ROLES
  // ============================================================

  await prisma.role.createMany({
    data: [
      { name: RoleName.ADMIN },
      { name: RoleName.STOCK_MANAGER },
      { name: RoleName.VIEWER },
    ],
    skipDuplicates: true,
  });

  const adminRole = await prisma.role.findUnique({
    where: { name: RoleName.ADMIN },
  });

  const stockManagerRole = await prisma.role.findUnique({
    where: { name: RoleName.STOCK_MANAGER },
  });

  const viewerRole = await prisma.role.findUnique({
    where: { name: RoleName.VIEWER },
  });

  if (!adminRole || !stockManagerRole || !viewerRole) {
    throw new Error('Required roles were not found');
  }

  // ============================================================
  // USERS
  // ============================================================

  const adminPasswordHash = await argon2.hash(adminPassword);
  const stockManagerPasswordHash = await argon2.hash(stockManagerPassword);
  const viewerPasswordHash = await argon2.hash(viewerPassword);

  const admin = await prisma.user.upsert({
    where: {
      email: 'admin@erp.local',
    },
    update: {
      fullName: 'Administrateur ERP',
      passwordHash: adminPasswordHash,
      roleId: adminRole.id,
    },
    create: {
      fullName: 'Administrateur ERP',
      email: 'admin@erp.local',
      passwordHash: adminPasswordHash,
      roleId: adminRole.id,
    },
  });

  const stockManager = await prisma.user.upsert({
    where: {
      email: 'stock.manager@erp.local',
    },
    update: {
      fullName: 'Sarah Ben Salem',
      passwordHash: stockManagerPasswordHash,
      roleId: stockManagerRole.id,
    },
    create: {
      fullName: 'Sarah Ben Salem',
      email: 'stock.manager@erp.local',
      passwordHash: stockManagerPasswordHash,
      roleId: stockManagerRole.id,
    },
  });

  await prisma.user.upsert({
    where: {
      email: 'viewer@erp.local',
    },
    update: {
      fullName: 'Ahmed Trabelsi',
      passwordHash: viewerPasswordHash,
      roleId: viewerRole.id,
    },
    create: {
      fullName: 'Ahmed Trabelsi',
      email: 'viewer@erp.local',
      passwordHash: viewerPasswordHash,
      roleId: viewerRole.id,
    },
  });

  // ============================================================
  // PRODUCT CATEGORIES
  // ============================================================

  const categoryNames = [CATEGORY_EPI, CATEGORY_CONSUMABLES, CATEGORY_HYGIENE];

  const categories = new Map<string, number>();

  for (const name of categoryNames) {
    const category = await prisma.productCategory.upsert({
      where: { name },
      update: {},
      create: { name },
    });

    categories.set(name, category.id);
  }

  // ============================================================
  // PRODUCTS
  // ============================================================

  const productSeeds = [
    {
      reference: 'GNT-NIT-M',
      name: 'Gants nitrile taille M (boîte 100)',
      minStock: 20,
      category: CATEGORY_EPI,
    },
    {
      reference: 'MSK-CHIR-50',
      name: 'Masques chirurgicaux (boîte 50)',
      minStock: 30,
      category: CATEGORY_EPI,
    },
    {
      reference: 'SRG-5ML-100',
      name: 'Seringues 5 ml (boîte 100)',
      minStock: 15,
      category: CATEGORY_CONSUMABLES,
    },
    {
      reference: 'CMP-STR-50',
      name: 'Compresses stériles (paquet 50)',
      minStock: 15,
      category: CATEGORY_CONSUMABLES,
    },
    {
      reference: 'BND-EL-10',
      name: 'Bandes élastiques 10 cm',
      minStock: 10,
      category: CATEGORY_CONSUMABLES,
    },
    {
      reference: 'PAN-ADH-100',
      name: 'Pansements adhésifs (boîte 100)',
      minStock: 20,
      category: CATEGORY_CONSUMABLES,
    },
    {
      reference: 'GEL-HYD-500',
      name: 'Gel hydroalcoolique 500 ml',
      minStock: 12,
      category: CATEGORY_HYGIENE,
    },
    {
      reference: 'ALC-70-1L',
      name: 'Alcool 70% 1L',
      minStock: 6,
      category: CATEGORY_HYGIENE,
    },
  ];

  const products = new Map<string, number>();

  for (const seed of productSeeds) {
    const categoryId = categories.get(seed.category);

    if (!categoryId) {
      throw new Error(`Missing category: ${seed.category}`);
    }

    const product = await prisma.product.upsert({
      where: { reference: seed.reference },
      update: {
        name: seed.name,
        minStock: seed.minStock,
        categoryId,
      },
      create: {
        reference: seed.reference,
        name: seed.name,
        minStock: seed.minStock,
        categoryId,
      },
    });

    products.set(seed.reference, product.id);
  }

  // ============================================================
  // WAREHOUSES
  // ============================================================

  const principal = await ensureWarehouse(
    WarehouseType.PRINCIPAL,
    'Dépôt principal',
    'Réception et stockage central',
  );

  const distribution = await ensureWarehouse(
    WarehouseType.DISTRIBUTION,
    'Pharmacie interne',
    'Stock médicaments et consommables',
  );

  const production = await ensureWarehouse(
    WarehouseType.PRODUCTION,
    'Bloc soins',
    'Consommation quotidienne des soins',
  );

  const retour = await ensureWarehouse(
    WarehouseType.RETOUR,
    'Zone retours',
    'Produits retournés et contrôle',
  );

  const warehouses = new Map<WarehouseType, number>([
    [WarehouseType.PRINCIPAL, principal.id],
    [WarehouseType.DISTRIBUTION, distribution.id],
    [WarehouseType.PRODUCTION, production.id],
    [WarehouseType.RETOUR, retour.id],
  ]);

  // ============================================================
  // LOCATIONS
  // ============================================================

  const principalA = await prisma.location.upsert({
    where: {
      warehouseId_code: {
        warehouseId: principal.id,
        code: 'DP-A1',
      },
    },
    update: {
      name: 'Allée A - Rack 1',
    },
    create: {
      warehouseId: principal.id,
      code: 'DP-A1',
      name: 'Allée A - Rack 1',
    },
  });

  const principalB = await prisma.location.upsert({
    where: {
      warehouseId_code: {
        warehouseId: principal.id,
        code: 'DP-A2',
      },
    },
    update: {
      name: 'Allée A - Rack 2',
    },
    create: {
      warehouseId: principal.id,
      code: 'DP-A2',
      name: 'Allée A - Rack 2',
    },
  });

  const pharmacyLocation = await prisma.location.upsert({
    where: {
      warehouseId_code: {
        warehouseId: distribution.id,
        code: 'PH-01',
      },
    },
    update: {
      name: 'Armoire pharmacie 1',
    },
    create: {
      warehouseId: distribution.id,
      code: 'PH-01',
      name: 'Armoire pharmacie 1',
    },
  });

  const careLocation = await prisma.location.upsert({
    where: {
      warehouseId_code: {
        warehouseId: production.id,
        code: 'BS-01',
      },
    },
    update: {
      name: 'Chariot soins 1',
    },
    create: {
      warehouseId: production.id,
      code: 'BS-01',
      name: 'Chariot soins 1',
    },
  });

  const returnLocation = await prisma.location.upsert({
    where: {
      warehouseId_code: {
        warehouseId: retour.id,
        code: 'ZR-01',
      },
    },
    update: {
      name: 'Zone contrôle retours',
    },
    create: {
      warehouseId: retour.id,
      code: 'ZR-01',
      name: 'Zone contrôle retours',
    },
  });

  const locations = new Map<WarehouseType, number>([
    [WarehouseType.PRINCIPAL, principalA.id],
    [WarehouseType.DISTRIBUTION, pharmacyLocation.id],
    [WarehouseType.PRODUCTION, careLocation.id],
    [WarehouseType.RETOUR, returnLocation.id],
  ]);

  // DP-A2 reste un emplacement secondaire disponible pour les transferts.
  void principalB;

  // ============================================================
  // STOCK LEVELS + MOVEMENTS
  // ============================================================

  const stockSeeds: Array<{
    productRef: string;
    warehouseType: WarehouseType;
    quantity: number;
  }> = [
    {
      productRef: 'GNT-NIT-M',
      warehouseType: WarehouseType.PRINCIPAL,
      quantity: 715,
    },
    {
      productRef: 'GNT-NIT-M',
      warehouseType: WarehouseType.DISTRIBUTION,
      quantity: 37,
    },
    {
      productRef: 'GNT-NIT-M',
      warehouseType: WarehouseType.PRODUCTION,
      quantity: 33,
    },
    {
      productRef: 'MSK-CHIR-50',
      warehouseType: WarehouseType.PRINCIPAL,
      quantity: 304,
    },
    {
      productRef: 'MSK-CHIR-50',
      warehouseType: WarehouseType.DISTRIBUTION,
      quantity: 44,
    },
    {
      productRef: 'MSK-CHIR-50',
      warehouseType: WarehouseType.PRODUCTION,
      quantity: 39,
    },
    {
      productRef: 'SRG-5ML-100',
      warehouseType: WarehouseType.PRINCIPAL,
      quantity: 175,
    },
    {
      productRef: 'SRG-5ML-100',
      warehouseType: WarehouseType.DISTRIBUTION,
      quantity: 29,
    },
    {
      productRef: 'SRG-5ML-100',
      warehouseType: WarehouseType.PRODUCTION,
      quantity: 26,
    },
    {
      productRef: 'CMP-STR-50',
      warehouseType: WarehouseType.PRINCIPAL,
      quantity: 175,
    },
    {
      productRef: 'CMP-STR-50',
      warehouseType: WarehouseType.DISTRIBUTION,
      quantity: 29,
    },
    {
      productRef: 'CMP-STR-50',
      warehouseType: WarehouseType.PRODUCTION,
      quantity: 26,
    },
    {
      productRef: 'BND-EL-10',
      warehouseType: WarehouseType.PRINCIPAL,
      quantity: 135,
    },
    {
      productRef: 'BND-EL-10',
      warehouseType: WarehouseType.DISTRIBUTION,
      quantity: 22,
    },
    {
      productRef: 'BND-EL-10',
      warehouseType: WarehouseType.PRODUCTION,
      quantity: 20,
    },
    {
      productRef: 'PAN-ADH-100',
      warehouseType: WarehouseType.PRINCIPAL,
      quantity: 195,
    },
    {
      productRef: 'PAN-ADH-100',
      warehouseType: WarehouseType.DISTRIBUTION,
      quantity: 33,
    },
    {
      productRef: 'PAN-ADH-100',
      warehouseType: WarehouseType.PRODUCTION,
      quantity: 30,
    },
    {
      productRef: 'GEL-HYD-500',
      warehouseType: WarehouseType.PRINCIPAL,
      quantity: 111,
    },
    {
      productRef: 'GEL-HYD-500',
      warehouseType: WarehouseType.DISTRIBUTION,
      quantity: 18,
    },
    {
      productRef: 'GEL-HYD-500',
      warehouseType: WarehouseType.PRODUCTION,
      quantity: 17,
    },
    {
      productRef: 'ALC-70-1L',
      warehouseType: WarehouseType.PRINCIPAL,
      quantity: 63,
    },
    {
      productRef: 'ALC-70-1L',
      warehouseType: WarehouseType.DISTRIBUTION,
      quantity: 208,
    },
    {
      productRef: 'ALC-70-1L',
      warehouseType: WarehouseType.PRODUCTION,
      quantity: 7,
    },
  ];

  const consumptions: Record<string, number[]> = {
    'GNT-NIT-M': [40, 60, 35, 50, 45, 30],
    'MSK-CHIR-50': [30, 25, 40, 20, 35, 30],
    'SRG-5ML-100': [15, 20, 10, 25, 18, 12],
    'CMP-STR-50': [12, 18, 10, 20, 15, 10],
    'BND-EL-10': [10, 8, 12, 6, 9, 7],
    'PAN-ADH-100': [15, 12, 18, 10, 14, 11],
    'GEL-HYD-500': [8, 10, 6, 12, 9, 7],
    'ALC-70-1L': [6, 4, 8, 5, 7, 3],
  };

  const principalQuantities = new Map<string, number>();

  for (const stock of stockSeeds) {
    const productId = products.get(stock.productRef);
    const warehouseId = warehouses.get(stock.warehouseType);
    const locationId = locations.get(stock.warehouseType);

    if (!productId || !warehouseId) {
      throw new Error(`Missing product or warehouse for ${stock.productRef}`);
    }

    if (stock.warehouseType === WarehouseType.PRINCIPAL) {
      principalQuantities.set(stock.productRef, stock.quantity);
    }

    const isPrincipal = stock.warehouseType === WarehouseType.PRINCIPAL;
    const outs = isPrincipal ? (consumptions[stock.productRef] ?? []) : [];
    const totalOut = outs.reduce((sum, value) => sum + value, 0);
    const initialQuantity = stock.quantity + totalOut;
    const baseReference = `SEED-MED-${stock.productRef}-${stock.warehouseType}`;

    const inReference = `${baseReference}-IN`;
    const existingIn = await prisma.stockMovement.findFirst({
      where: { reference: inReference },
    });

    if (!existingIn) {
      await prisma.stockMovement.create({
        data: {
          reference: inReference,
          type: StockMovementType.IN,
          direction: MovementDirection.IN,
          quantity: initialQuantity,
          productId,
          warehouseId,
          locationId,
          reason: 'Réception initiale (stock de démonstration)',
          createdAt: daysAgo(50),
          createdById: stockManager.id,
        },
      });
    }

    for (let index = 0; index < outs.length; index += 1) {
      const outReference = `${baseReference}-OUT-${index + 1}`;
      const existingOut = await prisma.stockMovement.findFirst({
        where: { reference: outReference },
      });

      if (!existingOut) {
        await prisma.stockMovement.create({
          data: {
            reference: outReference,
            type: StockMovementType.OUT,
            direction: MovementDirection.OUT,
            quantity: outs[index],
            productId,
            warehouseId,
            locationId,
            reason: 'Consommation de démonstration',
            createdAt: daysAgo(40 - index * 5),
            createdById: stockManager.id,
          },
        });
      }
    }

    await prisma.stockLevel.upsert({
      where: {
        productId_warehouseId: {
          productId,
          warehouseId,
        },
      },
      update: {
        quantity: stock.quantity,
      },
      create: {
        productId,
        warehouseId,
        quantity: stock.quantity,
      },
    });
  }

  // ============================================================
  // INVENTORY COUNT
  // ============================================================

  const existingCount = await prisma.inventoryCount.findFirst({
    where: {
      warehouseId: principal.id,
      status: 'DRAFT',
    },
  });

  if (!existingCount) {
    const glovesQuantity = principalQuantities.get('GNT-NIT-M') ?? 0;
    const masksQuantity = principalQuantities.get('MSK-CHIR-50') ?? 0;
    const syringesQuantity = principalQuantities.get('SRG-5ML-100') ?? 0;

    await prisma.inventoryCount.create({
      data: {
        warehouseId: principal.id,
        status: 'DRAFT',
        lines: {
          create: [
            {
              productId: products.get('GNT-NIT-M') as number,
              systemQty: glovesQuantity,
              countedQty: glovesQuantity,
              discrepancy: 0,
            },
            {
              productId: products.get('MSK-CHIR-50') as number,
              systemQty: masksQuantity,
              countedQty: masksQuantity - 2,
              discrepancy: -2,
              justification: 'Deux boîtes endommagées lors de la réception',
            },
            {
              productId: products.get('SRG-5ML-100') as number,
              systemQty: syringesQuantity,
              countedQty: syringesQuantity,
              discrepancy: 0,
            },
          ],
        },
      },
    });
  }

  // ============================================================
  // AUDIT LOG
  // ============================================================

  const existingAudit = await prisma.auditLog.findFirst({
    where: {
      action: 'SEED_DATA',
      entity: 'demo',
    },
  });

  if (!existingAudit) {
    await prisma.auditLog.create({
      data: {
        action: 'SEED_DATA',
        entity: 'demo',
        userId: admin.id,
        userEmail: admin.email,
      },
    });
  }

  // ============================================================
  // DONE
  // ============================================================

  console.log('Medical stock demo seed completed successfully.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
