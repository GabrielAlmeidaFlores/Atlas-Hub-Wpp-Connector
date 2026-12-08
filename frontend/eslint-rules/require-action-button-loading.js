const BUTTON_COMPONENTS = new Set(['Button', 'IconButton', 'NavButton']);
const LOADING_PROP = 'isLoading';
const SUBMIT_TYPE = 'submit';
const VOID_OPERATOR = 'void';

function getJsxName(node) {
  const name = node.name;
  const isIdentifier = name.type === 'JSXIdentifier';
  return isIdentifier ? name.name : null;
}

function getAttribute(node, attributeName) {
  return node.attributes.find(
    (attribute) =>
      attribute.type === 'JSXAttribute' &&
      attribute.name.type === 'JSXIdentifier' &&
      attribute.name.name === attributeName,
  );
}

function isAsyncFunction(node) {
  const isFunction = node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression';
  return isFunction && node.async === true;
}

function collectAsyncFunctionNames(program) {
  const names = new Set();

  function visit(node) {
    if (node === null || typeof node !== 'object' || typeof node.type !== 'string') {
      return;
    }
    if (node.type === 'FunctionDeclaration' && node.async === true && node.id !== null) {
      names.add(node.id.name);
    }
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init !== null) {
      const init = unwrapExpression(node.init);
      const isAsyncArrow = init.type === 'ArrowFunctionExpression' && init.async === true;
      const isAsyncFunctionExpression = init.type === 'FunctionExpression' && init.async === true;
      const isAsyncCallback =
        init.type === 'CallExpression' &&
        init.callee.type === 'Identifier' &&
        init.callee.name === 'useCallback' &&
        init.arguments.length > 0 &&
        (init.arguments[0].type === 'ArrowFunctionExpression' ||
          init.arguments[0].type === 'FunctionExpression') &&
        init.arguments[0].async === true;
      if (isAsyncArrow || isAsyncFunctionExpression || isAsyncCallback) {
        names.add(node.id.name);
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'parent') {
        continue;
      }
      const value = node[key];
      if (Array.isArray(value)) {
        value.forEach(visit);
        continue;
      }
      if (value !== null && typeof value === 'object' && typeof value.type === 'string') {
        visit(value);
      }
    }
  }

  visit(program);
  return names;
}

function unwrapExpression(node) {
  let current = node;
  while (
    current !== null &&
    (current.type === 'TSAsExpression' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'ChainExpression')
  ) {
    current = current.expression;
  }
  return current;
}

function expressionCallsAsync(node, asyncNames) {
  let found = false;

  function visit(current) {
    if (found || current === null || typeof current !== 'object') {
      return;
    }
    if (typeof current.type !== 'string') {
      return;
    }
    if (current.type === 'FunctionExpression' || current.type === 'ArrowFunctionExpression') {
      return;
    }
    if (current.type === 'AwaitExpression') {
      found = true;
      return;
    }
    if (
      current.type === 'UnaryExpression' &&
      current.operator === VOID_OPERATOR &&
      current.argument.type === 'CallExpression'
    ) {
      found = true;
      return;
    }
    if (
      current.type === 'CallExpression' &&
      current.callee.type === 'Identifier' &&
      asyncNames.has(current.callee.name)
    ) {
      found = true;
      return;
    }
    for (const key of Object.keys(current)) {
      if (key === 'parent') {
        continue;
      }
      const value = current[key];
      if (Array.isArray(value)) {
        value.forEach(visit);
        continue;
      }
      if (value !== null && typeof value === 'object' && typeof value.type === 'string') {
        visit(value);
      }
    }
  }

  visit(node);
  return found;
}

function isAsyncActionHandler(node, asyncNames) {
  const expression = unwrapExpression(node);
  if (expression === null) {
    return false;
  }
  if (expression.type === 'Identifier') {
    return asyncNames.has(expression.name);
  }
  if (expression.type === 'ArrowFunctionExpression' || expression.type === 'FunctionExpression') {
    if (isAsyncFunction(expression)) {
      return true;
    }
    return expressionCallsAsync(expression.body, asyncNames);
  }
  return false;
}

function isSubmitButton(node) {
  const typeAttribute = getAttribute(node, 'type');
  if (typeAttribute === undefined || typeAttribute.value === null) {
    return false;
  }
  const value = typeAttribute.value;
  const isLiteral = value.type === 'Literal' && typeof value.value === 'string';
  return isLiteral && value.value === SUBMIT_TYPE;
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Exige isLoading em botões que executam ações assíncronas ou enviam formulários.',
    },
    messages: {
      missingLoading:
        'Botão que executa uma ação deve declarar {{prop}} para exibir o loading padrão.',
    },
    schema: [],
  },
  create(context) {
    let asyncFunctionNames = new Set();
    const sourceCode = context.sourceCode;

    return {
      Program(node) {
        asyncFunctionNames = collectAsyncFunctionNames(node);
      },
      JSXOpeningElement(node) {
        const componentName = getJsxName(node);
        if (componentName === null || !BUTTON_COMPONENTS.has(componentName)) {
          return;
        }
        const loadingAttribute = getAttribute(node, LOADING_PROP);
        const isLoadingDeclared = loadingAttribute !== undefined;
        if (isLoadingDeclared) {
          return;
        }
        const onClickAttribute = getAttribute(node, 'onClick');
        const hasClickHandler = onClickAttribute !== undefined;
        const performsAsyncAction =
          hasClickHandler &&
          onClickAttribute.value !== null &&
          onClickAttribute.value.type === 'JSXExpressionContainer' &&
          isAsyncActionHandler(onClickAttribute.value.expression, asyncFunctionNames);
        const isSubmit = isSubmitButton(node);
        const requiresLoading = performsAsyncAction || isSubmit;
        if (!requiresLoading) {
          return;
        }
        context.report({
          node: sourceCode.getFirstToken(node) ?? node,
          messageId: 'missingLoading',
          data: { prop: LOADING_PROP },
        });
      },
    };
  },
};
