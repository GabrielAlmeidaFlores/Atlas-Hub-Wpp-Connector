const FUNCTION_BOUNDARIES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'Program',
]);

const COMPARISON_OPERATORS = new Set([
  '==',
  '===',
  '!=',
  '!==',
  '<',
  '<=',
  '>',
  '>=',
  'instanceof',
  'in',
]);

const MAGIC_NUMBER_ALLOWED = new Set([0, 1]);

function isInsideConstInitializer(node) {
  let child = node;
  let current = node.parent;

  while (current !== null && current !== undefined) {
    if (current.type === 'VariableDeclarator' && current.init === child) {
      return (
        current.parent !== null && current.parent !== undefined && current.parent.kind === 'const'
      );
    }
    if (FUNCTION_BOUNDARIES.has(current.type)) {
      return false;
    }
    child = current;
    current = current.parent;
  }

  return false;
}

function isInsideAssignment(node) {
  let child = node;
  let current = node.parent;

  while (current !== null && current !== undefined) {
    if (current.type === 'AssignmentExpression' && current.right === child) {
      return true;
    }
    if (FUNCTION_BOUNDARIES.has(current.type)) {
      return false;
    }
    child = current;
    current = current.parent;
  }

  return false;
}

function isInsideNamedValue(node) {
  return isInsideConstInitializer(node) || isInsideAssignment(node);
}

function isTypePosition(node) {
  return (
    node.parent?.type === 'TSLiteralType' ||
    node.parent?.type === 'TSEnumMember' ||
    node.parent?.type === 'TSEnumDeclaration'
  );
}

function isModuleSource(node) {
  const parentType = node.parent?.type;
  return (
    parentType === 'ImportDeclaration' ||
    parentType === 'ExportNamedDeclaration' ||
    parentType === 'ExportAllDeclaration' ||
    parentType === 'ImportExpression'
  );
}

function isPropertyKey(node) {
  const parent = node.parent;
  return parent?.type === 'Property' && parent.key === node && parent.computed !== true;
}

function isMemberProperty(node) {
  const parent = node.parent;
  return (
    (parent?.type === 'MemberExpression' || parent?.type === 'OptionalMemberExpression') &&
    parent.property === node &&
    parent.computed === true
  );
}

function isDirective(node) {
  return node.parent?.type === 'ExpressionStatement' && node.parent.directive === node.value;
}

const noMagicNumbers = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow numeric literals outside named constants.',
    },
    schema: [],
    messages: {
      magicNumber:
        'Magic number {{value}} is not allowed. Extract it into a named constant or configuration value.',
    },
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value !== 'number') {
          return;
        }
        if (MAGIC_NUMBER_ALLOWED.has(node.value)) {
          return;
        }
        if (isTypePosition(node) || isInsideNamedValue(node)) {
          return;
        }
        context.report({
          node,
          messageId: 'magicNumber',
          data: { value: String(node.value) },
        });
      },
    };
  },
};

const noMagicStrings = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow string literals outside named constants and structural keys.',
    },
    schema: [],
    messages: {
      magicString:
        'Magic string {{value}} is not allowed. Extract it into a named constant or configuration value.',
    },
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value !== 'string') {
          return;
        }
        if (
          isTypePosition(node) ||
          isModuleSource(node) ||
          isPropertyKey(node) ||
          isMemberProperty(node) ||
          isDirective(node) ||
          isInsideNamedValue(node)
        ) {
          return;
        }
        context.report({
          node,
          messageId: 'magicString',
          data: { value: JSON.stringify(node.value) },
        });
      },
    };
  },
};

function isSimpleReference(node) {
  return node.type === 'Identifier' || node.type === 'MemberExpression';
}

function isHandledByExpressionRule(node) {
  if (node.type === 'BinaryExpression') {
    return COMPARISON_OPERATORS.has(node.operator);
  }
  if (node.type === 'LogicalExpression') {
    return node.operator !== '??';
  }
  return node.type === 'UnaryExpression' && node.operator === '!';
}

const requireNamedConditions = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require conditions and validations to be stored in named variables.',
    },
    schema: [],
    messages: {
      namedCondition:
        'Store this condition in a named boolean variable before using it in control flow.',
      namedValidation:
        'Store this validation in a named boolean variable instead of using it inline.',
    },
  },
  create(context) {
    function checkValidation(node) {
      if (!isHandledByExpressionRule(node)) {
        return;
      }
      if (isInsideNamedValue(node)) {
        return;
      }
      context.report({ node, messageId: 'namedValidation' });
    }

    function checkTest(node) {
      if (node === null || node === undefined) {
        return;
      }
      if (isInsideNamedValue(node)) {
        return;
      }
      if (isSimpleReference(node)) {
        return;
      }
      if (isHandledByExpressionRule(node)) {
        return;
      }
      context.report({ node, messageId: 'namedCondition' });
    }

    return {
      BinaryExpression: checkValidation,
      LogicalExpression: checkValidation,
      UnaryExpression: checkValidation,
      IfStatement(node) {
        checkTest(node.test);
      },
      WhileStatement(node) {
        checkTest(node.test);
      },
      DoWhileStatement(node) {
        checkTest(node.test);
      },
      ForStatement(node) {
        checkTest(node.test);
      },
      ConditionalExpression(node) {
        checkTest(node.test);
      },
    };
  },
};

function unwrapExpression(node) {
  if (
    node.type === 'TSAsExpression' ||
    node.type === 'TSTypeAssertion' ||
    node.type === 'TSNonNullExpression' ||
    node.type === 'TSInstantiationExpression'
  ) {
    return unwrapExpression(node.expression);
  }
  return node;
}

const noInlineFunctionArguments = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow function expressions passed directly as call arguments.',
    },
    schema: [],
    messages: {
      inlineFunction:
        'Assign this function to a named variable and pass that variable instead of an inline function.',
    },
  },
  create(context) {
    function checkArguments(node) {
      for (const argument of node.arguments) {
        if (argument.type === 'SpreadElement') {
          continue;
        }
        const inner = unwrapExpression(argument);
        if (inner.type === 'ArrowFunctionExpression' || inner.type === 'FunctionExpression') {
          context.report({ node: inner, messageId: 'inlineFunction' });
        }
      }
    }

    return {
      CallExpression: checkArguments,
      NewExpression: checkArguments,
    };
  },
};

const RELATIVE_PREFIXES = ['./', '../'];

function isRelativeSource(value) {
  return (
    value === '.' || value === '..' || RELATIVE_PREFIXES.some((prefix) => value.startsWith(prefix))
  );
}

const noRelativeImports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow relative imports and require the @/ alias.',
    },
    schema: [],
    messages: {
      relativeImport: 'Relative import {{value}} is not allowed. Use the "@/..." alias instead.',
    },
  },
  create(context) {
    function checkSource(node) {
      if (node === null || node === undefined || node.type !== 'Literal') {
        return;
      }
      if (typeof node.value !== 'string') {
        return;
      }
      if (!isRelativeSource(node.value)) {
        return;
      }
      context.report({
        node,
        messageId: 'relativeImport',
        data: { value: JSON.stringify(node.value) },
      });
    }

    function checkRequire(node) {
      const isRequireCall = node.callee.type === 'Identifier' && node.callee.name === 'require';
      if (!isRequireCall) {
        return;
      }
      checkSource(node.arguments[0]);
    }

    return {
      ImportDeclaration(node) {
        checkSource(node.source);
      },
      ExportNamedDeclaration(node) {
        checkSource(node.source);
      },
      ExportAllDeclaration(node) {
        checkSource(node.source);
      },
      ImportExpression(node) {
        checkSource(node.source);
      },
      CallExpression: checkRequire,
    };
  },
};

export default {
  rules: {
    'no-magic-numbers': noMagicNumbers,
    'no-magic-strings': noMagicStrings,
    'require-named-conditions': requireNamedConditions,
    'no-inline-function-arguments': noInlineFunctionArguments,
    'no-relative-imports': noRelativeImports,
  },
};
