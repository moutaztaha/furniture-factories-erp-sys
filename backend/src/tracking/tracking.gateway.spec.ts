import { Test, TestingModule } from '@nestjs/testing';
import { TrackingGateway } from './tracking.gateway';
import { JwtService } from '@nestjs/jwt';
import { Logger } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';

describe('TrackingGateway', () => {
  let gateway: TrackingGateway;
  let jwtService: any;

  beforeEach(async () => {
    const jwtMock = {
      verify: jest.fn(),
    };

    const settingsMock = {
      isAlertBroadcastEnabledForTenant: jest.fn().mockResolvedValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrackingGateway,
        { provide: JwtService, useValue: jwtMock },
        { provide: SettingsService, useValue: settingsMock },
      ],
    }).compile();

    gateway = module.get<TrackingGateway>(TrackingGateway);
    jwtService = module.get<JwtService>(JwtService);
    
    // Surpress logger warnings for clean test output
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Connection Security Handshake', () => {

    it('should maliciously disconnect a client without an auth token', () => {
      const clientMock: any = {
        id: 'bad-client',
        handshake: { auth: {} },
        data: {},
        disconnect: jest.fn(),
      };

      gateway.handleConnection(clientMock);

      expect(jwtService.verify).not.toHaveBeenCalled();
      expect(clientMock.disconnect).toHaveBeenCalled();
    });

    it('should maliciously disconnect a client with an invalid token signature', () => {
      const clientMock: any = {
        id: 'bad-client',
        handshake: { auth: { token: 'invalid_fraud_string' } },
        data: {},
        disconnect: jest.fn(),
      };

      // Simulator throw invalid signature
      jwtService.verify.mockImplementation(() => { throw new Error('Invalid signature'); });

      gateway.handleConnection(clientMock);
      expect(clientMock.disconnect).toHaveBeenCalled();
    });

    it('should allow a valid token and join the authorized tenant socket room', () => {
      const clientMock: any = {
        id: 'good-client',
        handshake: { auth: { token: 'valid.jwt.string' } },
        data: {},
        join: jest.fn(),
        disconnect: jest.fn(),
      };

      jwtService.verify.mockReturnValue({ sub: 'user-1', tenantId: 'tenant-123' });

      gateway.handleConnection(clientMock);

      expect(clientMock.disconnect).not.toHaveBeenCalled();
      expect(clientMock.data.user.tenantId).toBe('tenant-123');
      expect(clientMock.join).toHaveBeenCalledWith('tenant-123'); // Assert hermetic boundary injection
    });

  });
});
