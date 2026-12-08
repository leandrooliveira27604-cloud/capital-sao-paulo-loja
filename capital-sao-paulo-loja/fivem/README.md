# Integração FiveM (planejada)

Esta pasta é o ponto de partida da integração com a base VRPEX/vRP e oxmysql.

Fluxo obrigatório para produção:
1. O backend cria uma cobrança no gateway usando credenciais guardadas no servidor.
2. O gateway confirma o pagamento por webhook assinado.
3. O backend valida assinatura, valor, moeda, pedido e idempotência.
4. Só então grava a entrega pendente no banco.
5. Um resource FiveM consulta/recebe a entrega e aplica o benefício usando as funções reais da base.
6. Registra sucesso/erro para evitar duplicidade e permitir reprocessamento seguro.

Não libere VIP, dinheiro ou veículo com base apenas no retorno do navegador. Não coloque tokens do gateway no HTML ou JavaScript público.

A implementação final depende dos nomes reais das tabelas e funções da sua base VRPEX, além do gateway escolhido.
