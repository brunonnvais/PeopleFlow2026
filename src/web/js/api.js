// Chamadas à API do próprio servidor (mesma origem). A sessão vai no cookie HttpOnly: o JavaScript nunca vê o token.

/** Usuário logado, ou null sem sessão. */
export async function fetchCurrentUser() {
  const response = await fetch('/api/usuarios/me', { credentials: 'same-origin', headers: { accept: 'application/json' } });
  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw new Error('Não foi possível verificar a sessão.');
  }

  return response.json();
}

/**
 * Login próprio. Resolve com { ok: true } ou { ok: false, message } (mensagem do servidor, sempre genérica).
 * @param {string} login
 * @param {string} password
 */
export async function login(login, password) {
  const response = await fetch('/api/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ login, password }),
  });
  if (response.status === 204) {
    return { ok: true };
  }

  const body = await response.json().catch(() => ({}));
  return { ok: false, message: body.error ?? 'Não foi possível entrar. Tente novamente.' };
}

/** Encerra a sessão no servidor. true só com a confirmação (204); falha de rede ou outro status → false (a sessão pode continuar). */
export async function logout() {
  try {
    const response = await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
    return response.status === 204;
  } catch {
    return false;
  }
}
