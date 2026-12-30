/* Small things every page uses. Nothing here is needed to read a page. */
(() => {
  // the narrow-screen menu closes when you pick a link on the same page
  const menu = document.getElementById("menu");
  menu?.addEventListener("click", (e) => { if (e.target.closest("a") && menu.matches(":popover-open")) menu.hidePopover(); });

  // copy buttons: <button data-copy="text">
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    let ok = true;
    try { await navigator.clipboard.writeText(b.dataset.copy); }
    catch {
      const t = Object.assign(document.createElement("textarea"), { value: b.dataset.copy });
      t.style.cssText = "position:fixed;opacity:0";
      document.body.append(t); t.select();
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      t.remove(); b.focus();
    }
    b.textContent = ok ? "Copied" : "Press ⌘C";
    b.classList.toggle("done", ok);
    clearTimeout(b._t);
    b._t = setTimeout(() => { b.textContent = "Copy"; b.classList.remove("done"); }, 1800);
  });

  // <span data-probe="https://…/api/health">: says "Live now" only after that server has answered
  for (const el of document.querySelectorAll("[data-probe]")) {
    fetch(el.dataset.probe, { signal: AbortSignal.timeout?.(6000), cache: "no-store" })
      .then((r) => r.ok ? r.json() : Promise.reject())
      .then((j) => { if (!j.ok) throw 0; el.textContent = "Live now"; el.classList.add("live"); })
      .catch(() => { el.textContent = "Live feed off, old capture only"; });
  }
})();
