import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({}),
      },
      role: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('returns all users ordered by creation date', async () => {
    // Simule deux utilisateurs avec leur rôle.
    prisma.user.findMany.mockResolvedValue([
      { id: 1, fullName: 'Alice', email: 'alice@test.com', roleId: 1, createdAt: new Date(), updatedAt: new Date(), role: { id: 1, name: 'ADMIN' } },
      { id: 2, fullName: 'Bob', email: 'bob@test.com', roleId: 2, createdAt: new Date(), updatedAt: new Date(), role: { id: 2, name: 'STOCK_MANAGER' } },
    ]);

    const result = await service.findAll();

    expect(result).toHaveLength(2);
    expect(result[0].roleName).toBe('ADMIN');
    expect(result[1].roleName).toBe('STOCK_MANAGER');
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { createdAt: 'desc' } }),
    );
  });

  it('finds a user by id', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 1, fullName: 'Alice', email: 'alice@test.com', roleId: 1, createdAt: new Date(), updatedAt: new Date(), role: { id: 1, name: 'ADMIN' },
    });

    const result = await service.findOne(1);

    expect(result.email).toBe('alice@test.com');
    expect(result.roleName).toBe('ADMIN');
  });

  it('throws NotFoundException when user is not found', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.findOne(999)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates a user with a hashed password', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.role.findUnique.mockResolvedValue({ id: 2, name: 'STOCK_MANAGER' });
    prisma.user.create.mockResolvedValue({
      id: 4, fullName: 'Carol', email: 'carol@test.com', roleId: 2, createdAt: new Date(), updatedAt: new Date(), role: { id: 2, name: 'STOCK_MANAGER' },
    });

    const result = await service.create({
      fullName: 'Carol',
      email: 'carol@test.com',
      password: 'Password123',
      roleId: 2,
    });

    expect(result.roleName).toBe('STOCK_MANAGER');
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          fullName: 'Carol',
          email: 'carol@test.com',
          roleId: 2,
          passwordHash: expect.any(String),
        }),
      }),
    );
    const createArg = prisma.user.create.mock.calls[0][0] as {
      data: { passwordHash: string };
    };
    expect(createArg.data.passwordHash).not.toBe('Password123');
  });

  it('rejects user creation when email is already used', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 1 });

    await expect(
      service.create({
        fullName: 'Carol',
        email: 'taken@test.com',
        password: 'Password123',
        roleId: 2,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('updates a user role when the role exists', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 1 });
    prisma.role.findUnique.mockResolvedValue({ id: 2, name: 'STOCK_MANAGER' });
    prisma.user.update.mockResolvedValue({
      id: 1, fullName: 'Alice', email: 'alice@test.com', roleId: 2, createdAt: new Date(), updatedAt: new Date(), role: { id: 2, name: 'STOCK_MANAGER' },
    });

    const result = await service.updateRole(1, { roleId: 2 });

    expect(result.roleName).toBe('STOCK_MANAGER');
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { roleId: 2 } }),
    );
  });

  it('rejects update role when role does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 1 });
    prisma.role.findUnique.mockResolvedValue(null);

    await expect(service.updateRole(1, { roleId: 99 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects email update if already used by another user', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({ id: 1 }) // ensureUserExists
      .mockResolvedValueOnce({ id: 2, email: 'taken@test.com' }); // email conflict

    await expect(
      service.update(1, { email: 'taken@test.com' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('deletes a user after checking existence', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 1 });

    await service.remove(1);

    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 1 } });
  });
});
