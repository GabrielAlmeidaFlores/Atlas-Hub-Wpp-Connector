'use strict';

const path = require('node:path');

const ALIAS_PREFIX = '@/';
const SOURCE_DIR = path.resolve(__dirname, '..', 'src');

const sourceAliasPlugin = {
  name: 'atlas-source-alias',
  setup(build) {
    build.onResolve({ filter: /^@\// }, async (args) => {
      const relativePath = args.path.slice(ALIAS_PREFIX.length);
      const target = path.join(SOURCE_DIR, relativePath);
      const result = await build.resolve(target, {
        kind: args.kind,
        resolveDir: SOURCE_DIR,
      });
      if (result.errors.length > 0) {
        return { errors: result.errors };
      }
      return { path: result.path };
    });
  },
};

module.exports = [sourceAliasPlugin];
