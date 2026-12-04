export class NewPasswordRequiredError extends Error {
  constructor() {
    super('Nova senha necessária');
    this.name = 'NewPasswordRequiredError';
  }
}
