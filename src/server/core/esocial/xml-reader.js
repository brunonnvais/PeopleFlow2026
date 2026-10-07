// F41 — Leitor de XML mínimo e SEGURO, sem dependência: elementos, atributos, texto, CDATA, comentários e entidades padrão.
// [DECISÃO TÉCNICA DE SEGURANÇA] DOCTYPE/ENTITY são recusados (sem DTD, sem entidade externa: evita XXE e "billion laughs"); limite de tamanho.
// Prefixos de namespace são descartados (eSocial usa namespace por evento). Não valida esquema (XSD) nem assinatura (P-29).
import { ValidationError } from '../shared/errors.js';

export const MAX_XML_LENGTH = 2_000_000;

const malformed = () => new ValidationError('xml-malformed', 'O arquivo não é um XML válido.', { field: 'arquivo' });
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const localName = (name) => name.slice(name.indexOf(':') + 1);

function decode(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);|&/g, (match, entity) => {
    if (entity === undefined) {
      throw malformed();
    }

    if (entity.startsWith('#x')) {
      return String.fromCodePoint(parseInt(entity.slice(2), 16));
    }

    if (entity.startsWith('#')) {
      return String.fromCodePoint(Number(entity.slice(1)));
    }

    if (!Object.hasOwn(ENTITIES, entity)) {
      throw malformed();
    }

    return ENTITIES[entity];
  });
}

function parseAttributes(source) {
  const attributes = {};
  const pattern = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const match of source.matchAll(pattern)) {
    attributes[localName(match[1])] = decode(match[2] ?? match[3]);
  }

  if (source.replace(pattern, '').trim() !== '') {
    throw malformed();
  }

  return attributes;
}

/**
 * @typedef {{ name: string, attributes: Record<string, string>, children: XmlNode[], text: string }} XmlNode
 * @param {string} input
 * @returns {XmlNode}
 */
export function parseXml(input) {
  if (typeof input !== 'string' || input.length === 0) {
    throw malformed();
  }

  if (input.length > MAX_XML_LENGTH) {
    throw new ValidationError('xml-too-large', 'O XML excede o tamanho máximo.', { field: 'arquivo' });
  }

  if (/<!DOCTYPE|<!ENTITY/i.test(input)) {
    throw new ValidationError('xml-dtd-forbidden', 'XML com DOCTYPE ou ENTITY não é aceito.', { field: 'arquivo' });
  }

  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const stack = [];
  let root = null;
  let index = 0;

  const appendText = (value) => {
    if (stack.length > 0) {
      stack.at(-1).text += value;
    } else if (value.trim() !== '') {
      throw malformed();
    }
  };

  while (index < text.length) {
    const open = text.indexOf('<', index);
    if (open === -1) {
      appendText(decode(text.slice(index)));
      break;
    }

    if (open > index) {
      appendText(decode(text.slice(index, open)));
    }

    if (text.startsWith('<?', open)) {
      const end = text.indexOf('?>', open);
      if (end === -1) throw malformed();
      index = end + 2;
    } else if (text.startsWith('<!--', open)) {
      const end = text.indexOf('-->', open);
      if (end === -1) throw malformed();
      index = end + 3;
    } else if (text.startsWith('<![CDATA[', open)) {
      const end = text.indexOf(']]>', open);
      if (end === -1 || stack.length === 0) throw malformed();
      stack.at(-1).text += text.slice(open + 9, end);
      index = end + 3;
    } else if (text.startsWith('</', open)) {
      const end = text.indexOf('>', open);
      if (end === -1) throw malformed();
      const name = localName(text.slice(open + 2, end).trim());
      const node = stack.pop();
      if (!node || node.name !== name) throw malformed();
      node.text = node.text.trim();
      if (stack.length === 0) {
        if (root) throw malformed();
        root = node;
      }

      index = end + 1;
    } else {
      const end = text.indexOf('>', open);
      if (end === -1) throw malformed();
      const selfClosing = text[end - 1] === '/';
      const body = text.slice(open + 1, selfClosing ? end - 1 : end);
      const nameMatch = /^([A-Za-z_][\w.:-]*)/.exec(body);
      if (!nameMatch) throw malformed();
      const node = { name: localName(nameMatch[1]), attributes: parseAttributes(body.slice(nameMatch[1].length)), children: [], text: '' };
      if (stack.length > 0) {
        stack.at(-1).children.push(node);
      } else if (root) {
        throw malformed();
      }

      if (selfClosing) {
        if (stack.length === 0) root = node;
      } else {
        stack.push(node);
      }

      index = end + 1;
    }
  }

  if (stack.length > 0 || !root) {
    throw malformed();
  }

  return root;
}

/** O próprio nó ou o primeiro descendente (busca em profundidade) que satisfaz o critério. */
export function findFirstWhere(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children) {
    const found = findFirstWhere(child, predicate);
    if (found) return found;
  }

  return null;
}

/** Primeiro descendente com o nome local informado. */
export function findFirst(node, name) {
  return findFirstWhere(node, (candidate) => candidate !== node && candidate.name === name);
}

/** Filho direto pelo caminho "a/b/c". */
export function childAt(node, path) {
  return path.split('/').reduce((current, name) => current?.children.find((child) => child.name === name) ?? null, node);
}

/** Texto pelo caminho; null se ausente ou vazio. */
export function textAt(node, path) {
  const found = childAt(node, path);
  return found && found.text !== '' ? found.text : null;
}

/** Filhos diretos com o nome local informado. */
export function childrenNamed(node, name) {
  return node?.children.filter((child) => child.name === name) ?? [];
}
