import { randomInt } from 'node:crypto';
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';

const DEFAULT_REGION = 'sa-east-1';
const ADMIN_GROUP = 'ADMIN_MASTER';
const PASSWORD_LENGTH = 16;
const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWERCASE = 'abcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%&*';
const ALL_CHARACTERS = `${UPPERCASE}${LOWERCASE}${DIGITS}${SYMBOLS}`;
const ENV_REGION = 'REGION';
const ENV_POOL_ID = 'POOL_ID';
const ENV_ADMIN_EMAIL = 'ADMIN_EMAIL';
const ENV_GITHUB_ACTIONS = 'GITHUB_ACTIONS';
const GITHUB_ACTIONS_TRUE = 'true';
const EMAIL_ATTRIBUTE = 'email';
const EMAIL_VERIFIED_ATTRIBUTE = 'email_verified';
const EMAIL_VERIFIED_VALUE = 'true';
const MESSAGE_ACTION_SUPPRESS = 'SUPPRESS';
const USERNAME_EXISTS_ERROR = 'UsernameExistsException';
const MISSING_CONFIGURATION = 'POOL_ID e ADMIN_EMAIL são obrigatórios';
const INVALID_CHARACTER_SET = 'Conjunto de caracteres inválido';
const ADMIN_ALREADY_EXISTS = 'Admin master já existe';
const ADMIN_CREATED = 'Admin Master criado com sucesso';
const PASSWORD_ADDED_TO_GROUP = 'Admin master adicionado ao grupo';
const TEMP_PASSWORD_LABEL = 'Senha temporária';
const ERROR_LABEL = 'Erro';
const MASK_PREFIX = '::add-mask::';
const LINE_BREAK = '\n';
const EMPTY_STRING = '';

function envValue(name: string): string {
  const value = process.env[name];
  return value ?? EMPTY_STRING;
}

function writeLine(message: string): void {
  process.stdout.write(`${message}${LINE_BREAK}`);
}

function randomCharacter(characters: string): string {
  const isInvalidSet = characters.length === 0;
  if (isInvalidSet) {
    throw new Error(INVALID_CHARACTER_SET);
  }
  const index = randomInt(characters.length);
  const value = characters[index];
  const isMissing = value === undefined;
  if (isMissing) {
    throw new Error(INVALID_CHARACTER_SET);
  }
  return value;
}

function generateTemporaryPassword(): string {
  const required: string[] = [
    randomCharacter(UPPERCASE),
    randomCharacter(LOWERCASE),
    randomCharacter(DIGITS),
    randomCharacter(SYMBOLS),
  ];
  const remainingLength = PASSWORD_LENGTH - required.length;
  let index = 0;
  const startsBelowLimit = index < remainingLength;
  let hasRemainingCharacters = startsBelowLimit;
  while (hasRemainingCharacters) {
    required.push(randomCharacter(ALL_CHARACTERS));
    index += 1;
    const isBelowLimit = index < remainingLength;
    hasRemainingCharacters = isBelowLimit;
  }
  return required.join(EMPTY_STRING);
}

function maskGitHubValue(value: string): void {
  const isGitHubActions = envValue(ENV_GITHUB_ACTIONS) === GITHUB_ACTIONS_TRUE;
  const hasValue = value.length > 0;
  const shouldMask = isGitHubActions && hasValue;
  if (shouldMask) {
    writeLine(`${MASK_PREFIX}${value}`);
  }
}

async function main(): Promise<void> {
  const region = envValue(ENV_REGION) || DEFAULT_REGION;
  const poolId = envValue(ENV_POOL_ID);
  const email = envValue(ENV_ADMIN_EMAIL);
  const isConfigurationMissing = poolId.length === 0 || email.length === 0;
  if (isConfigurationMissing) {
    throw new Error(MISSING_CONFIGURATION);
  }

  const cognito = new CognitoIdentityProviderClient({ region });
  writeLine(`Criando admin master: ${email}`);
  const temporaryPassword = generateTemporaryPassword();
  let isCreated = false;

  try {
    await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: poolId,
        Username: email,
        UserAttributes: [
          { Name: EMAIL_ATTRIBUTE, Value: email },
          { Name: EMAIL_VERIFIED_ATTRIBUTE, Value: EMAIL_VERIFIED_VALUE },
        ],
        TemporaryPassword: temporaryPassword,
        MessageAction: MESSAGE_ACTION_SUPPRESS,
      }),
    );
    isCreated = true;
  } catch (error) {
    const isExistingUser = error instanceof Error && error.name === USERNAME_EXISTS_ERROR;
    const shouldRethrow = !isExistingUser;
    if (shouldRethrow) {
      throw error;
    }
    writeLine(`${ADMIN_ALREADY_EXISTS}: ${email}`);
  }

  await cognito.send(
    new AdminAddUserToGroupCommand({
      UserPoolId: poolId,
      Username: email,
      GroupName: ADMIN_GROUP,
    }),
  );

  if (isCreated) {
    maskGitHubValue(temporaryPassword);
    writeLine(ADMIN_CREATED);
    writeLine(`  E-mail: ${email}`);
    writeLine(`  ${TEMP_PASSWORD_LABEL}: ${temporaryPassword}`);
  } else {
    writeLine(`${PASSWORD_ADDED_TO_GROUP}: ${ADMIN_GROUP}`);
  }
}

const handleError = (error: unknown): void => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${ERROR_LABEL}: ${message}${LINE_BREAK}`);
  process.exitCode = 1;
};

void main().catch(handleError);
