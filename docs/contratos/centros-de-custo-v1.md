# Contrato da API de centros de custo — v1 (proposta do PeopleFlow para o Vértice)

*17/10/2026 · base: Especificação Funcional v2.4, Seção 7.1 ([PROPOSTA]), E1–E2.2 e P5 · para a Alessandra confirmar
(D26).* O contrato é estável e não depende de qual ERP está por trás. O PeopleFlow só lê: nunca cria, altera nem
exclui. O simulador do PeopleFlow (`src/server/adapters/cost-centers/simulated-cost-center-source.js`) segue este
contrato, e o mesmo teste de contrato vai rodar contra a homologação do Vértice.

## 1. Consulta de centros de custo
`GET /centros-de-custo`

| Parâmetro | Obrigatório | Descrição |
|---|---|---|
| `alteradosDesde` | não | Data/hora ISO 8601 em UTC (ex.: `2026-10-17T12:00:00.000Z`). Devolve os centros de custo alterados **a partir** dela, inclusive. Sem ele, devolve todos |
| `situacao` | não | `ATIVO` ou `INATIVO`. Sem ele, devolve as duas situações |
| `pagina` | não | A partir de 1 (padrão 1) |
| `tamanho` | não | Itens por página, de 1 a 500 (padrão 500) |

Ordem: `alteradoEm` crescente e, no empate, `codigo` crescente. A ordem estável é necessária para paginar sem perder
nada.

Resposta 200:
```json
{
  "itens": [
    {
      "codigo": "01.001.001.001",
      "empresa": { "codigo": "01", "nome": "Empresa" },
      "filial": { "codigo": "001", "nome": "Filial", "cnpj": "00000000000100" },
      "local": { "codigo": "001", "nome": "Local" },
      "atividade": { "codigo": "001", "nome": "Atividade" },
      "situacao": "ATIVO",
      "alteradoEm": "2026-10-17T12:00:00.000Z"
    }
  ],
  "pagina": 1,
  "tamanho": 500,
  "total": 1
}
```

| Campo | Regra |
|---|---|
| `codigo` | Código completo `Empresa.Filial.Local.Atividade`: quatro partes não vazias separadas por ponto, cada uma igual ao código do objeto correspondente. **Nunca é reaproveitado** para outro centro de custo |
| `empresa`, `local`, `atividade` | `codigo` e `nome`, não vazios |
| `filial` | `codigo`, `nome` e `cnpj` (14 dígitos, sem pontuação): Filial = empregador (E4, [PROPOSTA]) |
| `situacao` | `ATIVO` ou `INATIVO`. **Nada é excluído:** centro de custo desativado vem como `INATIVO` |
| `alteradoEm` | Data/hora da última alteração, ISO 8601 em UTC |

## 2. Consultas auxiliares (dicionários)
`GET /empresas`, `GET /filiais`, `GET /locais`, `GET /atividades`.

Devolvem `{ "itens": [{ "codigo", "nome", "situacao" }] }`; a filial também traz `cnpj`. Servem para montar os filtros e a
navegação do organograma.

## 3. Segurança
- Acesso só com **credencial de sistema** do PeopleFlow, por cabeçalho `Authorization: Bearer <token>`. O formato a
  Alessandra e o TI definem; o token nunca vai no endereço.
- Somente leitura, sempre HTTPS.

## 4. Erros
| Status | Significado | O que o PeopleFlow faz |
|---|---|---|
| 400 | Parâmetro inválido | Registra falha (erro de integração) |
| 401 / 403 | Credencial ausente ou recusada | Registra falha; avisa o administrador |
| 429 | Limite de chamadas | Registra falha; tenta na próxima execução |
| 5xx ou sem resposta | Vértice indisponível | Registra falha; tenta na próxima execução, a partir da mesma data |

## 5. Como o PeopleFlow usa
- **De hora em hora:** `alteradosDesde` = a maior `alteradoEm` já recebida.
- **Uma vez por dia:** conciliação completa, sem `alteradosDesde`. Quem não vier fica marcado como "ausente na origem"
  e entra no registro da sincronização; nada é excluído.
- Registro inválido (campo faltando, código que não bate com as partes, situação desconhecida) não entra na cópia e
  aparece como falha no registro, com o código e o motivo.
- Cada execução fica registrada: quantidade recebida, novos, alterados, inativados, inválidos, ausentes, duração e
  falhas. O registro é visível ao administrador (7.1).
- Opcional (7.1): o Vértice pode avisar o PeopleFlow a cada alteração. Fica para uma versão 2 do contrato.
