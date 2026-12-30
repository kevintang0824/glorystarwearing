// Consent-controlled events. No form values or free-text URL parameters are collected.
document.addEventListener("DOMContentLoaded", () => {
  const analyticsAllowed = () => {
    try { return window.localStorage.getItem("gsw_analytics_consent") === "accepted"; }
    catch { return false; }
  };
  document.querySelectorAll("a[data-buyer-action]").forEach((link) => {
    link.addEventListener("click", () => {
      if (!analyticsAllowed() || typeof window.gtag !== "function") return;
      const allowed = new Set(["quote_start_click", "buyer_brief_download"]);
      if (!allowed.has(link.dataset.buyerAction)) return;
      window.gtag("event", link.dataset.buyerAction, {
        page_path: window.location.pathname,
        product_category: document.body.dataset.buyerCategory || "activewear",
        project_route: link.dataset.projectRoute || "unspecified",
      });
    });
  });
});
