/**
 * Build step: gives the fixed English texts of the screens their Telugu from te.json.
 * Only texts written in the source are touched, so names, notes and other data are always shown as they are.
 * A text that is not in te.json stays English. The language is read when the page loads; switching reloads it.
 */
const ATTRIBUTES = /^(title|placeholder|label|aria-label|alt|heading|subtitle|description|text|message|confirmLabel|cancelLabel|hint|emptyText|emptyTitle|help|tooltip|unit|actionLabel)$/;
const PROPERTIES = /^(title|label|heading|subtitle|description|hint|emptyText|confirmLabel|cancelLabel|message|header)$/;
const SPEAKERS = /^(toast(\.\w+)?|confirmDialog|promptDialog|set\w*(Notice|Error|Message|Problem|Status(Text|Message)))$/;
/** What is written inside these goes to the server or into a form, not on the screen */
const DATA_CALLS = /^(api\.|must$|fetch$|JSON\.|useState|useRef|useReducer|localStorage)/;
const clean = (s) => s.replace(/\s+/g, ' ').trim();

const calleeName = (node) => {
  if (!node) return '';
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression') return `${calleeName(node.object)}.${node.property.name || ''}`;
  if (node.type === 'CallExpression') return calleeName(node.callee);
  return '';
};

module.exports = function telugu({ types: t }, { words = {}, seen } = {}) {
  const isTelugu = (s) => /[\u0C00-\u0C7F]/.test(s);
  /** `Delete {0}?` for a template, the text itself for a string */
  const keyOf = (node) => {
    if (node.type === 'StringLiteral') return clean(node.value);
    if (node.type !== 'TemplateLiteral') return '';
    return clean(node.quasis.map((q, i) => q.value.cooked + (i < node.expressions.length ? `{${i}}` : '')).join(''));
  };
  const find = (key, file) => {
    if (!/[A-Za-z]{2}/.test(key.replace(/\{\d+\}/g, '')) || isTelugu(key)) return null;
    if (seen) seen(key, file);
    return Object.prototype.hasOwnProperty.call(words, key) && words[key] !== key ? words[key] : null;
  };
  const build = (telugu, expressions) => {
    if (!expressions.length) return t.stringLiteral(telugu);
    const quasis = [];
    const used = [];
    let rest = 0;
    telugu.replace(/\{(\d+)\}/g, (whole, index, at) => {
      quasis.push(telugu.slice(rest, at));
      used.push(t.cloneNode(expressions[Number(index)]));
      rest = at + whole.length;
      return whole;
    });
    quasis.push(telugu.slice(rest));
    return t.templateLiteral(quasis.map((q, i) => t.templateElement({ raw: q.replace(/[\\`]|\$\{/g, '\\$&'), cooked: q }, i === quasis.length - 1)), used);
  };
  const choose = (state, telugu, english) => {
    state.used = true;
    const node = t.conditionalExpression(t.identifier('__te'), telugu, english);
    node._telugu = true;
    return node;
  };

  /** Is this string shown to a person? Looks up through `a ? 'x' : 'y'` and `a || 'x'`. */
  const isShown = (path) => {
    let child = path;
    let up = path.parentPath;
    while (up && (up.isConditionalExpression() || up.isLogicalExpression() || up.isParenthesizedExpression())) {
      if (up.node._telugu) return false;
      if (up.isConditionalExpression()) {
        if (child.key === 'test') return false;
        const other = up.node[child.key === 'consequent' ? 'alternate' : 'consequent'];
        if (other.type === 'StringLiteral' ? isTelugu(other.value) : other.type === 'TemplateLiteral' && other.quasis.some((q) => isTelugu(q.value.cooked))) return false;
      }
      child = up;
      up = up.parentPath;
    }
    if (!up) return false;
    if (up.isJSXExpressionContainer()) return !up.parentPath.isJSXAttribute() || ATTRIBUTES.test(up.parentPath.node.name.name);
    if (up.isJSXAttribute()) return ATTRIBUTES.test(up.node.name.name);
    if (up.isCallExpression()) return child.listKey === 'arguments' && SPEAKERS.test(calleeName(up.node.callee));
    if (up.isObjectProperty() && child.key === 'value' && PROPERTIES.test(up.node.key.name || '')) {
      return !up.findParent((p) => p.isCallExpression() && DATA_CALLS.test(calleeName(p.node.callee)));
    }
    return false;
  };
  const visitString = (path, state) => {
    if (path.node._done || !isShown(path)) return;
    path.node._done = true;
    const key = keyOf(path.node);
    const telugu = find(key, state.filename);
    if (!telugu) return;
    const cooked = path.node.type === 'StringLiteral' ? path.node.value : path.node.quasis.map((q) => q.value.cooked).join('');
    const spaced = `${/^\s/.test(cooked) ? ' ' : ''}${telugu}${/\s$/.test(cooked) ? ' ' : ''}`;
    const english = t.cloneNode(path.node);
    english._done = true;
    const made = build(spaced, path.node.expressions || []);
    made._done = true;
    const node = choose(state, made, english);
    path.replaceWith(path.parentPath.isJSXAttribute() ? t.jsxExpressionContainer(node) : node);
  };

  return {
    name: 'telugu-texts',
    visitor: {
      Program: {
        exit(path, state) {
          if (!state.used) return;
          path.unshiftContainer('body', t.variableDeclaration('const', [
            t.variableDeclarator(t.identifier('__te'), t.binaryExpression('===', t.callExpression(t.memberExpression(t.identifier('localStorage'), t.identifier('getItem')), [t.stringLiteral('acs_lang')]), t.stringLiteral('te'))),
          ]));
        },
      },
      StringLiteral: visitString,
      TemplateLiteral: visitString,
      JSXText(path, state) {
        const raw = path.node.value;
        const key = clean(raw);
        const holder = path.parentPath.isJSXElement() ? path.parent.openingElement : null;
        // <option>Online</option> without a value sends its text to the server
        if (holder?.name.name === 'option' && !holder.attributes.some((a) => a.name?.name === 'value')) return;
        const telugu = find(key, state.filename);
        if (!telugu) return;
        // JSX drops blank space that contains a line break and keeps the rest
        const before = /^[^\S\n]+(?=\S)/.test(raw) ? ' ' : '';
        const after = /\S[^\S\n]+$/.test(raw) ? ' ' : '';
        const [te, en] = [t.stringLiteral(before + telugu + after), t.stringLiteral(before + key + after)];
        te._done = en._done = true;
        path.replaceWith(t.jsxExpressionContainer(choose(state, te, en)));
      },
    },
  };
};
