// Entrega dos arquivos do front-end (JavaScript puro + CSS), sem framework.
// Protegido contra path traversal; rotas de página sem extensão recebem o index.html (navegação por URL).
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/**
 * Resolve o caminho pedido dentro da raiz pública. Retorna null se escapar da raiz.
 * @param {string} root
 * @param {string} urlPath
 */
export function resolvePublicPath(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }

  if (decoded.includes('\0')) {
    return null;
  }

  const base = resolve(root);
  const candidate = resolve(join(base, normalize(decoded)));
  return candidate === base || candidate.startsWith(base + sep) ? candidate : null;
}

/** Página (sem extensão) → index.html; arquivo com extensão → o próprio arquivo, se existir. */
export async function serveStatic(root, urlPath) {
  const isPageRoute = extname(urlPath) === '';
  const target = isPageRoute ? join(resolve(root), 'index.html') : resolvePublicPath(root, urlPath);
  if (!target) {
    return { status: 400 };
  }

  try {
    const info = await stat(target);
    if (!info.isFile()) {
      return { status: 404 };
    }

    return { status: 200, body: await readFile(target), contentType: CONTENT_TYPES[extname(target)] ?? 'application/octet-stream' };
  } catch {
    return { status: 404 };
  }
}
