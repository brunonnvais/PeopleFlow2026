// Sessão do login próprio (F-03): JWT HS256 com validade curta, renovado com o uso (deslizante).
// O token só carrega a identidade (sub = userId): perfis e permissões vêm do banco a cada requisição (F35).
// Biblioteca: jsonwebtoken — [ASSUNÇÃO TÉCNICA TEMPORÁRIA] (a casa usa JWT; a biblioteca não foi informada).
import jwt from 'jsonwebtoken';

const ALGORITHM = 'HS256';
const ISSUER = 'peopleflow';

/**
 * @param {{ secret: string, sessionMinutes: number, clock?: () => Date }} options
 */
export function createJwtSessions({ secret, sessionMinutes, clock = () => new Date() }) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('Segredo de sessão ausente ou curto demais.');
  }

  const ttlSeconds = sessionMinutes * 60;
  const nowSeconds = () => Math.floor(clock().getTime() / 1000);

  return Object.freeze({
    ttlSeconds,

    issue(userId) {
      const iat = nowSeconds();
      // iat e exp vêm do relógio injetado (o jsonwebtoken preserva o iat informado; noTimestamp o apagaria).
      return jwt.sign({ sub: userId, iat, exp: iat + ttlSeconds }, secret, { algorithm: ALGORITHM, issuer: ISSUER });
    },

    /** Identidade do token válido; null para ausente, adulterado, expirado, de outro emissor ou outro algoritmo. */
    verify(token) {
      if (typeof token !== 'string' || token === '') {
        return null;
      }

      try {
        const payload = jwt.verify(token, secret, { algorithms: [ALGORITHM], issuer: ISSUER, clockTimestamp: nowSeconds() });
        return typeof payload.sub === 'string' && payload.sub !== '' ? { userId: payload.sub, issuedAt: payload.iat } : null;
      } catch {
        return null;
      }
    },

    /** Renova quando já passou metade da validade (sessão deslizante sem reemitir a cada requisição). */
    shouldRenew(session) {
      return nowSeconds() - session.issuedAt >= ttlSeconds / 2;
    },
  });
}
