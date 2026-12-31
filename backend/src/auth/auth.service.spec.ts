import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: any;

  beforeEach(async () => {
    const prismaMock = {
      user: {
        findMany: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: { sign: jest.fn(() => 'mockJwtToken') } },
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
    
    // Stub bcrypt to avoid expensive real hashes in tests
    jest.spyOn(bcrypt, 'compare').mockImplementation(async (a: string, b: string) => a === 'password' && b === 'hashed_password');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('validateUser Tenant Logic', () => {
    it('should throw UnauthorizedException if no user found', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      await expect(service.validateUser('none@none.com', 'password')).rejects.toThrow(UnauthorizedException);
    });

    it('should allow login if email is unique globally', async () => {
      const mockUser = { id: 'u1', email: 'test@pms.local', password: 'hashed_password', tenantId: 'tenant-1', isActive: true };
      prisma.user.findMany.mockResolvedValue([mockUser]);

      const result = await service.validateUser('test@pms.local', 'password');
      expect(result).toEqual(mockUser);
    });

    it('should reject login if email exists across multiple tenants but no tenantId is provided', async () => {
      const mockUsers = [
        { id: 'u1', email: 'overlap@pms.local', password: 'hashed_password', tenantId: 'tenant-1', isActive: true },
        { id: 'u2', email: 'overlap@pms.local', password: 'hashed_password', tenantId: 'tenant-2', isActive: true }
      ];
      prisma.user.findMany.mockResolvedValue(mockUsers);

      await expect(service.validateUser('overlap@pms.local', 'password')).rejects.toThrow(
        'Multiple tenant accounts found. Tenant ID required for login.'
      );
    });

    it('should successfully login overlapping email when explicit tenantId is provided', async () => {
      const mockUser = { id: 'u2', email: 'overlap@pms.local', password: 'hashed_password', tenantId: 'tenant-2', isActive: true };
      
      // When tenantId is passed, findMany receives { email: 'x', tenantId: 'y' } and should hypothetically return only the matching user slice:
      prisma.user.findMany.mockResolvedValue([mockUser]);

      const result = await service.validateUser('overlap@pms.local', 'password', 'tenant-2');
      
      // Verify prisma was called with the tenantId filter
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { email: 'overlap@pms.local', isActive: true, tenantId: 'tenant-2' },
        include: { department: true }
      });
      
      expect(result).toEqual(mockUser);
    });
  });
});
