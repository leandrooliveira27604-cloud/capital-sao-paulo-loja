Config = {}
-- URL HTTPS da loja, sem barra no final
Config.StoreUrl = 'https://SUA-LOJA.COM.BR'
-- Deve ser exatamente o mesmo FIVEM_DELIVERY_SECRET do backend
Config.StoreSecret = 'COLOQUE_O_MESMO_SEGREDO_DO_BACKEND'
Config.PollInterval = 30000

-- Grupos padrão configurados para a loja. Confirme se existem com estes nomes na sua base VRPEX.
Config.VipGroups = {
  ['vip-bronze'] = 'vipbronze',
  ['vip-prata'] = 'vipprata',
  ['vip-ouro'] = 'vipouro'
}
