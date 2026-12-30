import test from 'node:test';
import assert from 'node:assert/strict';
import { createInquiryHandler, smtpSettings, recipient } from '../server/inquiry.mjs';

const env = { INQUIRY_EMAIL_ENABLED:'true', SMTP_HOST:'smtp.example.test', SMTP_PORT:'465', SMTP_USER:recipient, SMTP_PASSWORD:'test-only-not-a-credential' };
const payload = { requestId:'a344f680-a4cb-4fad-9d22-b8f645b0dbe1',name:'QA buyer',email:'buyer@example.test',message:'Sample request',interest:'leggings',page:'https://glorystarwearing.com/request-a-quote/?email=private' };
const request = (body=payload,headers={}) => ({ method:'POST', headers:{ origin:'https://glorystarwearing.com','content-type':'application/json','x-vercel-forwarded-for':'192.0.2.1',...headers }, body });
const response = () => ({ headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(value){this.body=value;return this;} });

test('email is unavailable until explicitly enabled with TLS SMTP configuration', async () => {
  let sends=0;
  const handler=createInquiryHandler({env:{},sendMail:async()=>{sends++;}});
  const get=response(); await handler({method:'GET'},get);
  assert.deepEqual(get.body,{enabled:false}); assert.equal(get.headers['Cache-Control'],'no-store');
  const post=response(); await handler(request(),post);
  assert.equal(post.code,503); assert.equal(sends,0);
  assert.equal(smtpSettings({...env,SMTP_PORT:'25'}),null);
  assert.equal(smtpSettings({...env,SMTP_PORT:'587'}).requireTLS,true);
});

test('unsafe or incomplete requests do not reach SMTP', async () => {
  let sends=0;
  const handler=createInquiryHandler({env,sendMail:async()=>{sends++;}});
  const cases=[
    [request(payload,{origin:'https://other.example'}),403],
    [request(payload,{'content-type':'text/plain'}),415],
    [request({...payload,email:'victim@example.test\r\nBcc:other@example.test'}),400],
    [request({...payload,message:''}),400],
    [request({...payload,message:'x'.repeat(1501)}),400],
    [request({...payload,page:'https://other.example/'}),400],
    [request({...payload,website_confirm:'bot'}),400],
  ];
  for (const [req,code] of cases) { const res=response(); await handler(req,res); assert.equal(res.code,code); }
  assert.equal(sends,0);
});

test('concurrent retries deliver once, with fixed recipient and no public answers', async () => {
  const sent=[]; let finish;
  const wait=new Promise(resolve=>{finish=resolve;});
  const handler=createInquiryHandler({env,sendMail:async mail=>{sent.push(mail);await wait;return {accepted:[recipient]};}});
  const first=response(),second=response();
  const jobs=[handler(request({...payload,to:'attacker@example.test'}),first),handler(request(payload),second)];
  assert.equal(sent.length,1); assert.equal(first.code,undefined);
  finish(); await Promise.all(jobs);
  assert.equal(first.code,200); assert.deepEqual(first.body,second.body);
  assert.equal(sent[0].to,recipient); assert.deepEqual(sent[0].replyTo,{address:payload.email});
  assert.doesNotMatch(sent[0].text,/email=private/);
  assert.doesNotMatch(JSON.stringify(first.body),/QA buyer|buyer@example|Sample request/);
  const changed=response(); await handler(request({...payload,message:'changed'}),changed);
  assert.equal(changed.code,409); assert.equal(sent.length,1);
});

test('SMTP rejection and network failure never report success and allow an explicit retry', async () => {
  let sends=0;
  const handler=createInquiryHandler({env,sendMail:async()=>{sends++;if(sends===1)throw Error('private SMTP diagnostic');return {accepted:[]};}});
  for(let i=0;i<2;i++){const res=response();await handler(request(),res);assert.equal(res.code,502);assert.doesNotMatch(JSON.stringify(res.body),/private SMTP/);}
  assert.equal(sends,2);
});

test('new attempts are rate limited within an instance and recover after the window', async () => {
  let clock=1000,sends=0;
  const handler=createInquiryHandler({env,now:()=>clock,sendMail:async()=>{sends++;return {accepted:[recipient]};}});
  for(let i=0;i<6;i++){
    const res=response(); await handler(request({...payload,requestId:`a344f680-a4cb-4fad-9d22-b8f645b0dbe${i}`}),res);
    assert.equal(res.code,i<5?200:429);
  }
  assert.equal(sends,5);clock+=900001;
  const res=response();await handler(request(payload),res);assert.equal(res.code,200);assert.equal(sends,6);
});

test('availability requires successful SMTP authentication and caches simultaneous checks without sending mail',async()=>{
  let clock=1000,checks=0,sends=0,working=false;const logs=[];
  const handler=createInquiryHandler({env,now:()=>clock,verifyMail:async()=>{checks++;if(!working)throw Object.assign(Error('private credentials'),{code:'EAUTH'});},sendMail:async()=>{sends++;},log:e=>logs.push(e)});
  const a=response(),b=response();await Promise.all([handler({method:'GET'},a),handler({method:'GET'},b)]);
  assert.equal(checks,1);assert.equal(a.body.enabled,false);assert.equal(b.body.enabled,false);assert.equal(sends,0);assert.doesNotMatch(JSON.stringify(logs),/private credentials|SMTP_PASSWORD|qa@example/);
  working=true;clock+=15001;const c=response();await handler({method:'GET'},c);assert.equal(c.body.enabled,true);assert.equal(checks,2);
});
test('full set requirements reach the fixed mailbox and only reference/status are logged',async()=>{
  const sent=[],logs=[];const handler=createInquiryHandler({env,sendMail:async m=>{sent.push(m);return {accepted:[recipient]};},log:e=>logs.push(e)});
  const res=response();await handler(request({...payload,unit:'complete-sets',specific:'Top M / bottom L',quantity:'50 complete sets',formName:'activewear_sets_landing',language:'en-US',website:'https://example.test/'+'a'.repeat(400),timing:'x'.repeat(200)}),res);
  assert.equal(res.code,200);assert.match(sent[0].text,/unit: complete-sets/);assert.match(sent[0].text,/specific: Top M \/ bottom L/);assert.equal(sent[0].to,recipient);
  assert.equal(logs[0].event,'inquiry_mail_accepted');assert.equal(logs[0].reference,payload.requestId);assert.doesNotMatch(JSON.stringify(logs),/buyer@example|Sample request|Top M/);
});
