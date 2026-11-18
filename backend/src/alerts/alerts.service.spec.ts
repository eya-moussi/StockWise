import { Test, TestingModule } from '@nestjs/testing';
import { AlertsService } from './alerts.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AlertsService', () => {
  let service: AlertsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      stockLevel: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      stockMovement: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AlertsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<AlertsService>(AlertsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('returns only stock levels below the product minimum threshold', async () => {
    prisma.stockLevel.findMany.mockResolvedValue([
      {
        productId: 1,
        warehouseId: 1,
        quantity: 3,
        product: { id: 1, name: 'Produit A', reference: 'REF-A', minStock: 5 },
        warehouse: { id: 1, name: 'Entrepôt principal' },
      },
      {
        productId: 2,
        warehouseId: 1,
        quantity: 10,
        product: { id: 2, name: 'Produit B', reference: 'REF-B', minStock: 5 },
        warehouse: { id: 1, name: 'Entrepôt principal' },
      },
    ]);
    prisma.stockMovement.findMany.mockResolvedValue([]);

    const result = await service.findAll();

    expect(result.lowStock).toHaveLength(1);
    expect(result.lowStock[0].productName).toBe('Produit A');
    expect(result.lowStock[0].missingQuantity).toBe(2);
  });

  it('returns the 10 most recent movements ordered by date', async () => {
    prisma.stockLevel.findMany.mockResolvedValue([]);
    prisma.stockMovement.findMany.mockResolvedValue([
      {
        id: 1,
        type: 'IN',
        quantity: 5,
        createdAt: new Date('2026-11-18T10:00:00Z'),
        product: { name: 'Produit A' },
        warehouse: { name: 'Entrepôt principal' },
      },
    ]);

    const result = await service.findAll();

    expect(result.recentMovements).toHaveLength(1);
    expect(result.recentMovements[0].type).toBe('IN');
    expect(prisma.stockMovement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 10, orderBy: { createdAt: 'desc' } }),
    );
  });
});
