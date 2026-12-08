let catalog={categories:[],products:[]};let cart=[];const money=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});const $=s=>document.querySelector(s);
async function init(){
  try {
    let response = await fetch('/api/catalog');
    if (!response.ok) throw new Error('API indisponível');
    catalog = await response.json();
  } catch (apiError) {
    try {
      const response = await fetch('./catalog.json');
      if (!response.ok) throw new Error('Catálogo indisponível');
      catalog = await response.json();
    } catch (fileError) {
      showToast('Não foi possível carregar a loja. Inicie pelo comando npm start.');
      console.error('Falha ao carregar catálogo:', apiError, fileError);
      return;
    }
  }
  if (!Array.isArray(catalog.categories) || !Array.isArray(catalog.products)) {
    showToast('O catálogo está com formato inválido. Confira public/catalog.json.');
    return;
  }
  renderCategories();
  renderFilters();
  renderProducts();
  renderCart();
  $('#year').textContent = new Date().getFullYear();
  $('#open-cart').onclick=openCart;
  $('#close-cart').onclick=closeCart;
  $('#backdrop').onclick=closeCart;
  $('#checkout').onclick=checkout;
  $('#discord-link').onclick=e=>{e.preventDefault();showToast('Adicione o convite oficial do Discord em public/app.js.')};
}
function renderCategories(){const icons={'VIP':'♛','Veículos':'◈','Pacotes':'▣','Serviços':'✦'};$('#category-list').innerHTML=catalog.categories.map(c=>`<button class="category" data-category="${c}"><span class="symbol">${icons[c]||'✦'}</span><b>${c}</b><small>Ver opções disponíveis ↗</small></button>`).join('');document.querySelectorAll('.category').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.category;renderFilters();renderProducts();document.querySelector('#produtos').scrollIntoView({behavior:'smooth',block:'start'})}))}
let filter='Todos';function renderFilters(){const names=['Todos',...catalog.categories];$('#filters').innerHTML=names.map(n=>`<button data-filter="${n}" class="${n===filter?'active':''}">${n}</button>`).join('');document.querySelectorAll('#filters button').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;renderFilters();renderProducts()})}
function renderProducts(){const list=catalog.products.filter(p=>filter==='Todos'||p.category===filter);$('#product-list').innerHTML=list.map(p=>`<article class="product"><div class="product-visual">${p.category==='VIP'?'VIP':p.category==='Veículos'?'AUTO':p.category==='Pacotes'?'PACK':'CSP'}</div>${p.tag?`<span class="tag">${p.tag}</span>`:''}<h3>${p.name}</h3><p>${p.description}</p><div class="product-bottom"><span class="price">${money(p.price)}</span><button class="add" data-add="${p.id}">Adicionar +</button></div></article>`).join('')||'<p>Nenhum produto nesta categoria.</p>';document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>addToCart(b.dataset.add))}
function addToCart(id){const p=catalog.products.find(x=>x.id===id);if(!p)return;const line=cart.find(x=>x.id===id);if(line&&line.qty>=5)return showToast('Limite de 5 unidades por produto.');line?line.qty++:cart.push({id:p.id,name:p.name,price:p.price,qty:1});renderCart();showToast(`${p.name} adicionado à sacola.`)}function removeFromCart(id){cart=cart.filter(x=>x.id!==id);renderCart()}function renderCart(){$('#cart-count').textContent=cart.reduce((n,x)=>n+x.qty,0);$('#cart-total').textContent=money(cart.reduce((n,x)=>n+x.price*x.qty,0));$('#cart-items').innerHTML=cart.length?cart.map(x=>`<div class="cart-line"><span>${x.name} × ${x.qty}<br><b>${money(x.price*x.qty)}</b></span><button data-remove="${x.id}">Remover</button></div>`).join(''):'<p class="empty">Sua sacola está vazia.</p>';document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>removeFromCart(b.dataset.remove))}function openCart(){$('#cart-drawer').classList.add('open');$('#backdrop').classList.add('show')}function closeCart(){$('#cart-drawer').classList.remove('open');$('#backdrop').classList.remove('show')}
async function checkout(){if(!cart.length)return showToast('Sua sacola está vazia.');const email=prompt('Informe seu e-mail para o pedido:');if(!email)return;const gameId=prompt('Informe seu ID/identificador da cidade (ID do personagem):');if(!gameId)return;const button=$('#checkout');button.disabled=true;button.textContent='Preparando pagamento...';try{const response=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cart.map(x=>({id:x.id,qty:x.qty})),email,gameId})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Não foi possível iniciar o pagamento.');window.location.href=data.checkoutUrl}catch(error){showToast(error.message)}finally{button.disabled=false;button.textContent='Continuar para pagamento'}}
let toastTimer;function showToast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3500)}init();
