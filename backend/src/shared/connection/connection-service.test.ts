import { describe, expect, it } from 'vitest';
import {
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_PAIRING,
  CONNECTION_STATUS_UNPAIRED,
  PAIRING_QR_GRACE_MS,
  PAIRING_STALE_MS,
  STATE_ATTRIBUTE_EXPIRES_AT,
  STATE_ATTRIBUTE_QR,
  STATE_ATTRIBUTE_STATUS,
  STATE_ATTRIBUTE_UPDATED_AT,
  STATE_PK_AUTH,
  STATE_PK_CONNECTION,
  STATE_PK_PAIRING,
  STATE_SK_QR,
  STATE_SK_STATUS,
} from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

describe('ConnectionService', () => {
  it('persists and reads connection status', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);

    await service.setStatus(CONNECTION_STATUS_PAIRED, {
      phone: '+5511999999999',
      lastConnectedAt: '2026-12-02T18:00:00.000Z',
    });

    const status = await service.getStatus();
    expect(status).toMatchObject({
      status: CONNECTION_STATUS_PAIRED,
      phone: '+5511999999999',
      lastConnectedAt: '2026-12-02T18:00:00.000Z',
    });
    expect(status.pairedAt).toBeDefined();
    expect(status.reconnectedAt).toBeDefined();
    await expect(service.isReady()).resolves.toBe(true);
  });

  it('records reconnectedAt only on the first ready transition', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    await service.setStatus(CONNECTION_STATUS_UNPAIRED);
    await service.setStatus(CONNECTION_STATUS_PAIRED);
    const first = await service.getStatus();
    expect(first.reconnectedAt).toBeDefined();
    await service.setStatus(CONNECTION_STATUS_PAIRED);
    const second = await service.getStatus();
    expect(second.reconnectedAt).toBe(first.reconnectedAt);
  });

  it('persists and reads a pairing QR', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    const expiresAt = new Date(Date.now() + 60_000).toISOString();

    await service.setQr('qr-value', expiresAt);

    await expect(service.getQr()).resolves.toEqual({
      qr: 'qr-value',
      expiresAt,
    });
  });

  it('returns null for an expired QR without deleting the record', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    const expiresAt = new Date(Date.now() - 1_000).toISOString();
    await service.setQr('qr-value', expiresAt);

    await expect(service.getQr()).resolves.toBeNull();
    await expect(repository.get(STATE_PK_PAIRING, STATE_SK_QR)).resolves.toMatchObject({
      value: { [STATE_ATTRIBUTE_QR]: 'qr-value' },
    });
  });

  it('reports unpaired after getQr sees an expired QR beyond the grace period', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    const expiresAt = new Date(Date.now() - PAIRING_QR_GRACE_MS - 1_000).toISOString();
    await repository.put({
      pk: STATE_PK_CONNECTION,
      sk: STATE_SK_STATUS,
      value: {
        [STATE_ATTRIBUTE_STATUS]: CONNECTION_STATUS_PAIRING,
        [STATE_ATTRIBUTE_UPDATED_AT]: new Date().toISOString(),
      },
    });
    await service.setQr('qr-value', expiresAt);

    await expect(service.getQr()).resolves.toBeNull();
    await expect(service.getStatus()).resolves.toEqual({
      status: CONNECTION_STATUS_UNPAIRED,
    });
  });

  it('reports a stale pairing without QR as unpaired without writing', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    const staleUpdatedAt = new Date(Date.now() - PAIRING_STALE_MS - 1_000).toISOString();
    await repository.put({
      pk: STATE_PK_CONNECTION,
      sk: STATE_SK_STATUS,
      value: {
        [STATE_ATTRIBUTE_STATUS]: CONNECTION_STATUS_PAIRING,
        [STATE_ATTRIBUTE_UPDATED_AT]: staleUpdatedAt,
      },
    });

    await expect(service.getStatus()).resolves.toEqual({
      status: CONNECTION_STATUS_UNPAIRED,
    });
    await expect(repository.get(STATE_PK_CONNECTION, STATE_SK_STATUS)).resolves.toMatchObject({
      value: { [STATE_ATTRIBUTE_STATUS]: CONNECTION_STATUS_PAIRING },
    });
  });

  it('keeps pairing when a fresh QR exists', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    const staleUpdatedAt = new Date(Date.now() - PAIRING_STALE_MS - 1_000).toISOString();
    const futureExpiry = new Date(Date.now() + 60_000).toISOString();
    await repository.put({
      pk: STATE_PK_CONNECTION,
      sk: STATE_SK_STATUS,
      value: {
        [STATE_ATTRIBUTE_STATUS]: CONNECTION_STATUS_PAIRING,
        [STATE_ATTRIBUTE_UPDATED_AT]: staleUpdatedAt,
      },
    });
    await repository.put({
      pk: STATE_PK_PAIRING,
      sk: STATE_SK_QR,
      value: {
        [STATE_ATTRIBUTE_QR]: 'qr-value',
        [STATE_ATTRIBUTE_EXPIRES_AT]: futureExpiry,
      },
    });

    await expect(service.getStatus()).resolves.toEqual({
      status: CONNECTION_STATUS_PAIRING,
    });
  });

  it('reports unpaired when the QR expired beyond the grace period', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    const expiredAt = new Date(Date.now() - PAIRING_QR_GRACE_MS - 1_000).toISOString();
    await repository.put({
      pk: STATE_PK_CONNECTION,
      sk: STATE_SK_STATUS,
      value: {
        [STATE_ATTRIBUTE_STATUS]: CONNECTION_STATUS_PAIRING,
        [STATE_ATTRIBUTE_UPDATED_AT]: new Date().toISOString(),
      },
    });
    await repository.put({
      pk: STATE_PK_PAIRING,
      sk: STATE_SK_QR,
      value: {
        [STATE_ATTRIBUTE_QR]: 'qr-value',
        [STATE_ATTRIBUTE_EXPIRES_AT]: expiredAt,
      },
    });

    await expect(service.getStatus()).resolves.toEqual({
      status: CONNECTION_STATUS_UNPAIRED,
    });
  });

  it('keeps pairing when the status was updated recently', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    await repository.put({
      pk: STATE_PK_CONNECTION,
      sk: STATE_SK_STATUS,
      value: {
        [STATE_ATTRIBUTE_STATUS]: CONNECTION_STATUS_PAIRING,
        [STATE_ATTRIBUTE_UPDATED_AT]: new Date().toISOString(),
      },
    });

    await expect(service.getStatus()).resolves.toEqual({
      status: CONNECTION_STATUS_PAIRING,
    });
  });

  it('clears auth, QR and socket lock when deleting a connection', async () => {
    const repository = new MemoryStateRepository();
    const service = new ConnectionService(repository);
    await repository.put({
      pk: STATE_PK_AUTH,
      sk: 'creds',
      value: { secret: 'x' },
    });
    await service.setQr('qr-value', '2026-12-02T18:01:00.000Z');
    await service.setStatus(CONNECTION_STATUS_PAIRED);

    await service.clearPairing();

    await expect(service.getStatus()).resolves.toEqual({
      status: CONNECTION_STATUS_UNPAIRED,
    });
    await expect(service.getQr()).resolves.toBeNull();
    await expect(repository.get(STATE_PK_AUTH, 'creds')).resolves.toBeNull();
  });
});
