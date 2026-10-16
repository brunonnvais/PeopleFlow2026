# P-112 — Opção: embaralhar os dados pessoais na carga (só descrição, sem implementação)

*16/10/2026 · do Bruno para o Antonio Tadeu · base: reunião de 16/10, v2.4 (D57: "teste do time da Meire em 04/11, com
dados reais"; C5: conferência de 20% contra o PDF).* **Até o Tadeu responder, nenhum dado real é carregado.**

**O que embaralha.** Na gravação da carga, o servidor troca:
- o **CPF** por outro CPF válido (dígitos verificadores corretos) que não é de ninguém;
- o **nome** por um nome fictício;
- o **salário** por um valor fictício, quando ele entrar (faixas na 1.1).

Matrícula, empresa, admissão, função, centro de custo, departamento e turno ficam como estão. Sem eles, o DP não
reconhece a estrutura que está testando.

A troca é **determinística**: a mesma pessoa vira sempre o mesmo CPF fictício. Assim:
- a chave CPF + empresa (D55) continua funcionando;
- o XML do eSocial, embaralhado na leitura com a mesma chave, continua batendo com o cadastro.

**Dá para reverter?** Há duas variantes:

| Variante | Como | Efeito |
|---|---|---|
| **A. Irreversível** | Cálculo com uma chave (HMAC) apagada depois do teste | Sem a chave ninguém volta ao dado real. Na carga definitiva, tudo é carregado de novo com dados reais |
| **B. Reversível** | Mesma troca, com a chave guardada | Quem tem a chave volta ao dado real |

Na variante B, o dado continua sendo **dado pessoal pseudonimizado** (LGPD, art. 12 e 13) e precisa do mesmo registro
LGPD.

**Onde fica a chave.** **Nunca** no banco nem no Git:
- entra no servidor só no momento da carga e da leitura do eSocial (como a chave da cópia de segurança);
- fica guardada com o encarregado ou com o TI, fora da máquina;
- na variante A, é destruída depois do teste, com data e responsável registrados.

**O que muda nos testes.**
- A conferência de 20% contra o PDF (C5) só funciona nos campos **não** embaralhados. CPF e nome passam a ser
  conferidos por outro meio, por exemplo uma listagem reversa só para quem confere, se for a variante B.
- O eSocial só bate se o XML for embaralhado com a mesma chave.
- **Não protege a conversão do PDF pela IA:** o PDF com dado real continua indo ao Claude (C9). Se o objetivo for
  também esse, o embaralhamento teria de acontecer antes da IA, o que não é possível num PDF.

**Custo estimado.** Tamanho M da escala (8–16 h), que dá **1,5–2,9 h** no cenário principal (× 0,0915 × 2), mais uma
rodada de QA. Não está na estimativa da Onda 1.

**Para o Tadeu decidir:**
1. dado real (v2.4, D57) ou embaralhado em 04/11;
2. se embaralhado: variante A ou B, quais campos, e quem guarda a chave.
