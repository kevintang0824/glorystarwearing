(() => {
  const forms = [...document.querySelectorAll('form[data-whatsapp-form], form.elementor-form, form[data-commercial-inquiry], form[data-leggings-inquiry], form[data-native-inquiry]')];
  if (!forms.length) return;
  const messages = {
    en:['Send inquiry by email','Sending…','Accepted for email delivery. Reference: ','Delivery could not be confirmed. Your details remain here. Retry, or use WhatsApp or direct email.','This button sends your details securely to the Glory Star Wear team by email. See our Privacy Policy.'],
    fr:['Envoyer la demande par e-mail','Envoi…','Demande acceptée pour envoi par e-mail. Référence : ','Envoi non confirmé. Vos informations restent ici. Réessayez ou utilisez WhatsApp ou votre messagerie.','Ce bouton transmet vos informations de manière sécurisée à Glory Star Wear par e-mail. Consultez notre politique de confidentialité.'],
    es:['Enviar consulta por correo','Enviando…','Solicitud aceptada para envío por correo. Referencia: ','No se pudo confirmar el envío. Tus datos siguen aquí. Reintenta o usa WhatsApp o tu correo.','Este botón envía tus datos de forma segura a Glory Star Wear por correo. Consulta nuestra política de privacidad.'],
    pt:['Enviar pedido por e-mail','A enviar…','Pedido aceite para envio por e-mail. Referência: ','Não foi possível confirmar o envio. Os dados continuam aqui. Tente novamente ou use WhatsApp ou e-mail direto.','Este botão envia os seus dados de forma segura à Glory Star Wear por e-mail. Consulte a nossa política de privacidade.'],
    ru:['Отправить запрос по электронной почте','Отправка…','Запрос принят для отправки по электронной почте. Номер: ','Отправка не подтверждена. Данные сохранены в форме. Повторите попытку или используйте WhatsApp либо свою почту.','Эта кнопка безопасно отправляет ваши данные команде Glory Star Wear по электронной почте. См. политику конфиденциальности.'],
    'zh-cn':['通过邮件提交询价','正在发送…','邮件服务器已接受询价，编号：','暂未确认送达，您填写的资料仍保留在表单中。请重试，或通过 WhatsApp／邮箱直接联系。','此按钮将通过加密连接把您填写的资料发送至 Glory Star Wear 的企业邮箱。详见隐私政策。'],
  };
  const language = document.documentElement.lang.toLowerCase();
  const copy = messages[language] || messages.en;
  const endpoint = '/api/inquiry/';
  const getValue = (form,selector) => form.querySelector(selector)?.value.trim() || '';
  const sourceUrl = value => {
    const match = value.match(/^\/(?:fr\/|es\/|pt\/|ru\/|zh-cn\/)?(products\/[a-z0-9-]+\/)$/);
    const locale = window.location.pathname.match(/^\/(fr|es|pt|ru|zh-cn)\//)?.[1];
    return match ? new URL(`/${locale ? locale + '/' : ''}${match[1]}`,window.location.origin).href : '';
  };
  const values = (form,honey) => {
    const params = new URLSearchParams(window.location.search);
    const style = form.querySelector('[data-field="style"]');
    const option = style?.value ? style.options[style.selectedIndex] : null;
    const [product,sku] = option ? option.text.split(' · SKU ') : [];
    return {
      name:getValue(form,'[autocomplete="name"], [name="name"]'), email:getValue(form,'input[type="email"]'),
      message:getValue(form,'textarea[data-field], textarea[name="message"]'),
      interest:getValue(form,'[data-field="interest"]') || form.dataset.productInterest || (form.hasAttribute('data-leggings-inquiry') ? 'leggings' : 'private-label-activewear'),
      country:getValue(form,'[autocomplete="country-name"]'), whatsapp:getValue(form,'[autocomplete="tel"]'),
      company:getValue(form,'[autocomplete="organization"]'), website:getValue(form,'[autocomplete="url"]'),
      route:getValue(form,'[data-field="route"], [data-field="form-field-field_b972650"], [data-field="contact-form-business-stage"]'),
      quantity:getValue(form,'[data-field="quantity"]'), timing:getValue(form,'[data-field="timing"]'),
      unit:getValue(form,'[data-field="unit"]'), specific:getValue(form,'[data-field="specific"]'),
      referral:getValue(form,'[data-field="form-field-field_105daad"], [data-field="contact-form-source"]'),
      sku:(sku || params.get('sku') || '').slice(0,100),
      product:(product || getValue(form,'[data-field="product"]') || params.get('product') || '').slice(0,300),
      source:sourceUrl(option?.dataset.source || params.get('source') || ''),
      page:window.location.origin + window.location.pathname,
      formName:form.dataset.analyticsForm || (form.hasAttribute('data-leggings-inquiry') ? 'leggings_landing' : form.hasAttribute('data-whatsapp-form') ? 'quote_page' : 'homepage_inquiry'),
      language, website_confirm:honey.value,
    };
  };
  const start = async () => {
    let config;
    const configController = new AbortController();
    const configTimer = window.setTimeout(() => configController.abort(),20000);
    try { const response = await fetch(endpoint,{ cache:'no-store',signal:configController.signal }); if (!response.ok) return; config = await response.json(); }
    catch { return; }
    finally { window.clearTimeout(configTimer); }
    if (config.enabled !== true || !window.crypto?.randomUUID) return;
    forms.forEach(form => {
      const submit = form.querySelector('[type="submit"]');
      if (!submit || form.dataset.emailReady) return;
      form.dataset.emailReady = 'true';
      const area = document.createElement('div');
      area.className = 'gsw-email-inquiry';
      area.style.cssText = 'width:100%;flex-basis:100%;margin-top:16px';
      const button = document.createElement('button');
      button.type = 'button'; button.className = submit.className; button.textContent = copy[0];
      const note = document.createElement('p'); note.className = 'form-note'; note.textContent = copy[4];
      const policy = document.createElement('a');
      const locale = window.location.pathname.match(/^\/(fr|es|pt|ru|zh-cn)\//)?.[1];
      policy.href = `/${locale ? locale + '/' : ''}privacy-policy/`;
      policy.textContent = ({fr:'Confidentialité',es:'Privacidad',pt:'Privacidade',ru:'Конфиденциальность','zh-cn':'隐私政策'})[language] || 'Privacy Policy';
      note.append(' ',policy);
      const status = document.createElement('p'); status.className = 'form-note'; status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
      const honey = document.createElement('input');
      honey.type = 'text'; honey.autocomplete = 'off'; honey.tabIndex = -1;
      honey.setAttribute('aria-hidden','true'); honey.style.cssText = 'position:absolute;left:-10000px;width:1px;height:1px';
      area.append(button,note,status,honey); form.append(area);
      let pending = false, reference = '', previous = '', accepted = '';
      form.addEventListener('input',() => { if (!pending) status.textContent = ''; });
      button.addEventListener('click',async () => {
        if (pending || !form.reportValidity()) return;
        const payload = values(form,honey);
        const signature = JSON.stringify(payload);
        if (signature === accepted) { status.textContent = copy[2] + reference; return; }
        if (signature !== previous || !reference) reference = window.crypto.randomUUID();
        previous = signature; payload.requestId = reference;
        pending = true; button.disabled = true; button.setAttribute('aria-busy','true'); button.textContent = copy[1]; status.textContent = '';
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(),35000);
        try {
          const response = await fetch(endpoint,{ method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal });
          const result = await response.json();
          if (!response.ok || result.status !== 'accepted' || result.reference !== reference) throw new Error('not confirmed');
          status.textContent = copy[2] + result.reference; accepted = signature;
          try {
            if (localStorage.getItem('gsw_analytics_consent') === 'accepted' && typeof window.gtag === 'function') {
              window.gtag('event','quote_submitted',{ method:'email',form_name:payload.formName,product_interest:payload.interest,page_path:window.location.pathname });
            }
          } catch { /* Analytics must not affect delivery. */ }
        } catch { status.textContent = copy[3] + ' (' + reference + ')'; }
        finally {
          window.clearTimeout(timer); pending = false; button.disabled = false; button.removeAttribute('aria-busy'); button.textContent = copy[0];
        }
      });
    });
  };
  start();
})();
