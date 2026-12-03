const ENDPOINT_EXISTS_MESSAGE = 'Endpoint já existe';
const ENDPOINT_NOT_FOUND_MESSAGE = 'Endpoint não encontrado';
const ENDPOINT_LIMIT_MESSAGE = 'Limite de endpoints atingido';
const ENDPOINT_RATE_LIMIT_MESSAGE = 'Limite de requisições excedido';
const ENDPOINT_MAPPING_MESSAGE = 'Payload inválido';

export class EndpointExistsError extends Error {
  constructor(message = ENDPOINT_EXISTS_MESSAGE) {
    super(message);
    this.name = 'EndpointExistsError';
  }
}

export class EndpointNotFoundError extends Error {
  constructor(message = ENDPOINT_NOT_FOUND_MESSAGE) {
    super(message);
    this.name = 'EndpointNotFoundError';
  }
}

export class EndpointLimitError extends Error {
  constructor(message = ENDPOINT_LIMIT_MESSAGE) {
    super(message);
    this.name = 'EndpointLimitError';
  }
}

export class EndpointRateLimitError extends Error {
  constructor(message = ENDPOINT_RATE_LIMIT_MESSAGE) {
    super(message);
    this.name = 'EndpointRateLimitError';
  }
}

export class EndpointMappingError extends Error {
  readonly fields: readonly { readonly field: string; readonly message: string }[];

  constructor(fields: readonly { readonly field: string; readonly message: string }[]) {
    super(fields[0]?.message ?? ENDPOINT_MAPPING_MESSAGE);
    this.name = 'EndpointMappingError';
    this.fields = fields;
  }
}
