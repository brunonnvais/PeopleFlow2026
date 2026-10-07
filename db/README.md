# Banco de dados (MySQL)

- **MySQL está definido** (v2.1, P1/D30). Versão local: 8.4 em Docker (`docker-compose.yml`, porta 3310).
- **Acesso a dados (driver, query builder/ORM) e padrão de migrations: [PENDÊNCIA TÉCNICA — MODELO A SER FORNECIDO PELA PRISCILA].** Nada foi escolhido para a aplicação. O driver `mysql2` existe hoje **apenas como dependência de teste** (verificação de isolamento dos bancos) e é substituível.
- `init/01-databases.sh`: cria `peopleflow_dev` e `peopleflow_test` com usuários separados (o usuário de teste não enxerga o banco de desenvolvimento).

## Subir o banco local (PowerShell)
```powershell
Copy-Item .env.example .env      # preencha as senhas no .env (nunca versionado)
npm run db:up
docker compose ps                # aguarde "healthy"
```
Para recriar do zero (apaga os dados locais): `docker compose down -v; npm run db:up`.
