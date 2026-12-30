import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { validateInquiry } from '../server/inquiry.mjs';

const source = fs.readFileSync(new URL('../assets/inquiry-email.js', import.meta.url), 'utf8');

async function submitInquiry(prefix, productSource, settings={}) {
  const elements = [], requests = [], events=[], navigations=[];
  const field = value => ({ value });
  const values = {
    '[autocomplete="name"], [name="name"]':field('QA buyer'), 'input[type="email"]':field('qa@example.test'),
    'textarea[data-field], textarea[name="message"]':field('Please quote this selected style.'), '[data-field="interest"]':field('sports-bras'),
    '[data-field="unit"]':field('complete-sets'), '[data-field="specific"]':field('Top M / bottom L'), '[data-field="quantity"]':field('50 sets'),
  };
  const page=settings.page || 'request-a-quote', dataset={};
  let style;
  if(settings.inline) {
    const file=prefix==='fr'?`scripts/templates/editorial/fr/${page}/index.html`:`${page}/index.html`;
    const html=fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
    const tag=html.match(/<form\b[^>]*(?:data-commercial-inquiry|data-leggings-inquiry)[^>]*>/)[0];
    dataset.productInterest=tag.match(/data-product-interest="([^"]*)"/)?.[1];
    dataset.analyticsForm=tag.match(/data-analytics-form="([^"]*)"/)?.[1];
    const options=[...html.matchAll(/<option value="([^"]+)" data-source="([^"]+)">(.*?)<\/option>/g)].map(m=>({value:m[1],dataset:{source:m[2]},text:m[3].replaceAll('&amp;','&')}));
    style={options,selectedIndex:0,get value(){return this.options[this.selectedIndex].value;}};
    values['[data-field="style"]']=style;values['[data-field="interest"]']=null;
  }
  const submit = { className:'button', parentElement:{ append() {} } };
  const form = {
    dataset, reportValidity:()=>settings.valid!==false, addEventListener(){},append(){},
    hasAttribute:key=>key==='data-leggings-inquiry'?page==='custom-leggings-manufacturer':key==='data-whatsapp-form'?!settings.inline:false,
    querySelector: selector => selector === '[type="submit"]' ? submit : values[selector],
  };
  const document = {
    documentElement:{lang:prefix || 'en'}, querySelectorAll:()=>[form],
    createElement(tag) {
      const element={tag,value:'',append(){},setAttribute(){},removeAttribute(){},addEventListener(_,handler){this.click=handler;},style:{}};
      elements.push(element); return element;
    },
  };
  let ids=0;
  const window = {
    location:{origin:'https://glorystarwearing.com',pathname:`/${prefix ? prefix+'/' : ''}${page}/`,search:'?'+new URLSearchParams({sku:'SP-test',product:'Test bra',source:productSource}),assign:url=>navigations.push(url)},
    crypto:{randomUUID:()=>`a344f680-a4cb-4fad-9d22-b8f645b0dbe${ids++}`},setTimeout(){},clearTimeout(){},gtag:(...args)=>events.push(args),
  };
  const fetch = async (_,options={}) => {
    assert.ok(options.body, 'The form must remain available without a readiness request');
    const payload=JSON.parse(options.body);requests.push(payload);
    return settings.send?settings.send(payload,requests.length):{ok:true,json:async()=>({status:'accepted',reference:payload.requestId})};
  };
  vm.runInNewContext(source,{document,window,fetch,URL,URLSearchParams,AbortController,localStorage:{getItem:()=>settings.consent||'declined'}});
  await new Promise(resolve=>setImmediate(resolve));
  const button=elements.find(element=>element.tag==='button');
  if(settings.manual)return {button,requests,events,style,values,navigations,manualButton:elements.filter(element=>element.tag==='button')[1],status:elements.filter(element=>element.tag==='p')[1]};
  await button.click();
  return requests[0];
}

test('email carries SKU, answers and the same-language product URL', async () => {
  for (const prefix of ['', 'fr', 'es', 'pt', 'ru', 'zh-cn']) {
    const body=await submitInquiry(prefix,'/products/training-bra-59231/');
    assert.equal(body.source,`https://glorystarwearing.com/${prefix ? prefix+'/' : ''}products/training-bra-59231/`);
    assert.equal(body.sku,'SP-test'); assert.equal(body.message,'Please quote this selected style.');
    assert.equal(body.email,'qa@example.test');
  }
});

test('email ignores untrusted source URLs without dropping the inquiry', async () => {
  for (const source of ['https://evil.example/', '//evil.example/', '/products/../', '/products/test/?email=private']) {
    const body=await submitInquiry('fr',source);
    assert.equal(body.source,''); assert.equal(body.name,'QA buyer');
  }
});

test('all inline landing forms preserve the selected SKU, category and full quote requirements',async()=>{
  for(const [page,prefix] of [['private-label-activewear',''],['sports-bra-manufacturer',''],['gym-wear-manufacturer',''],['yoga-wear-manufacturer',''],['activewear-sets-manufacturer',''],['custom-leggings-manufacturer',''],['custom-leggings-manufacturer','fr']]) {
    const f=await submitInquiry(prefix,'',{page,inline:true,manual:true,consent:'accepted'});await f.button.click();const b=f.requests[0],o=f.style.options[0];
    assert.equal(b.source,'https://glorystarwearing.com'+o.dataset.source);assert.equal(b.sku,o.text.split(' · SKU ')[1]);assert.equal(b.product,o.text.split(' · SKU ')[0]);
    assert.equal(b.unit,'complete-sets');assert.equal(b.specific,'Top M / bottom L');assert.equal(b.quantity,'50 sets');assert(validateInquiry(b));
    assert.equal(b.interest,page==='custom-leggings-manufacturer'?'leggings':page==='sports-bra-manufacturer'?'sports-bras':page==='gym-wear-manufacturer'?'gym-wear':page==='yoga-wear-manufacturer'?'yoga-wear':page==='activewear-sets-manufacturer'?'activewear-sets':'private-label-activewear');
    assert.equal(f.events.length,1);assert.doesNotMatch(JSON.stringify(f.events),/qa@example|QA buyer|Top M|complete-sets|SP-test/);
  }
});
test('a failed delivery retries the same reference; accepted duplicates do not resend; a changed selection sends a new request',async()=>{
  const f=await submitInquiry('','',{page:'activewear-sets-manufacturer',inline:true,manual:true,consent:'accepted',send:async(b,n)=>({ok:n>1,json:async()=>n>1?{status:'accepted',reference:b.requestId}:{error:'delivery_not_accepted'}})});
  await f.button.click();assert.equal(f.events.length,0);await f.button.click();assert.equal(f.requests[0].requestId,f.requests[1].requestId);assert.equal(f.events.length,1);
  await f.button.click();assert.equal(f.requests.length,2);f.style.selectedIndex=1;await f.button.click();assert.equal(f.requests.length,3);assert.notEqual(f.requests[1].requestId,f.requests[2].requestId);
});
test('invalid forms cannot post; concurrent clicks send once and consent controls analytics',async()=>{
  const invalid=await submitInquiry('','',{valid:false,manual:true});await invalid.button.click();assert.equal(invalid.requests.length,0);
  let finish;
  const f=await submitInquiry('','',{manual:true,send:b=>new Promise(resolve=>{finish=()=>resolve({ok:true,json:async()=>({status:'accepted',reference:b.requestId})});})});
  const first=f.button.click();await f.button.click();assert.equal(f.requests.length,1);finish();await first;assert.equal(f.events.length,0);
});
test('unavailable backend keeps the submit button and all details available for retry', async () => {
  const f=await submitInquiry('zh-cn','',{manual:true,send:async (body,n)=>n===1
    ? {ok:false,status:503,json:async()=>({enabled:false})}
    : {ok:true,status:202,json:async()=>({status:'accepted',reference:body.requestId,notification:'pending'})}});
  await f.button.click();
  assert.equal(f.button.disabled,false);
  assert.match(f.status.textContent,/暂未确认/);
  await f.button.click();
  assert.equal(f.requests[0].requestId,f.requests[1].requestId);
  assert.match(f.status.textContent,/询盘已收到/);
});
test('direct email opens only a draft, with the message, SKU and localized product URL in the body', async () => {
  for (const prefix of ['', 'fr', 'es', 'pt', 'ru', 'zh-cn']) {
    const f=await submitInquiry(prefix,'/products/test-bra/',{manual:true});
    await f.manualButton.click();
    const email = new URL(f.navigations[0]);
    assert.equal(email.pathname,'kevin@glorystarwears.com');
    const body=email.searchParams.get('body');
    assert.match(body,/Please quote this selected style/);
    assert.match(body,/sku: SP-test/);
    assert.ok(body.includes(`https://glorystarwearing.com/${prefix ? prefix+'/' : ''}products/test-bra/`));
    assert.equal(f.requests.length,0);
  }
});
test('an incorrect receipt never reports a submitted inquiry and leaves the form available to retry',async()=>{
  const f=await submitInquiry('','',{manual:true,consent:'accepted',send:async()=>({ok:true,json:async()=>({status:'accepted',reference:'wrong'})})});await f.button.click();
  assert.equal(f.events.length,0);assert.equal(f.button.disabled,false);assert.equal(f.values['textarea[data-field], textarea[name="message"]'].value,'Please quote this selected style.');
});
