import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadDraftHelper } from './test-inquiry-browser.mjs';

const source = fs.readFileSync(new URL('../assets/leggings-inquiry.js', import.meta.url), 'utf8');
function fixture({fr=false,consent='declined',valid=true,popup=true,loadHelper=true,openThrows=false}={}) {
  const events=[],navigations=[],listeners={},clicks={},fallbackLinks=[];
  const select=(options,label)=>({options,dataset:{label},value:'',get selectedIndex(){return options.findIndex(o=>o.value===this.value);}});
  const style=select([{value:'',text:'Choose'},{value:'59338',text:'90/10 · SKU SP3003 RXW',dataset:{source:(fr?'/fr':'')+'/products/clothes-blank-gym-apparel-seamless-leggings-59338/'}}],fr?'Modèle / SKU':'Style / SKU');
  const route=select([{value:'',text:'Choose'},{value:'selected-styles',text:'Existing style'},{value:'custom-design',text:'Custom design'}],fr?'Type de projet':'Project route');
  const fields=[{value:'Buyer QA',dataset:{label:'Name'}},{value:'buyer@example.test',dataset:{label:'Email'}},style,route,{value:'Need logo & packaging? 20 pieces.',dataset:{label:'Requirements'}}];
  const submit={disabled:true},email={disabled:true,addEventListener(_,fn){clicks.email=fn;}},status={textContent:''};
  const form={reportValidity:()=>valid,addEventListener(event,fn){(listeners[event]||=[]).push(fn);},append(link){fallbackLinks.push(link);},querySelector(selector){return {'[data-field="style"]':style,'[data-field="route"]':route,'[type="submit"]':submit,'[data-email-draft]':email,'[role="status"]':status}[selector];},querySelectorAll:()=>fields};
  const styleLink={dataset:{leggingsStyle:'59338'},addEventListener(_,fn){clicks.style=fn;}},routeLink={dataset:{inquiryRoute:'custom-design'},addEventListener(_,fn){clicks.route=fn;}};
  const window={location:{origin:'https://glorystarwearing.com',pathname:(fr?'/fr':'')+'/custom-leggings-manufacturer/',assign:url=>navigations.push(url)},gtag:(...args)=>events.push(args),open:()=>{if(openThrows) throw new Error('Simulated popup block');return popup?{opener:{},location:{replace:url=>navigations.push(url)}}:null;},setTimeout(){}};
  const document={documentElement:{lang:fr?'fr':'en-US'},addEventListener:(_,fn)=>fn(),createElement:()=>({focus(){},setAttribute(){},removeAttribute(name){delete this[name];}}),querySelector:()=>form,querySelectorAll:()=>[styleLink,routeLink]};
  const links = loadHelper ? loadDraftHelper(window, form, fr ? 'fr' : 'en') : fallbackLinks;
  vm.runInNewContext(source,{document,window,localStorage:{getItem:()=>consent},encodeURIComponent});
  const dispatch=(name,arg)=>(listeners[name]||[]).forEach(fn=>fn(arg));
  const compatListeners={input:arg=>dispatch('input',arg),change:arg=>dispatch('change',arg),submit:arg=>dispatch('submit',arg)};
  return { links,clicks,listeners:compatListeners,style,route,submit,email,status,events,navigations};
}
test('selected style and language reach one WhatsApp draft; optional route changes preserve the brief',()=>{
  for(const fr of [false,true]) {
    const f=fixture({fr,consent:'accepted'});assert.equal(f.submit.disabled,false);
    f.clicks.style();assert.equal(f.style.value,'59338');assert.equal(f.route.value,'selected-styles');
    f.clicks.route();assert.equal(f.route.value,'custom-design');
    f.listeners.submit({preventDefault(){}});
    assert.equal(f.navigations.length,1);const draft=new URL(f.navigations[0]).searchParams.get('text');
    assert(draft.startsWith(fr?'Bonjour':'Hello'));assert(draft.includes('Need logo & packaging? 20 pieces.'));
    assert(draft.includes('https://glorystarwearing.com'+(fr?'/fr':'')+'/products/clothes-blank-gym-apparel-seamless-leggings-59338/'));
    assert.equal(f.events.at(-1)[1],'whatsapp_draft_opened');
    assert.doesNotMatch(JSON.stringify(f.events),/buyer@example|Buyer QA|packaging|generate_lead/);
  }
});
test('mail app draft has the fixed recipient and intact encoded text, with consent-gated non-lead events',()=>{
  const f=fixture();f.clicks.style();f.clicks.email();
  const url=new URL(f.navigations[0]);assert.equal(url.pathname,'kevin@glorystarwears.com');
  assert(url.searchParams.get('body').includes('Need logo & packaging? 20 pieces.'));
  assert(url.searchParams.get('body').includes('SKU SP3003 RXW'));assert.equal(f.events.length,0);
  const accepted=fixture({consent:'accepted'});accepted.listeners.input();accepted.listeners.input();accepted.clicks.email();
  assert.deepEqual(accepted.events.map(e=>e[1]),['quote_form_start','email_draft_opened']);
  assert.doesNotMatch(JSON.stringify(accepted.events),/buyer@example|generate_lead/);
});
test('invalid forms stay put; blocked WhatsApp popups keep the form ready and expose a separate link',()=>{
  const f=fixture({valid:false});f.listeners.submit({preventDefault(){}});f.clicks.email();assert.equal(f.navigations.length,0);
  const fallback=fixture({popup:false});fallback.listeners.submit({preventDefault(){}});assert.equal(fallback.navigations.length,0);assert.equal(fallback.submit.disabled,false);assert.match(fallback.links[0].href,/^https:\/\/wa.me\//);
});

test('leggings landing forms fall back cleanly in English and French when GSWInquiry fails to load',()=>{
  for(const fr of [false,true]) {
    const allowed=fixture({fr,loadHelper:false,popup:true});
    allowed.listeners.submit({preventDefault(){}});
    assert.equal(allowed.navigations.length,1);assert.equal(allowed.submit.disabled,false);
    assert.match(allowed.navigations[0],/^https:\/\/wa\.me\/8618020755949\?/);

    const blocked=fixture({fr,loadHelper:false,popup:false});
    blocked.listeners.submit({preventDefault(){}});
    assert.equal(blocked.navigations.length,0);assert.equal(blocked.submit.disabled,false);
    assert.equal(blocked.links.length,1);assert.equal(blocked.links[0].target,'_blank');
    assert.equal(blocked.links[0].rel,'noopener noreferrer');
    assert.equal(blocked.links[0].textContent,fr?'Ouvrir WhatsApp dans un nouvel onglet':'Open WhatsApp in a new tab');
    blocked.listeners.input();assert.equal(blocked.links[0].hidden,true);assert.equal(blocked.links[0].href,undefined);

    const throwing=fixture({fr,loadHelper:false,openThrows:true});
    throwing.listeners.submit({preventDefault(){}});
    assert.equal(throwing.navigations.length,0);assert.equal(throwing.submit.disabled,false);
    assert.equal(throwing.links.length,1);
  }
});
