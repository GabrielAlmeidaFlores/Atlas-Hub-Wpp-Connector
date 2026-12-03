const API_KEY_NOT_FOUND_MESSAGE = 'API key não encontrada';
const API_KEY_LIMIT_MESSAGE = 'Limite de API keys ativas atingido';

export class ApiKeyNotFoundError extends Error {
  constructor(message = API_KEY_NOT_FOUND_MESSAGE) {
    super(message);
    this.name = 'ApiKeyNotFoundError';
  }
}

export class ApiKeyLimitError extends Error {
  constructor(message = API_KEY_LIMIT_MESSAGE) {
    super(message);
    this.name = 'ApiKeyLimitError';
  }
}
