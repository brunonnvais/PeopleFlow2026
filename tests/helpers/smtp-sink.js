// 1.1-A7 — Servidor SMTP FICTÍCIO para os testes (conversa SMTP de verdade, sem TLS e sem autenticação), em 127.0.0.1 e
// porta livre. Guarda as mensagens recebidas (cabeçalhos + texto) para o teste conferir. Só para testes: aceita qualquer
// remetente e destinatário.
import { createServer } from 'node:net';

/** @returns {Promise<{ port: number, messages: Array<{ from: string, to: string[], data: string }>, close(): Promise<void> }>} */
export async function startSmtpSink() {
  const messages = [];
  const sockets = new Set();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.setEncoding('utf8');
    let buffer = '';
    let inData = false;
    let current = { from: '', to: [], data: '' };
    const reply = (line) => socket.write(`${line}\r\n`);
    reply('220 sink.ficticio ESMTP');
    socket.on('data', (chunk) => {
      buffer += chunk;
      while (true) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          current.data = buffer.slice(0, end).replace(/\r\n\.\./g, '\r\n.');
          buffer = buffer.slice(end + 5);
          messages.push(current);
          current = { from: '', to: [], data: '' };
          inData = false;
          reply('250 2.0.0 Ok: guardada');
          continue;
        }

        const lineEnd = buffer.indexOf('\r\n');
        if (lineEnd < 0) return;
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        const command = line.slice(0, 4).toUpperCase();
        if (command === 'EHLO') {
          socket.write('250-sink.ficticio\r\n250 8BITMIME\r\n');
        } else if (command === 'HELO') {
          reply('250 sink.ficticio');
        } else if (command === 'MAIL') {
          current.from = line.slice(10).trim();
          reply('250 2.1.0 Ok');
        } else if (command === 'RCPT') {
          current.to.push(line.slice(8).trim());
          reply('250 2.1.5 Ok');
        } else if (command === 'DATA') {
          inData = true;
          reply('354 Fim com <CRLF>.<CRLF>');
        } else if (command === 'QUIT') {
          reply('221 2.0.0 Tchau');
          socket.end();
          return;
        } else if (command === 'RSET' || command === 'NOOP') {
          reply('250 Ok');
        } else {
          reply('502 Comando não implementado');
        }
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    messages,
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

/** Texto do corpo (quoted-printable do nodemailer decodificado o bastante para achar a senha e as frases). */
export const bodyOf = (data) => {
  const encoded = data.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/=\r\n/g, '');
  // os bytes do quoted-printable formam UTF-8 (acentos em mais de um byte)
  return Buffer.from(
    encoded.replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
    'latin1',
  ).toString('utf8');
};
