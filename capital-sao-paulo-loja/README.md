# Capital São Paulo — Loja Oficial

Loja própria em Node.js/Express com catálogo, sacola e integração inicial com Mercado Pago Checkout Pro.

## Requisitos
- Node.js 20+
- PostgreSQL persistente em produção (recomendado: Neon Free para testes)
- Domínio público com HTTPS para receber Webhooks
- Conta Mercado Pago e aplicação criada em Suas integrações
- Base FiveM VRPEX com os nomes de grupos VIP conferidos

## Rodar localmente
1. Extraia o projeto.
2. Execute `npm install`.
3. Copie `.env.example` para `.env` e preencha as variáveis. Para desenvolvimento local, deixe `NODE_ENV` diferente de `production` e `DATABASE_URL` vazio para usar `data/store.json`.
4. Execute `npm start` e abra `http://localhost:3000`.

Sem `PUBLIC_BASE_URL` HTTPS e credenciais válidas, o checkout fica bloqueado de propósito.

## Mercado Pago
A integração cria uma preferência no endpoint `/checkout/preferences` usando preços lidos do catálogo do servidor. O comprador é redirecionado ao `init_point` do Mercado Pago. O webhook `/api/webhooks/mercadopago` valida `x-signature`, consulta o pagamento diretamente na API e confere moeda, valor e referência externa antes de marcar o pedido como pago.

No painel Mercado Pago > Sua integração > Webhooks:
- Configure a URL `https://SEU-DOMINIO/api/webhooks/mercadopago`.
- Ative o evento **Pagamentos**.
- Copie a chave secreta para `MP_WEBHOOK_SECRET`.
- Use credenciais de teste primeiro; depois troque para produção.

## Entrega FiveM
- Instale a pasta `fivem` como resource `capital_store`.
- Confira `fivem/config.lua`, principalmente URL, segredo e nomes reais dos grupos VIP.
- Adicione `ensure capital_store` ao `server.cfg` depois do `vrp`.
- Em produção, o backend mantém pedidos, pagamentos processados e fila de entregas em PostgreSQL. O arquivo `data/store.json` é usado somente no desenvolvimento local.
- O resource consulta a fila e aplica grupos/dinheiro quando o personagem estiver online. Itens sem regra configurada ficam pendentes; veículos exigem adaptação à tabela/garagem específica da base.

## Importante antes de produção
- Os produtos e preços de `public/catalog.json` são exemplos. Revise-os.
- O checkout pede e-mail e ID do personagem. O ID deve ser numérico para a integração VRPEX incluída.
- Em desenvolvimento local, `data/store.json` guarda pedidos e fila. Em produção, faça backups regulares do PostgreSQL e restrinja o acesso ao banco.
- Configure HTTPS, firewall, backups, política de privacidade, termos e suporte.
- Não compartilhe `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` nem `FIVEM_DELIVERY_SECRET` no navegador, Discord ou prints.
- O resource usa funções VRPEX comuns (`getUserSource`, `addUserGroup`, `giveMoney`), mas confirme a assinatura e os grupos na sua base antes de ativar entregas reais.
- Veículos e produtos especiais ainda não têm integração automática porque dependem das tabelas e exports exatos da sua garagem/base.


## Publicar no Render (Web Service)
1. Envie o projeto para um repositório Git (GitHub, por exemplo), sem arquivos `.env` e sem `node_modules`.
2. Crie um banco PostgreSQL no [Neon](https://neon.com/) e copie a connection string (de preferência a pooled connection string) para `DATABASE_URL`. O Neon Free mantém os dados armazenados, mas o compute escala a zero após inatividade e há limites mensais de uso e armazenamento. Também é possível usar outro PostgreSQL persistente.
3. Crie um **Web Service** ligado ao repositório. Use `npm install` como Build Command e `npm start` como Start Command.
4. Configure `NODE_ENV=production`, `DATABASE_URL`, `PUBLIC_BASE_URL`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` e `FIVEM_DELIVERY_SECRET` nas variáveis de ambiente do serviço. Não coloque segredos no código nem no repositório.
5. Depois do primeiro deploy, copie o endereço HTTPS do Render para `PUBLIC_BASE_URL` (sem barra no final) e configure no Mercado Pago o webhook `https://SEU-ENDERECO/api/webhooks/mercadopago`, com o evento Pagamentos.
6. Faça primeiro um pagamento de teste e confirme o status do pedido e a entrega antes de ativar credenciais de produção.

**Atenção aos custos e à produção:** o Web Service gratuito do Render suspende após 15 minutos sem tráfego. O PostgreSQL gratuito do próprio Render expira após 30 dias; por isso, não o escolhemos para guardar pedidos. O Neon Free tem limites de compute, tráfego e 1 GB por projeto; exceder cotas pode suspender temporariamente o acesso, embora os dados permaneçam. Não há backup agendado no plano gratuito. Antes de receber pagamentos reais, configure backups e considere um banco pago/gerenciado com retenção adequada. Não use armazenamento em disco efêmero para os pedidos.
