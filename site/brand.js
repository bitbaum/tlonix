// The name: Tlonix (chosen by G, 2026-12-18). It lives here and only here:
// every page loads this file first, and every occurrence of the name is derived from it.
//   - elements with data-brand get BRAND, elements with data-os get OS_NAME
//   - "{BRAND}" and "{OS}" in <title>, <meta content> and [data-brand-attr] attributes are replaced
// To rename: change the two lines below. Nothing else in the site names the product.
const BRAND = "Tlonix"; // in text always Tlonix; only the drawn wordmark says TLÖNIX (Cato, 2026-12-19; tools/brand/check.py)
const OS_NAME = BRAND;

(function applyBrand() {
  const sub = (s) => s.replaceAll("{BRAND}", BRAND).replaceAll("{OS}", OS_NAME);
  document.title = sub(document.title);
  document.querySelectorAll("meta[content*='{']").forEach((m) => m.setAttribute("content", sub(m.getAttribute("content"))));
  const fill = () => {
    document.querySelectorAll("[data-os]").forEach((el) => (el.textContent = OS_NAME));
    document.querySelectorAll("[data-brand]").forEach((el) => (el.textContent = BRAND));
    document.querySelectorAll("[data-brand-attr]").forEach((el) => {
      for (const a of el.dataset.brandAttr.split(",")) if (el.hasAttribute(a)) el.setAttribute(a, sub(el.getAttribute(a)));
    });
  };
  window.applyBrandText = fill; // the shared header and footer call this after they are inserted
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fill);
  else fill();
})();
