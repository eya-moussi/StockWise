import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('UsersController', () => {
  let controller: UsersController;

  // Mock du service pour isoler le contrôleur lors des tests.
  const mockUsersService = {
    findAll: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue({}),
    findByEmail: jest.fn().mockResolvedValue({}),
    create: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
    updateRole: jest.fn().mockResolvedValue({}),
    remove: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  // Vérifie que les endpoints d'administration requièrent bien le rôle ADMIN.
  // Cela prouve que la protection RBAC est en place côté contrôleur.
  it.each([
    ['findAll'],
    ['findOne'],
    ['create'],
    ['update'],
    ['updateRole'],
    ['remove'],
  ] as const)('method %s requires ADMIN role', (methodName) => {
    const roles = Reflect.getMetadata('roles', controller[methodName]);
    expect(roles).toContain('ADMIN');
  });

  // L'endpoint 'me' doit rester accessible à tout utilisateur authentifié,
  // donc il ne doit pas avoir de restriction de rôle ADMIN.
  it('method findMe is not restricted to ADMIN', () => {
    const roles = Reflect.getMetadata('roles', controller.findMe);
    expect(roles).toBeUndefined();
  });
});
