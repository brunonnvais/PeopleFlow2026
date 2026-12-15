# Pedido ao Henrique — endereço do ambiente dos pilotos do PeopleFlow (NSI-237)

Henrique, preciso de um segundo endereço do PeopleFlow, igual ao da homologação, para o ambiente de teste dos pilotos (só dados fictícios). Ele roda no mesmo CT101, em outra porta.

**1. Publicação HTTPS (no firewall, igual à `peopleflow-hmg`)**
- `https://peopleflow-teste.serbom.com.br` → `http://10.108.0.4:5091`
- Certificado válido (Let's Encrypt, como na `peopleflow-hmg`), com HSTS.
- A mesma restrição de IPs de origem que vale hoje para a `peopleflow-hmg.serbom.com.br`.
- Repassar o `X-Forwarded-For`, como na `peopleflow-hmg`.

**2. DNS (os dois, como na `peopleflow-hmg`)**
- Público (Registro.br): `peopleflow-teste` como CNAME para `lustoza-vpn.ddns.com.br`.
- Interno da Serbom (`SRVANG-AD01`, 192.168.1.5): o mesmo CNAME. Sem ele, quem está na rede da empresa não acessa.

**3. IP do proxy**
- Qual IP o CT101 vê nos acessos pela `peopleflow-teste`? Na `peopleflow-hmg` é `10.210.0.4`. Se for o mesmo, não preciso mudar nada. Se for outro, me passe o IP.

**4. Porta no CT101 (do meu lado, só para você saber)**
- No ufw do próprio CT101, eu libero a 5091 do mesmo jeito que a 5090.

Quando estiver no ar, eu confiro: o endereço abre com cadeado válido, só pelos IPs liberados, e o login funciona.
