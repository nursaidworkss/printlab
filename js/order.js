/* =========================================================
   Конструктор заказа.
   Клиент отмечает, что ему нужно, — скрипт собирает текст
   сообщения и открывает Telegram с этим текстом.
   Ничего не отправляется на сервер: всё остаётся в браузере,
   черновик хранится только в localStorage этого устройства.
   ========================================================= */

const KEY = "printlab_order";
const BED = 26; // рабочая область принтера, см

export function createOrder({ root, colors, t, getLang, tgLink }) {
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];
  const form = $("#orderForm");
  const size = $("#size"), sizeOut = $("#sizeOut"), sizeHint = $("#sizeHint"), sizeBox = $("#sizeBox");
  const sizeUnknown = $("#sizeUnknown"), sizeBig = $("#sizeBig");
  const qty = $("#qty"), date = $("#orderDate"), note = $("#orderNote");
  const msgEl = $("#orderMsg"), send = $("#orderSend"), copyBtn = $("#orderCopy");

  /* ---------- Цвета: те же, что у 3D-модели, плюс «Любой» ---------- */
  function renderColors(selected) {
    const lang = getLang();
    $("#orderColors").innerHTML = [
      `<label class="sw-r sw-r--any"><input type="radio" name="color" value="any"${selected === "any" ? " checked" : ""}><span>${t("order.colorAny")}</span></label>`,
      ...colors.map((c) => `<label class="sw-r" title="${c[lang]}"><input type="radio" name="color" value="${c.id}"${selected === c.id ? " checked" : ""} aria-label="${c[lang]}"><span style="--c:${c.hex}"></span></label>`),
    ].join("");
  }

  /* ---------- Состояние формы ---------- */
  const read = () => {
    const fd = new FormData(form);
    return {
      what: fd.get("what") || "fidget",
      size: +size.value,
      sizeMode: sizeUnknown.checked ? "unknown" : sizeBig.checked ? "big" : "cm",
      mat: fd.get("mat") || "help",
      color: fd.get("color") || "any",
      qty: Math.min(999, Math.max(1, parseInt(qty.value, 10) || 1)),
      when: fd.get("when") || "any",
      date: date.value,
      note: note.value.trim().slice(0, 400),
    };
  };

  function write(s) {
    const set = (name, v) => { const el = form.querySelector(`[name="${name}"][value="${v}"]`); if (el) el.checked = true; };
    set("what", s.what); set("mat", s.mat); set("when", s.when);
    size.value = s.size; sizeUnknown.checked = s.sizeMode === "unknown"; sizeBig.checked = s.sizeMode === "big";
    qty.value = s.qty; date.value = s.date || ""; note.value = s.note || "";
    renderColors(s.color);
  }

  const fmtDate = (iso) => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y}`; };

  // текст сообщения — его же видно в «пузыре» Telegram справа
  function message(s) {
    const color = s.color === "any" ? t("m.colorAny") : colors.find((c) => c.id === s.color)[getLang()];
    const sizeText = s.sizeMode === "unknown" ? t("m.sizeUnknown") : s.sizeMode === "big" ? t("m.sizeBig") : t("m.sizeVal").replace("{n}", s.size);
    const when = s.when === "date" && s.date ? t("m.whenDate").replace("{d}", fmtDate(s.date)) : t("m.whenAny");
    const lines = [
      t("msg.hello"),
      "",
      `• ${t("m.what")}: ${t("order.w." + s.what).toLowerCase()}`,
      `• ${t("m.size")}: ${sizeText}`,
      `• ${t("m.mat")}: ${s.mat === "help" ? t("m.matHelp") : s.mat}`,
      `• ${t("m.color")}: ${color}`,
      `• ${t("m.qty")}: ${t("m.pcs").replace("{n}", s.qty)}`,
      `• ${t("m.when")}: ${when}`,
    ];
    if (s.note) lines.push(`• ${t("m.note")}: ${s.note}`);
    lines.push("", t("m.photo"));
    return lines.join("\n");
  }

  /* ---------- Размер: ползунок + схема стола принтера ---------- */
  function drawSize(s) {
    const off = s.sizeMode !== "cm";
    size.disabled = s.sizeMode === "unknown";
    root.classList.toggle("is-size-unknown", s.sizeMode === "unknown");
    const cm = s.sizeMode === "big" ? BED : s.size;
    const px = Math.max(6, (cm / BED) * 100);         // стол на схеме — 100 единиц
    sizeBox.setAttribute("x", 10 + (100 - px) / 2);
    sizeBox.setAttribute("y", 10 + (100 - px));
    sizeBox.setAttribute("width", px);
    sizeBox.setAttribute("height", px);
    sizeBox.classList.toggle("is-big", s.sizeMode === "big");
    sizeOut.textContent = s.sizeMode === "unknown" ? "?" : s.sizeMode === "big" ? "> 26" : t("order.sizeVal").replace("{n}", s.size);
    const hint = s.sizeMode === "unknown" ? t("order.sizeUnknown") : s.sizeMode === "big" ? t("order.sizeBig")
      : t(s.size <= 5 ? "order.s1" : s.size <= 10 ? "order.s2" : s.size <= 17 ? "order.s3" : "order.s4");
    sizeHint.textContent = hint;
    size.setAttribute("aria-valuetext", off ? hint : `${s.size} ${getLang() === "uz" ? "sm" : "см"}, ${hint}`);
    size.style.setProperty("--p", `${((s.size - size.min) / (size.max - size.min)) * 100}%`);
  }

  function update() {
    const s = read();
    $("#dateWrap").hidden = s.when !== "date";
    drawSize(s);
    const text = message(s);
    msgEl.textContent = text;
    send.href = tgLink(text);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* приватный режим — просто не сохраняем */ }
  }

  /* ---------- События ---------- */
  form.addEventListener("input", (e) => {
    if (e.target === sizeUnknown && sizeUnknown.checked) sizeBig.checked = false;
    if (e.target === sizeBig && sizeBig.checked) sizeUnknown.checked = false;
    if (e.target === size) { sizeBig.checked = false; }
    if (e.target === date && date.value) form.querySelector('[name="when"][value="date"]').checked = true;
    update();
  });
  form.addEventListener("submit", (e) => e.preventDefault());
  $$("[data-step]").forEach((b) => b.addEventListener("click", () => {
    qty.value = Math.min(999, Math.max(1, (parseInt(qty.value, 10) || 1) + +b.dataset.step));
    update();
  }));
  qty.addEventListener("blur", () => { qty.value = read().qty; update(); });

  // дата: не раньше сегодняшней
  const today = new Date(); today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  date.min = today.toISOString().slice(0, 10);

  let copyTimer = 0;
  copyBtn.addEventListener("click", async () => {
    const text = msgEl.textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // запасной путь для старых браузеров
      const ta = Object.assign(document.createElement("textarea"), { value: text });
      ta.style.cssText = "position:fixed;opacity:0"; document.body.append(ta); ta.select();
      try { document.execCommand("copy"); } catch { /* ничего */ }
      ta.remove();
    }
    const label = copyBtn.querySelector("span");
    label.textContent = t("order.copied");
    copyBtn.classList.add("is-done");
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { label.textContent = t("order.copy"); copyBtn.classList.remove("is-done"); }, 2200);
  });

  const DEFAULT = { what: "fidget", size: 8, sizeMode: "cm", mat: "help", color: "any", qty: 1, when: "any", date: "", note: "" };
  $("#orderReset").addEventListener("click", () => { write(DEFAULT); update(); });

  // восстановить черновик, если клиент уже начинал
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { saved = null; }
  const start = { ...DEFAULT, ...(saved || {}) };
  if (start.date && start.date < date.min) { start.date = ""; start.when = "any"; }
  write(start);

  return {
    // при смене языка — перерисовать цвета и текст
    render() { const s = read(); renderColors(s.color); update(); },
  };
}
