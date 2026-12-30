import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadDraftHelper } from './test-inquiry-browser.mjs';

const source=fs.readFileSync(new URL('../assets/commercial-inquiry.js',import.meta.url),'utf8');
const pages=['private-label-activewear','sports-bra-manufacturer','gym-wear-manufacturer','yoga-wear-manufacturer','activewear-sets-manufacturer'];
const decode=s=>s.replaceAll('&amp;','&').replaceAll('&#x27;',"'").replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>');
const readPage=page=>fs.readFileSync(new URL(`../${page}/index.html`,import.meta.url),'utf8');
function fixture(page,{consent='accepted',valid=true,popup=true,loadHelper=true,openThrows=false}={}) {
  const html=readPage(page),events=[],navigations=[],listeners={},clicks={},fallbackLinks=[];
  const settings=html.match(/<form\b[^>]*data-commercial-inquiry[^>]*>/)[0];
  const attrs=Object.fromEntries([...settings.matchAll(/data-([a-z-]+)="([^"]*)"/g)].map(m=>[m[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),decode(m[2])]));
  const select=(id,label)=>({dataset:{label},value:'',get selectedIndex(){return this.options.findIndex(o=>o.value===this.value);},options:[...html.match(new RegExp(`<select id="${id}"[^>]*>(.*?)</select>`,'s'))[1].matchAll(/<option value="([^"]*)"(?: data-source="([^"]*)")?>(.*?)<\/option>/g)].map(m=>({value:m[1],text:decode(m[3]),dataset:{source:m[2]}}))});
  const style=select('commercial-style','Reference style / SKU'),route=select('commercial-route','Project route');
  const pairingLabel=html.match(/<textarea id="commercial-specific"[^>]*data-label="([^"]+)"/i)?.[1];
  const specific={value:'Training and coverage brief',dataset:{label:pairingLabel||'Specific requirements'}};
  const fields=[{value:'QA buyer',dataset:{label:'Name'}},{value:'qa@example.test',dataset:{label:'Business email'}},{value:'Fit & logo? Keep this\nsecond line.',dataset:{label:'Requirements'}},style,{value:'20 per style',dataset:{label:'Quantity'}},route,specific];
  const unit=html.includes('id="commercial-unit"')?select('commercial-unit','Quantity unit'):null;
  if(unit) fields.push(unit);
  const submit={disabled:true},email={disabled:true,addEventListener(_,fn){clicks.email=fn;}},status={textContent:''};
  const form={dataset:attrs,reportValidity:()=>valid,addEventListener(event,fn){(listeners[event]||=[]).push(fn);},append(link){fallbackLinks.push(link);},querySelector(selector){return {'[data-field="style"]':style,'[data-field="route"]':route,'[type="submit"]':submit,'[data-email-draft]':email,'[role="status"]':status}[selector];},querySelectorAll:()=>fields};
  const link={dataset:{commercialStyle:style.options[1].value,buyerAction:'quote_start_click'},addEventListener(_,fn){clicks.style=fn;}};
  const custom={dataset:{inquiryRoute:'custom-design',buyerAction:'quote_start_click'},addEventListener(_,fn){clicks.custom=fn;}};
  const window={location:{origin:'https://glorystarwearing.com',pathname:`/${page}/`,assign:url=>navigations.push(url)},gtag:(...args)=>events.push(args),open:()=>{if(openThrows) throw new Error('Simulated popup block');return popup?{opener:{},location:{replace:url=>navigations.push(url)}}:null;},setTimeout(){}};
  const document={addEventListener:(_,fn)=>fn(),createElement:()=>({focus(){},setAttribute(){},removeAttribute(name){delete this[name];}}),querySelector:()=>form,querySelectorAll:()=>[link,custom]};
  const links = loadHelper ? loadDraftHelper(window, form) : fallbackLinks;
  vm.runInNewContext(source,{document,window,localStorage:{getItem:()=>consent},encodeURIComponent});
  const dispatch=(name,arg)=>(listeners[name]||[]).forEach(fn=>fn(arg));
  const compatListeners={input:arg=>dispatch('input',arg),change:arg=>dispatch('change',arg),submit:arg=>dispatch('submit',arg)};
  return { links,attrs,events,navigations,listeners:compatListeners,clicks,style,route,submit,unit,pairing:pairingLabel?specific:null};
}
test('each commercial page preserves its product category, selected SKU, sourcing route and complete draft',()=>{
  for(const page of pages) {
    const f=fixture(page);f.clicks.style();assert.equal(f.route.value,'selected-styles');f.clicks.custom();assert.equal(f.route.value,'custom-design');
    f.listeners.input();f.listeners.input();f.listeners.submit({preventDefault(){}});
    assert.equal(f.navigations.length,1);const text=new URL(f.navigations[0]).searchParams.get('text');
    assert(text.startsWith(f.attrs.draftIntro));assert(text.includes(f.style.options[1].text));
    assert(text.includes('Product page: https://glorystarwearing.com'+f.style.options[1].dataset.source));
    assert(text.includes('Fit & logo? Keep this\nsecond line.'));assert(text.includes('Training and coverage brief'));
    assert.deepEqual(f.events.map(e=>e[1]),['quote_form_start','whatsapp_draft_opened']);
    assert.equal(f.events[0][2].product_interest,f.attrs.productInterest);assert.equal(f.events[0][2].form_name,f.attrs.analyticsForm);
    assert.doesNotMatch(JSON.stringify(f.events),/qa@example|QA buyer|Training and coverage|generate_lead/);
  }
});
test('mail drafts target the fixed business address and remain drafts; invalid entries cannot navigate',()=>{
  for(const page of pages){
    const f=fixture(page,{consent:'declined'});f.clicks.email();const url=new URL(f.navigations[0]);
    assert.equal(url.pathname,'kevin@glorystarwears.com');assert.equal(url.searchParams.get('subject'),f.attrs.inquirySubject);
    assert(url.searchParams.get('body').includes('Fit & logo? Keep this\nsecond line.'));assert.equal(f.events.length,0);
    const invalid=fixture(page,{valid:false});invalid.clicks.email();invalid.listeners.submit({preventDefault(){}});assert.equal(invalid.navigations.length,0);
  }
  const fallback=fixture(pages[2],{popup:false});fallback.listeners.submit({preventDefault(){}});assert.equal(fallback.navigations.length,0);assert.equal(fallback.submit.disabled,false);assert.match(fallback.links[0].href,/^https:\/\/wa.me\/8618020755949\?/);
});
test('published commercial copy keeps verified SKU facts, 3 required fields and truthful structured data',()=>{
  const editorial=JSON.parse(fs.readFileSync(new URL('../catalog-data/product-editorial.json',import.meta.url))).pages;
  const byRoute=new Map(Object.entries(editorial).map(([file,entry])=>['/'+file.replace('index.html',''),entry]));
  for(const page of pages){
    const html=readPage(page);assert.equal((html.match(/<(?:input|select|textarea)\b[^>]*\brequired\b/g)||[]).length,3);
    const form=html.match(/<form\b[^>]*data-commercial-inquiry[^>]*>.*?<\/form>/s)[0];
    assert.equal((form.match(/\bname=/g)||[]).length,0,'A script failure must not put personal fields in a GET URL');
    assert.doesNotMatch(html,/5 pieces per style|7 working days/,'Leggings-only commercial terms must not become category-wide promises');
    const graph=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
    const catalog=graph.find(n=>n['@type']==='ItemList'&&n['@id'].endsWith('#catalog-references'));assert.equal(catalog.itemListElement.length,3);
    for(const item of catalog.itemListElement){const route=new URL(item.url).pathname,entry=byRoute.get(route);assert(entry);assert.equal(item.name,entry.title);assert(html.includes(entry.sku));assert(html.includes(entry.material));}
    const faq=graph.find(n=>n['@type']==='FAQPage').mainEntity;
    const visible=[...html.matchAll(/<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/gs)].map(m=>[decode(m[1]),decode(m[2])]);
    assert.deepEqual(faq.map(q=>[q.name,q.acceptedAnswer.text]),visible);
  }
});
test('set inquiries retain the complete-set quantity unit in both contact drafts',()=>{
  for(const channel of ['whatsapp','email']) {
    const f=fixture('activewear-sets-manufacturer');
    f.unit.value='complete-sets';f.clicks.style();
    if(channel==='email') f.clicks.email();else f.listeners.submit({preventDefault(){}});
    const draft=new URL(f.navigations[0]).searchParams.get(channel==='email'?'body':'text');
    assert(draft.includes('Quantity unit: Complete sets (all included garments)'));
    assert(draft.includes(f.style.options[1].text));
    assert.doesNotMatch(JSON.stringify(f.events),/complete-sets|QA buyer|qa@example/);
  }
});

test('set inquiries preserve each color and size pairing on its own line',()=>{
  const pairingText='Black, top S / bottom M, 12 sets\nNavy, top M / bottom M, 10 sets';
  for(const channel of ['email','whatsapp']) {
    const f=fixture('activewear-sets-manufacturer');
    assert.ok(f.pairing,'The quote form needs a multiline size-pairing field');
    f.pairing.value=pairingText;
    if(channel==='email') f.clicks.email();else f.listeners.submit({preventDefault(){}});
    const draft=new URL(f.navigations[0]).searchParams.get(channel==='email'?'body':'text');
    assert.ok(draft.includes('Color and size pairings: '+pairingText));
    assert.doesNotMatch(JSON.stringify(f.events),/Black|Navy/);
  }
});

test('commercial landing forms fall back cleanly when GSWInquiry fails to load',()=>{
  const allowed=fixture(pages[0],{loadHelper:false,popup:true,consent:'declined'});
  allowed.listeners.submit({preventDefault(){}});
  assert.equal(allowed.navigations.length,1);assert.equal(allowed.submit.disabled,false);
  assert.match(allowed.navigations[0],/^https:\/\/wa\.me\/8618020755949\?/);

  const blocked=fixture(pages[1],{loadHelper:false,popup:false,consent:'declined'});
  blocked.listeners.submit({preventDefault(){}});
  assert.equal(blocked.navigations.length,0);assert.equal(blocked.submit.disabled,false);
  assert.equal(blocked.links.length,1);assert.equal(blocked.links[0].target,'_blank');
  assert.equal(blocked.links[0].rel,'noopener noreferrer');
  assert.match(blocked.links[0].href,/^https:\/\/wa\.me\/8618020755949\?/);
  blocked.listeners.input();assert.equal(blocked.links[0].hidden,true);assert.equal(blocked.links[0].href,undefined);
  blocked.listeners.submit({preventDefault(){}});assert.equal(blocked.links.length,1);assert.equal(blocked.links[0].hidden,false);

  const throwing=fixture(pages[2],{loadHelper:false,openThrows:true,consent:'declined'});
  throwing.listeners.submit({preventDefault(){}});
  assert.equal(throwing.navigations.length,0);assert.equal(throwing.submit.disabled,false);
  assert.equal(throwing.links.length,1);assert.match(throwing.links[0].href,/^https:\/\/wa\.me\/8618020755949\?/);
});
