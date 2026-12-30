document.addEventListener('DOMContentLoaded', () => {
  const form = document.querySelector('[data-leggings-inquiry]');
  if (!form) return;
  const french = document.documentElement.lang === 'fr';
  const style = form.querySelector('[data-field="style"]');
  const route = form.querySelector('[data-field="route"]');
  const submit = form.querySelector('[type="submit"]');
  const email = form.querySelector('[data-email-draft]');
  const status = form.querySelector('[role="status"]');
  const track = (event, extra = {}) => {
    try {
      if (localStorage.getItem('gsw_analytics_consent') === 'accepted' && typeof window.gtag === 'function') {
        window.gtag('event', event, { form_name:'leggings_landing', product_interest:'leggings', page_path:window.location.pathname, ...extra });
      }
    } catch { /* Contact actions work without analytics or browser storage. */ }
  };
  let started = false, pending = false;
  form.addEventListener('input', () => {
    if (started) return;
    try { if (localStorage.getItem('gsw_analytics_consent') !== 'accepted') return; } catch { return; }
    started = true; track('quote_form_start');
  });
  document.querySelectorAll('a[href="#leggings-inquiry"]').forEach(link => {
    link.addEventListener('click', () => {
      const chosen = link.dataset.leggingsStyle;
      if (chosen && [...style.options].some(option => option.value === chosen)) style.value = chosen;
      const requested = chosen ? 'selected-styles' : link.dataset.inquiryRoute;
      if (requested && [...route.options].some(option => option.value === requested)) route.value = requested;
      if (!link.dataset.buyerAction) track('quote_start_click', { project_route:requested || 'unspecified' });
    });
  });
  const draft = () => {
    const lines = [french ? 'Bonjour Glory Star Wear, je souhaite un devis pour un projet de leggings.' : 'Hello Glory Star Wear, I would like a quote for a leggings project.', ''];
    form.querySelectorAll('[data-field]').forEach(field => {
      if (!field.value.trim()) return;
      const value = field.options ? field.options[field.selectedIndex].text : field.value.trim();
      lines.push(`${field.dataset.label}: ${value}`);
    });
    const option = style.options[style.selectedIndex];
    if (option?.dataset?.source) lines.push(`${french ? 'Fiche produit' : 'Product page'}: ${window.location.origin}${option.dataset.source}`);
    lines.push('', `${french ? 'Page de demande' : 'Inquiry page'}: ${window.location.origin}${window.location.pathname}`);
    return lines.join('\n');
  };
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (pending || !form.reportValidity()) return;
    pending = true; submit.disabled = true;
    const target = `https://wa.me/8618020755949?text=${encodeURIComponent(draft())}`;
    track('whatsapp_draft_opened', { project_route:route.value || 'unspecified' });
    status.textContent = french ? 'Brouillon préparé. Vérifiez-le et envoyez-le dans WhatsApp. Vos informations restent dans ce formulaire.' : 'Draft prepared. Review and send it in WhatsApp. Your details remain in this form.';
    const popup = window.open('', '_blank');
    if (popup) {
      popup.opener = null; popup.location.replace(target);
      window.setTimeout(() => { pending = false; submit.disabled = false; }, 2500);
    } else window.location.assign(target);
  });
  email.addEventListener('click', () => {
    if (!form.reportValidity()) return;
    track('email_draft_opened', { project_route:route.value || 'unspecified' });
    status.textContent = french ? 'Si votre messagerie ne s’ouvre pas, contactez kevin@glorystarwears.com. Les informations restent dans le formulaire.' : 'If your email app does not open, contact kevin@glorystarwears.com. Your details remain in the form.';
    window.location.assign(`mailto:kevin@glorystarwears.com?subject=${encodeURIComponent(french ? 'Demande de devis leggings' : 'Leggings project inquiry')}&body=${encodeURIComponent(draft())}`);
  });
  submit.disabled = false; email.disabled = false;
});
