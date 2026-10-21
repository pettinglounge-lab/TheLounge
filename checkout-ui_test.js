import { JSDOM } from 'npm:jsdom@26.1.0';
Deno.test('all product categories reach exact-rate payment and safely reopen editing', async () => {
const html = await Deno.readTextFile(new URL('./checkout.html', import.meta.url));
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^\s*import .*;$/gm, '');
const assert = (value, message) => { if (!value) throw new Error(message); };
for (const category of ['pet', 'home', 'memory', 'custom']) {
  const dom = new JSDOM(html, { url: 'https://pettinglounge.com/checkout.html', runScripts: 'outside-only' });
  const w = dom.window, d = w.document;
  let saves = 0, requests = 0, expired = 0, mounted = 0, rejectExpiry = false;
  w.sessionStorage.setItem('ptl_order', JSON.stringify({ category, printify_product_id: 'product', quantity: 1 }));
  w.sessionStorage.setItem('ptl_preview', 'https://example.com/art.png');
  w.isTshirt = () => false;
  w.supabase = { from: () => ({select(){return this},eq(){return this},maybeSingle:async()=>({data:{ title:'Portrait', available:true, product_type:'poster', variants:[{id:1,size:'Large',price:25}] }})}) };
  w.saveOrderDraft = async () => { saves++; return {orderId:'draft'}; };
  w.prepareOrderPayment = async (id,address) => { requests++; assert(id === 'draft' && address.city === 'Chicago','Saved draft/address reach payment'); return {clientSecret:'fixture', publishableKey:'pk_live_fixture'}; };
  w.expireOrderPayment = async () => { if(rejectExpiry)throw Error('Already paid'); expired++; };
  w.Stripe = () => ({initEmbeddedCheckout:async()=>({ mount:()=>{mounted++},destroy:()=>{} })});
  w.eval(script);
  await new Promise(r=>setTimeout(r,20));
  assert(d.getElementById('final-checkout').hidden,'Address hidden during product selection');
  assert(!d.getElementById('options').textContent.includes('$'),'No prices in product selection');
  d.getElementById('continue-checkout').click();
  assert(!d.getElementById('final-checkout').hidden && d.getElementById('options').hidden,'Final checkout opens');
  const form=d.getElementById('shipping-form');
  for(const [key,value] of Object.entries({first_name:'A',last_name:'B',email:'a@b.com',country:'US',address1:'1 Main St',city:'Chicago',region:'IL',zip:'60601'}))form.elements.namedItem(key).value=value;
  form.dispatchEvent(new w.Event('submit',{cancelable:true}));
  form.dispatchEvent(new w.Event('submit',{cancelable:true}));
  await new Promise(r=>setTimeout(r,20));
  assert(saves===1 && requests===1 && mounted===1,'One action loads exact-rate payment, double submit blocked');
  assert(form.hidden && d.getElementById('shipping-fields').disabled,'Address locked for payment');
  rejectExpiry=true;
  d.getElementById('edit-order').click();
  await new Promise(r=>setTimeout(r,20));
  assert(d.getElementById('options').hidden && d.getElementById('shipping-fields').disabled,'Cannot edit potentially paid session');
  rejectExpiry=false;
  d.getElementById('edit-order').click();
  await new Promise(r=>setTimeout(r,20));
  assert(expired===1 && !d.getElementById('options').hidden && !d.getElementById('shipping-fields').disabled,'Edit after server expires payment');
  dom.window.close();

}

});
