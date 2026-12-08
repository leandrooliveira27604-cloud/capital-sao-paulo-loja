local Proxy = module('vrp', 'lib/Proxy')
local vRP = Proxy.getInterface('vRP')
local busy = false

local function log(message)
  print(('^3[CAPITAL STORE]^7 %s'):format(message))
end

local function ack(deliveryId, result)
  PerformHttpRequest(Config.StoreUrl .. '/api/fivem/deliveries/' .. deliveryId .. '/ack', function(code)
    if code ~= 204 then log(('Falha ao confirmar entrega %s (HTTP %s)'):format(deliveryId, code)) end
  end, 'POST', json.encode({ result = result or 'ok' }), {
    ['Content-Type'] = 'application/json', ['x-store-secret'] = Config.StoreSecret
  })
end

local function deliver(item)
  local userId = tonumber(item.gameId)
  if not userId then return false, 'ID do personagem precisa ser numérico para VRPEX' end
  local src = vRP.getUserSource({ userId })
  if not src then return false, 'jogador precisa estar online; entrega permanece pendente' end
  local kind = item.config and item.config.type or 'manual'
  if kind == 'group' then
    local group = Config.VipGroups[item.productId] or (item.config and item.config.value)
    if not group or group == '' then return false, 'grupo VIP não configurado' end
    vRP.addUserGroup({ userId, group })
    return true, 'grupo '..group..' aplicado'
  elseif kind == 'money' then
    local amount = tonumber(item.config and item.config.amount)
    if not amount or amount <= 0 then return false, 'quantia de dinheiro inválida' end
    vRP.giveMoney({ userId, amount * (tonumber(item.quantity) or 1) })
    return true, 'dinheiro entregue'
  end
  return false, 'produto ainda sem regra automática configurada: '..tostring(kind)
end

local function poll()
  if busy or not Config.StoreUrl or Config.StoreUrl:find('SUA%-LOJA') or not Config.StoreSecret or Config.StoreSecret:find('COLOQUE') then return end
  busy = true
  PerformHttpRequest(Config.StoreUrl .. '/api/fivem/deliveries', function(code, body)
    if code == 200 and body then
      local ok, deliveries = pcall(json.decode, body)
      if ok and type(deliveries) == 'table' then
        for _, item in ipairs(deliveries) do
          local delivered, result = deliver(item)
          if delivered then ack(item.id, result) else log(('Entrega %s aguardando: %s'):format(item.id, result)) end
        end
      end
    elseif code ~= 401 then log('Consulta de entregas falhou: HTTP '..tostring(code)) end
    busy = false
  end, 'GET', '', { ['x-store-secret'] = Config.StoreSecret })
end

CreateThread(function()
  Wait(10000)
  while true do poll(); Wait(Config.PollInterval or 30000) end
end)
