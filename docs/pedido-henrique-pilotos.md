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
- O ufw do próprio CT101 hoje está desligado. Vou ligá-lo deixando entrar na 5090 e na 5091 só o proxy, e no SSH só a VPN (item 5).

**5. Duas perguntas para eu ligar o firewall do próprio CT101 (só entra o que for do proxy e do SSH)**
- **IP definitivo do proxy:** é sempre o `10.210.0.4` que repassa para o CT101 (na `peopleflow-hmg` e na `peopleflow-teste`), ou ele pode mudar?
- **Faixa da VPN:** eu entro por SSH vindo de `20.2.0.3` (OpenVPN, máscara /24). A faixa toda é `20.2.0.0/24` e é só da VPN da Lustoza? Tem outra faixa de onde alguém precise entrar por SSH (você, por exemplo)?

Quando o endereço estiver no ar, eu confiro: abre com cadeado válido, só pelos IPs liberados, e o login funciona.
