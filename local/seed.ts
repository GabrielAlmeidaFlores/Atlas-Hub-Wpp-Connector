import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { ulid } from 'ulid';
import { hashApiKey } from '@/shared/api-keys/crypto';
import {
  API_KEY_PERMISSION_WRITE,
  API_KEY_PREFIX_LENGTH,
  LOCAL_ADMIN_EMAIL,
  LOCAL_ADMIN_USER_ID,
  LOCAL_API_KEY_NAME,
} from '@/shared/core/constants';
import { API_KEYS_TABLE_NAME, LOCAL_API_KEY } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';

const READY_MESSAGE = 'API key local criada:';
const ERROR_MESSAGE = 'Falha ao criar a seed local.';
const LOCAL_API_KEY_MISSING = 'LOCAL_API_KEY não definida para o ambiente local.';

async function main(): Promise<void> {
  const isLocalApiKeyMissing = LOCAL_API_KEY.length === 0;
  if (isLocalApiKeyMissing) {
    throw new Error(LOCAL_API_KEY_MISSING);
  }

  const tokenHash = hashApiKey(LOCAL_API_KEY);
  const tokenId = ulid();
  const createdAt = new Date().toISOString();
  const prefix = LOCAL_API_KEY.slice(0, API_KEY_PREFIX_LENGTH);

  await getDocumentClient().send(
    new PutCommand({
      TableName: API_KEYS_TABLE_NAME,
      Item: {
        tokenHash,
        tokenId,
        name: LOCAL_API_KEY_NAME,
        ownerId: LOCAL_ADMIN_USER_ID,
        ownerEmail: LOCAL_ADMIN_EMAIL,
        permission: API_KEY_PERMISSION_WRITE,
        prefix,
        createdAt,
      },
    }),
  );
  console.log(READY_MESSAGE, LOCAL_API_KEY);
}

const handleError = (error: unknown): void => {
  const isError = error instanceof Error;
  const message = isError ? error.message : String(error);
  console.error(ERROR_MESSAGE, message);
  process.exitCode = 1;
};

void main().catch(handleError);
