// QA da A7 (V-8): avisos do e-mail de acesso, sem DOM (testáveis no Node). A tela só diz "enviado" quando o servidor confirmou a
// entrega; se o e-mail ainda não saiu, "na fila de envio". Sem SMTP (desenvolvimento e teste), vai para a caixa de saída de teste.
// Situações vindas do servidor: 'enviado' | 'fila' | 'caixa-de-saida'.

export const ACCESS_EMAIL_QUEUED = 'E-mail de acesso na fila de envio. Acompanhe em Usuários › E-mails de acesso.';

/** Aviso depois de reenviar o acesso (detalhe do usuário). Situação desconhecida = "na fila" (nunca "enviado" sem confirmação). */
export function resendNotice(status, email) {
  if (status === 'enviado') return `E-mail de acesso enviado para ${email}. A senha provisória nova vale 24 horas.`;
  if (status === 'caixa-de-saida') {
    return 'E-mail de acesso gravado na caixa de saída de teste (Ferramentas de teste). A senha provisória nova vale 24 horas.';
  }

  return ACCESS_EMAIL_QUEUED;
}

/** Complemento do aviso de aprovação da criação de um usuário (vazio quando o pedido não é de criação de usuário). */
export function approvalAccessSuffix(status) {
  if (status === 'enviado') return ' E-mail de acesso enviado.';
  if (status === 'fila') return ` ${ACCESS_EMAIL_QUEUED}`;
  if (status === 'caixa-de-saida') return ' E-mail de acesso gravado na caixa de saída de teste (Ferramentas de teste).';
  return '';
}
