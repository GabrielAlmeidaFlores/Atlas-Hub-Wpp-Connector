'use strict';

class LocalEnvPlugin {
  constructor(serverless) {
    this.serverless = serverless;
    this.hooks = {
      'before:offline:start': () => this.applyLocalEnv(),
      'before:offline:start:init': () => this.applyLocalEnv(),
    };
  }

  resolveEnvValue(key, value) {
    const isCloudFormationReference = value !== null && typeof value === 'object';
    if (!isCloudFormationReference) {
      return value;
    }
    const override = process.env[key];
    const hasOverride = typeof override === 'string' && override.length > 0;
    return hasOverride ? override : value;
  }

  applyLocalEnv() {
    const environment = this.serverless.service.provider.environment;
    if (environment === undefined || environment === null) {
      return;
    }
    for (const [key, value] of Object.entries(environment)) {
      environment[key] = this.resolveEnvValue(key, value);
    }
  }
}

module.exports = LocalEnvPlugin;
