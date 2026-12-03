/* =========================================================
   PrintLab 3D — логика страницы
   ========================================================= */
import { contacts, colors } from "./config.js?v=5";
import { dict } from "./i18n.js?v=5";
import { createModelViewer } from "./model3d.js?v=5";
import { createOrder } from "./order.js?v=5";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Каждый блок запускаем отдельно: если один сломается на старом телефоне,
// остальное (и главное — сам текст страницы) продолжит работать.
const safe = (name, fn) => { try { return fn(); } catch (err) { console.error(`[PrintLab] ${name}:`, err); return null; } };

/* ---------- Появление блоков — первым делом, чтобы контент никогда не остался скрытым ---------- */
safe("reveal", () => {
  const show = (el) => el.classList.add("is-in");
  if (reduced || !("IntersectionObserver" in window)) { $$(".reveal").forEach(show); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { show(e.target); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  $$(".reveal").forEach((el) => io.observe(el));
});
window.__printlabReady = true; // страховка в index.html видит, что скрипт запустился

/* ---------- Язык ---------- */
// ссылка ?lang=uz → сохранённый выбор → язык браузера (узбекский) → русский по умолчанию
const browserLang = (navigator.language || "").toLowerCase().startsWith("uz") ? "uz" : "ru";
const urlLang = new URLSearchParams(location.search).get("lang");
const savedLang = (() => { try { return localStorage.getItem("printlab_lang"); } catch { return null; } })();
let lang = ["ru", "uz"].includes(urlLang) ? urlLang : savedLang || browserLang;
const t = (key) => (dict[lang] && dict[lang][key]) || dict.ru[key] || key;

function applyLang() {
  document.documentElement.lang = lang;
  document.title = t("meta.title");
  $$("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nAria)));
  $$("[data-i18n-ph]").forEach((el) => el.setAttribute("placeholder", t(el.dataset.i18nPh)));
  $$(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  $("#city").textContent = contacts.city[lang];
  safe("swatches", renderSwatches);
  safe("links", updateLinks);
  if (order) safe("order", () => order.render());
}
$$(".lang button").forEach((b) => b.addEventListener("click", () => {
  lang = b.dataset.lang;
  try { localStorage.setItem("printlab_lang", lang); } catch { /* приватный режим */ }
  applyLang();
}));

/* ---------- Контакты из config.js ---------- */
const tgLink = (text) => `https://t.me/${contacts.telegramUser}${text ? "?text=" + encodeURIComponent(text) : ""}`;

function updateLinks() {
  $$('[data-contact="telegram"]').forEach((a) => (a.href = tgLink(t("msg.hello"))));
  $$('[data-contact="phone"]').forEach((a) => (a.href = `tel:${contacts.phone}`));
  $$('[data-contact="channel"]').forEach((a) => (a.href = `https://t.me/${contacts.telegramChannel}`));
  $$('[data-contact="instagram"]').forEach((a) => (a.href = `https://instagram.com/${contacts.instagram}`));
  $$('[data-text="phone"]').forEach((el) => (el.textContent = contacts.phoneText));
  $$('[data-text="telegram"]').forEach((el) => (el.textContent = "@" + contacts.telegramUser));
  $$('[data-text="channel"]').forEach((el) => (el.textContent = "@" + contacts.telegramChannel));
  $$('[data-text="instagram"]').forEach((el) => (el.textContent = "@" + contacts.instagram));
  updateOrderLink();
}
// пока нет Instagram или телефона — их кнопки скрыты, а не ведут «в никуда»
if (!contacts.instagram) $$('[data-needs="instagram"]').forEach((el) => (el.hidden = true));
if (!contacts.phone) $$('[data-needs="phone"]').forEach((el) => (el.hidden = true));

/* ---------- 3D-модель ---------- */
const state = { shape: "ico", color: colors[0] };
const layerEl = $("#layerNum"), statusEl = $("#layerStatus");
// если 3D не запустилось — подставляем «пустышку», чтобы кнопки не ломали страницу
const viewer = safe("3d", () => createModelViewer($("#model"), {
  reduced,
  onLayer: (n, total, done) => {
    layerEl.textContent = `${String(n).padStart(2, "0")} / ${total}`;
    statusEl.textContent = done ? t("viewer.done") : t("viewer.layer");
    statusEl.classList.toggle("is-done", done);
  },
})) || { setShape() {}, setColor() {}, replay() {} };

$$("[data-shape]").forEach((b) => b.addEventListener("click", () => {
  state.shape = b.dataset.shape;
  $$("[data-shape]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  viewer.setShape(state.shape);
  updateOrderLink();
}));

function renderSwatches() {
  const box = $("#swatches");
  box.innerHTML = colors.map((c) => `
    <button type="button" class="swatch" style="--c:${c.hex}" data-color="${c.id}"
      aria-pressed="${c.id === state.color.id}" aria-label="${c[lang]}" title="${c[lang]}"></button>`).join("");
  $("#colorName").textContent = state.color[lang];
  $$(".swatch", box).forEach((b) => b.addEventListener("click", () => {
    state.color = colors.find((c) => c.id === b.dataset.color);
    $$(".swatch", box).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $("#colorName").textContent = state.color[lang];
    viewer.setColor(state.color.hex);
    updateOrderLink();
  }));
}

// «Хочу такую» — открывает Telegram с готовым текстом заказа
function updateOrderLink() {
  const name = t("shape." + state.shape), shape = name[0].toLowerCase() + name.slice(1); // «Кубик D12» → «кубик D12»
  const text = t("msg.model").replace("{shape}", shape).replace("{color}", state.color[lang]);
  $("#orderModel").href = tgLink(text);
}
$("#replay").addEventListener("click", () => viewer.replay());
/* ---------- Конструктор заказа ---------- */
const orderRoot = $("#orderRoot");
const order = orderRoot ? safe("order", () => createOrder({ root: orderRoot, colors, t, getLang: () => lang, tgLink })) : null;

/* ---------- Навигация ---------- */
safe("nav", () => {
  const header = $(".header");
  const onScroll = () => header.classList.toggle("is-scrolled", scrollY > 20);
  onScroll(); addEventListener("scroll", onScroll, { passive: true });

  const burger = $("#burger"), menu = $("#menu");
  const setMenu = (open) => {
    burger.setAttribute("aria-expanded", String(open));
    menu.classList.toggle("is-open", open);
    document.body.classList.toggle("is-locked", open);
  };
  burger.addEventListener("click", () => setMenu(burger.getAttribute("aria-expanded") !== "true"));
  $$("a", menu).forEach((a) => a.addEventListener("click", () => setMenu(false)));
  addEventListener("keydown", (e) => e.key === "Escape" && setMenu(false));
  const mq = matchMedia("(min-width: 900px)"), onMq = (e) => e.matches && setMenu(false);
  // старые iPhone (iOS 13 и ниже) знают только addListener
  if (mq.addEventListener) mq.addEventListener("change", onMq); else if (mq.addListener) mq.addListener(onMq);
});

/* ---------- Нижняя панель на телефоне: после первого экрана, кроме конструктора и контактов ---------- */
safe("bar", () => {
  if (!("IntersectionObserver" in window)) return;
  const bar = $("#bar"), barState = { past: false, end: false, order: false };
  const updBar = () => {
    // в конструкторе заказа своя кнопка «Отправить» — панель там не нужна
    const show = barState.past && !barState.end && !barState.order;
    bar.classList.toggle("is-shown", show);
    bar.setAttribute("aria-hidden", String(!show));
    $$("a", bar).forEach((a) => (a.tabIndex = show ? 0 : -1));
  };
  new IntersectionObserver(([e]) => { barState.past = !e.isIntersecting && e.boundingClientRect.top < 0; updBar(); }, { rootMargin: "0px 0px -30% 0px" }).observe($(".hero"));
  new IntersectionObserver(([e]) => { barState.end = e.isIntersecting; updBar(); }).observe($("#contacts"));
  if (orderRoot) new IntersectionObserver(([e]) => { barState.order = e.isIntersecting; updBar(); }, { rootMargin: "-20% 0px -20% 0px" }).observe(orderRoot);
});

safe("year", () => { $("#year").textContent = new Date().getFullYear(); });
safe("lang", applyLang);
