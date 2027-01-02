import { NotFoundException } from '@nestjs/common';
import { MachinesService } from './machines.service';

function createPrismaStub() {
  return {
    machine: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(({ where, data }) =>
        Promise.resolve({ id: where.id, name: 'CNC-1', code: 'M-CNC-01', ...data }),
      ),
      create: jest.fn(),
      delete: jest.fn(),
    },
    machineCapacity: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    itemWorkflowStep: {
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    alert: {
      create: jest.fn().mockResolvedValue({ id: 'alert-1' }),
    },
  };
}

describe('MachinesService', () => {
  it('throws NotFoundException when machine does not exist', async () => {
    const prisma = createPrismaStub();
    const service = new MachinesService(prisma as any);

    await expect(service.findOne('missing', 't-1')).rejects.toThrow(NotFoundException);
  });

  it('computes free minutes and utilization percentage accurately', async () => {
    const prisma = createPrismaStub();
    prisma.machine.findFirst.mockResolvedValue({ id: 'm-1', name: 'Beam Saw', code: 'BS-01' });
    prisma.machineCapacity.findMany.mockResolvedValue([
      {
        date: new Date('2027-01-10'),
        availableMinutes: 480,
        bookedMinutes: 240,
        efficiencyFactor: 0.8, // 384 effective mins
        downtimeMinutes: 44,
      },
      {
        date: new Date('2027-01-11'),
        availableMinutes: 0,
        bookedMinutes: 0,
        efficiencyFactor: 1,
        downtimeMinutes: 0,
      },
    ]);
    const service = new MachinesService(prisma as any);

    const res = await service.getAvailability('m-1', 't-1', '2027-01-10', '2027-01-11');

    expect(res.capacities[0].freeMinutes).toBe(100);
    expect(res.capacities[0].utilizationPercent).toBe(63);
    expect(res.capacities[1].freeMinutes).toBe(0);
    expect(res.capacities[1].utilizationPercent).toBe(0);
  });

  it('auto-pauses IN_PROGRESS steps and creates a CRITICAL alert on MAINTENANCE', async () => {
    const prisma = createPrismaStub();
    const service = new MachinesService(prisma as any);

    const updated = await service.updateStatus('m-1', 'MAINTENANCE', 't-1');

    expect(updated.status).toBe('MAINTENANCE');
    expect(prisma.itemWorkflowStep.updateMany).toHaveBeenCalledWith({
      where: { assignedMachineId: 'm-1', status: 'IN_PROGRESS' },
      data: { status: 'DELAYED', notes: 'Auto-paused: Machine entered MAINTENANCE mode' },
    });
    expect(prisma.alert.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 't-1',
          type: 'MACHINE_DOWN',
          severity: 'CRITICAL',
        }),
      }),
    );
  });

  it('maps UI OFFLINE status to INACTIVE without creating a downtime alert', async () => {
    const prisma = createPrismaStub();
    const service = new MachinesService(prisma as any);

    const updated = await service.updateStatus('m-1', 'OFFLINE', 't-1');

    expect(updated.status).toBe('INACTIVE');
    expect(prisma.itemWorkflowStep.updateMany).not.toHaveBeenCalled();
    expect(prisma.alert.create).not.toHaveBeenCalled();
  });
});
