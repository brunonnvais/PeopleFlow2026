/* global process, console -- script Node avulso (.mjs) da imagem do pacote do TI */
// 1.1-A11 — Segredos da homologação, gerados NO SERVIDOR, no volume interno "segredos" (nunca no .env, no repositório nem na
// tela, salvo a chave da cópia de segurança quando o TI pede para guardá-la no cofre). A chave do embaralhamento também tem
// uma cópia no cofre do TI (AA-17, Bruno, 11/11; responsável: o TI), lida no servidor com
// "docker compose run --rm gerar-chave cat /segredos/scramble_key".
//   preparar                  cria os que faltam (roda sozinho a cada "docker compose up"; nunca troca um que já existe)
//   embaralhamento gerar      cria a chave do embaralhamento (P-112, variante A); uma cópia vai para o cofre do TI (AA-17)
//   embaralhamento apagar     apaga a chave (depois do teste: ninguém volta ao CPF ou ao salário reais)
//   chave-copia               mostra a chave da cópia de segurança, para o TI guardar no cofre (sem ela, não há restauração)
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = '/segredos';
const SECRETS = Object.freeze({
  mysql_root_password: 32, // root do MySQL (só dentro do container do banco)
  db_password: 32, // conta do app (só o banco pf_homolog)
  backup_db_password: 32, // conta da cópia de segurança (leitura do pf_homolog + o banco temporário da restauração)
  jwt_secret: 48, // assinatura da sessão
  backup_key: 32, // cifra da cópia de segurança
  cost_key: 32, // 1.2-esocial-custo: cifra dos valores individuais do custo de pessoal (cópia no cofre do TI, como a backup_key)
});
const file = (name) => join(DIR, name);
const create = (name, bytes) => writeFileSync(file(name), randomBytes(bytes).toString('base64url'), { mode: 0o444, flag: 'wx' });

const [command, action] = process.argv.slice(2);
mkdirSync(DIR, { recursive: true });

if (!command || command === 'preparar') {
  let created = 0;
  for (const [name, bytes] of Object.entries(SECRETS)) {
    if (existsSync(file(name))) continue;
    create(name, bytes);
    created += 1;
  }

  console.log(created === 0 ? 'Segredos: já existiam (nada mudou).' : `Segredos: ${created} gerados no servidor.`);
} else if (command === 'embaralhamento' && action === 'gerar') {
  if (existsSync(file('scramble_key'))) {
    console.log('A chave do embaralhamento já existe. Nada mudou. Se ainda não estiver no cofre do TI (AA-17), guarde uma cópia.');
  } else {
    create('scramble_key', 48);
    console.log(
      'Chave do embaralhamento gerada no servidor. Guarde uma cópia no cofre do TI (AA-17): docker compose run --rm gerar-chave cat /segredos/scramble_key',
    );
    console.log('Se o sistema já estiver no ar: docker compose restart app');
  }
} else if (command === 'embaralhamento' && action === 'apagar') {
  rmSync(file('scramble_key'), { force: true });
  console.log('Chave do embaralhamento apagada. Reinicie o sistema: docker compose restart app');
} else if (command === 'chave-copia') {
  console.log('Chave da cópia de segurança (guarde no cofre de senhas da empresa, fora desta máquina):');
  console.log(readFileSync(file('backup_key'), 'utf8'));
} else {
  console.error('Uso: preparar | embaralhamento gerar | embaralhamento apagar | chave-copia');
  process.exit(1);
}
