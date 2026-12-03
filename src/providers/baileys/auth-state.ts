import {
  BufferJSON,
  initAuthCreds,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataSet,
  type SignalDataTypeMap,
  type SignalKeyStore,
} from '@whiskeysockets/baileys';
import {
  AUTH_DATA_FIELD,
  AUTH_KEY_PREFIX,
  KEY_SEPARATOR,
  STATE_PK_AUTH,
  STATE_SK_CREDS,
  TYPEOF_STRING,
} from '@/shared/core/constants';
import type { StateRepository } from '@/shared/state/state-repository';

export interface DynamoDbAuthState {
  readonly state: AuthenticationState;
  readonly saveCreds: () => Promise<void>;
}

function keySk(type: string, id: string): string {
  return `${AUTH_KEY_PREFIX}${KEY_SEPARATOR}${type}${KEY_SEPARATOR}${id}`;
}

function readSerialized(recordValue: unknown): string | null {
  const data = (recordValue as Record<string, unknown> | null)?.[AUTH_DATA_FIELD];
  const isString = typeof data === TYPEOF_STRING;
  const isMissing = !isString;
  if (isMissing) {
    return null;
  }
  return data as string;
}

export async function createDynamoDbAuthState(
  stateRepository: StateRepository,
): Promise<DynamoDbAuthState> {
  const credsRecord = await stateRepository.get(STATE_PK_AUTH, STATE_SK_CREDS);
  const serializedCreds = credsRecord === null ? null : readSerialized(credsRecord.value);
  const creds: AuthenticationCreds =
    serializedCreds === null
      ? initAuthCreds()
      : (JSON.parse(serializedCreds, BufferJSON.reviver) as AuthenticationCreds);

  const saveCreds = async (): Promise<void> => {
    const serialized = JSON.stringify(creds, BufferJSON.replacer);
    await stateRepository.put({
      pk: STATE_PK_AUTH,
      sk: STATE_SK_CREDS,
      value: { [AUTH_DATA_FIELD]: serialized },
    });
  };

  const keys: SignalKeyStore = {
    async get(type, ids): Promise<Record<string, SignalDataTypeMap[typeof type]>> {
      const result: Record<string, SignalDataTypeMap[typeof type]> = {};
      for (const id of ids) {
        const record = await stateRepository.get(STATE_PK_AUTH, keySk(type, id));
        const serialized = record === null ? null : readSerialized(record.value);
        const isSerializedMissing = serialized === null;
        if (isSerializedMissing) {
          continue;
        }
        result[id] = JSON.parse(serialized, BufferJSON.reviver) as SignalDataTypeMap[typeof type];
      }
      return result;
    },
    async set(data: SignalDataSet): Promise<void> {
      for (const [type, entries] of Object.entries(data)) {
        for (const [id, value] of Object.entries(entries)) {
          const isValueNull = value === null;
          if (isValueNull) {
            await stateRepository.delete(STATE_PK_AUTH, keySk(type, id));
            continue;
          }
          const serialized = JSON.stringify(value, BufferJSON.replacer);
          await stateRepository.put({
            pk: STATE_PK_AUTH,
            sk: keySk(type, id),
            value: { [AUTH_DATA_FIELD]: serialized },
          });
        }
      }
    },
    async clear(): Promise<void> {
      await stateRepository.deleteByPk(STATE_PK_AUTH);
    },
  };

  return {
    state: { creds, keys },
    saveCreds,
  };
}
