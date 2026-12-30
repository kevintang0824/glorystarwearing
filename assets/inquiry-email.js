(() => {
  const forms = [...document.querySelectorAll('form[data-whatsapp-form], form.elementor-form, form[data-commercial-inquiry], form[data-leggings-inquiry], form[data-native-inquiry]')];
  const messages = {
    en:['Send inquiry by email','Sending…','Accepted for email delivery. Reference: ','Delivery could not be confirmed. Your details remain here. Retry, or use WhatsApp or direct email.','This button sends your details securely to the Glory Star Wear team by email. See our Privacy Policy.'],
    fr:['Envoyer la demande par e-mail','Envoi…','Demande acceptée pour envoi par e-mail. Référence : ','Envoi non confirmé. Vos informations restent ici. Réessayez ou utilisez WhatsApp ou votre messagerie.','Ce bouton transmet vos informations de manière sécurisée à Glory Star Wear par e-mail. Consultez notre politique de confidentialité.'],
    es:['Enviar consulta por correo','Enviando…','Solicitud aceptada para envío por correo. Referencia: ','No se pudo confirmar el envío. Tus datos siguen aquí. Reintenta o usa WhatsApp o tu correo.','Este botón envía tus datos de forma segura a Glory Star Wear por correo. Consulta nuestra política de privacidad.'],
    pt:['Enviar pedido por e-mail','A enviar…','Pedido aceite para envio por e-mail. Referência: ','Não foi possível confirmar o envio. Os dados continuam aqui. Tente novamente ou use WhatsApp ou e-mail direto.','Este botão envia os seus dados de forma segura à Glory Star Wear por e-mail. Consulte a nossa política de privacidade.'],
    ru:['Отправить запрос по электронной почте','Отправка…','Запрос принят для отправки по электронной почте. Номер: ','Отправка не подтверждена. Данные сохранены в форме. Повторите попытку или используйте WhatsApp либо свою почту.','Эта кнопка безопасно отправляет ваши данные команде Glory Star Wear по электронной почте. См. политику конфиденциальности.'],
    'zh-cn':['通过邮件提交询价','正在发送…','邮件服务器已接受询价，编号：','暂未确认送达，您填写的资料仍保留在表单中。请重试，或通过 WhatsApp／邮箱直接联系。','此按钮将通过加密连接把您填写的资料发送至 Glory Star Wear 的企业邮箱。详见隐私政策。'],
  };
  const outcomes = {
    en:['Submit inquiry','Inquiry received. Reference: ','Inquiry saved. Email notification could not be confirmed. Your details remain here. Reference: ','Open an email draft','Open WhatsApp in a new tab'],
    fr:['Envoyer la demande','Demande reçue. Référence : ','Demande enregistrée. Notification par e-mail non confirmée. Vos informations restent ici. Référence : ','Ouvrir un brouillon d’e-mail','Ouvrir WhatsApp dans un nouvel onglet'],
    es:['Enviar consulta','Consulta recibida. Referencia: ','Consulta guardada. El aviso por correo no se ha confirmado. Tus datos siguen aquí. Referencia: ','Abrir un borrador de correo','Abrir WhatsApp en una pestaña nueva'],
    pt:['Enviar pedido','Pedido recebido. Referência: ','Pedido guardado. A notificação por e-mail não foi confirmada. Os dados continuam aqui. Referência: ','Abrir um rascunho de e-mail','Abrir WhatsApp num novo separador'],
    ru:['Отправить запрос','Запрос получен. Номер: ','Запрос сохранён. Уведомление по почте не подтверждено. Ваши данные остались в форме. Номер: ','Открыть черновик письма','Открыть WhatsApp в новой вкладке'],
    'zh-cn':['提交询盘','询盘已收到，编号：','询盘已保存，邮件通知暂未确认。您填写的资料仍保留在表单中，编号：','打开邮件草稿','在新标签页打开 WhatsApp'],
  };
  const storageNotice = {
    en:'Glory Star Wear stores submitted details to answer your inquiry and notifies its business mailbox.',
    fr:'Glory Star Wear conserve les informations envoyées pour répondre à votre demande et avertit sa messagerie professionnelle.',
    es:'Glory Star Wear guarda los datos enviados para responder a tu consulta y avisa a su buzón comercial.',
    pt:'A Glory Star Wear guarda os dados enviados para responder ao pedido e notifica o seu e-mail comercial.',
    ru:'Glory Star Wear хранит отправленные данные для ответа на запрос и уведомляет свою деловую почту.',
    'zh-cn':'Glory Star Wear 会保存您提交的资料以回复询盘，并通知业务邮箱。',
  };
  const language = document.documentElement.lang.toLowerCase().replace(/^en-.+$/, 'en');
  const copy = messages[language] || messages.en;
  const feedback = outcomes[language] || outcomes.en;
  const siteOrigin = 'https://glorystarwearing.com';
  const recipient = 'kevin@glorystarwears.com';
  const endpoint = '/api/inquiry/';
  const fallbackLinks = new WeakMap();
  window.GSWInquiry = {
    openWhatsApp(form, target) {
      let link = fallbackLinks.get(form);
      if (link) { link.hidden = true; link.removeAttribute('href'); }
      let popup;
      try {
        popup = window.open('', '_blank');
        if (popup && !popup.closed) {
          popup.opener = null;
          popup.location.replace(target);
          return;
        }
      } catch {
        try { popup?.close(); } catch { /* Browser may block access. */ }
      }
      if (!link) {
        link = document.createElement('a');
        link.className = 'form-note';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = feedback[4];
        form.append(link);
        fallbackLinks.set(form, link);
        form.addEventListener('input', () => { link.hidden = true; link.removeAttribute('href'); });
        form.addEventListener('change', () => { link.hidden = true; link.removeAttribute('href'); });
      }
      link.href = target;
      link.hidden = false;
      link.focus();
    },
  };
  if (!forms.length) return;
  const getValue = (form,selector) => form.querySelector(selector)?.value.trim() || '';
  const sourceUrl = value => {
    const match = value.match(/^\/(?:fr\/|es\/|pt\/|ru\/|zh-cn\/)?(products\/[a-z0-9-]+\/)$/);
    const locale = window.location.pathname.match(/^\/(fr|es|pt|ru|zh-cn)\//)?.[1];
    return match ? new URL(`/${locale ? locale + '/' : ''}${match[1]}`,siteOrigin).href : '';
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
      page:siteOrigin + window.location.pathname,
      formName:form.dataset.analyticsForm || form.getAttribute?.('name') || (form.hasAttribute('data-leggings-inquiry') ? 'leggings_landing' : form.hasAttribute('data-whatsapp-form') ? 'quote_page' : 'homepage_inquiry'),
      language, website_confirm:honey.value,
    };
  };
  const start = () => {
    forms.forEach(form => {
      const submit = form.querySelector('[type="submit"]');
      if (!submit || form.dataset.emailReady) return;
      form.dataset.emailReady = 'true';
      const area = document.createElement('div');
      area.className = 'gsw-email-inquiry';
      area.style.cssText = 'width:100%;flex-basis:100%;margin-top:16px';
      const button = document.createElement('button');
      button.type = 'button'; button.className = submit.className; button.textContent = feedback[0];
      const note = document.createElement('p'); note.className = 'form-note'; note.textContent = storageNotice[language] || storageNotice.en;
      const policy = document.createElement('a');
      const locale = window.location.pathname.match(/^\/(fr|es|pt|ru|zh-cn)\//)?.[1];
      policy.href = `/${locale ? locale + '/' : ''}privacy-policy/`;
      policy.textContent = ({fr:'Confidentialité',es:'Privacidad',pt:'Privacidade',ru:'Конфиденциальность','zh-cn':'隐私政策'})[language] || 'Privacy Policy';
      note.append(' ',policy);
      const status = document.createElement('p'); status.className = 'form-note'; status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
      const honey = document.createElement('input');
      honey.type = 'text'; honey.name = 'website_confirm'; honey.autocomplete = 'off'; honey.tabIndex = -1;
      honey.setAttribute('aria-hidden','true'); honey.style.cssText = 'position:absolute;left:-10000px;width:1px;height:1px';
      if (window.crypto?.randomUUID) area.append(button,note,status,honey);
      if (!form.querySelector('[data-email-draft]')) {
        const manual = document.createElement('button');
        manual.type = 'button'; manual.className = submit.className; manual.textContent = feedback[3];
        manual.addEventListener('click', () => {
          if (!form.reportValidity()) return;
          const { website_confirm, ...details } = values(form,honey);
          const subject = ['Glory Star Wear inquiry', details.sku].filter(Boolean).join(' · ').replace(/[\r\n]/g, ' ');
          const draft = ['Glory Star Wear', ...Object.entries(details).filter(([,value]) => value).map(([key,value]) => `${key}: ${value}`)].join('\r\n');
          window.location.assign(`mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(draft)}`);
        });
        area.append(manual);
      }
      form.append(area);
      let pending = false;
      const receipts = new Map();
      form.addEventListener('input',() => { if (!pending) status.textContent = ''; });
      button.addEventListener('click',async () => {
        if (pending || !form.reportValidity()) return;
        const payload = values(form,honey);
        const signature = JSON.stringify(payload);
        const receipt = receipts.get(signature) || { reference: window.crypto.randomUUID() };
        const { reference } = receipt;
        if (receipt.text) { status.textContent = receipt.text; return; }
        receipts.set(signature, receipt);
        payload.requestId = reference;
        pending = true; button.disabled = true; button.setAttribute('aria-busy','true'); button.textContent = copy[1]; status.textContent = '';
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(),35000);
        try {
          const response = await fetch(endpoint,{ method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal });
          const result = await response.json();
          if (!response.ok || result.status !== 'accepted' || result.reference !== reference) {
            if (response.status === 502 && result.error === 'notification_unconfirmed' && result.reference === reference) {
              status.textContent = feedback[2] + reference;
              return;
            }
            throw new Error('not confirmed');
          }
          receipt.text = (result.notification === 'sent' ? copy[2] : feedback[1]) + result.reference;
          status.textContent = receipt.text;
          try {
            if (localStorage.getItem('gsw_analytics_consent') === 'accepted' && typeof window.gtag === 'function') {
              window.gtag('event','quote_submitted',{ method:'website',form_name:payload.formName,product_interest:payload.interest,page_path:window.location.pathname });
            }
          } catch { /* Analytics must not affect delivery. */ }
        } catch { status.textContent = copy[3] + ' (' + reference + ')'; }
        finally {
          window.clearTimeout(timer); pending = false; button.disabled = false; button.removeAttribute('aria-busy'); button.textContent = feedback[0];
        }
      });
    });
  };
  start();
})();
