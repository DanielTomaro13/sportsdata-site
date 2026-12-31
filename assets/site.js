/* Small things every page uses. Nothing here is needed to read a page. */
(() => {
  // the narrow-screen menus close when you pick a link on the same page
  for (const id of ["menu", "sites"]) {
    const menu = document.getElementById(id);
    menu?.addEventListener("click", (e) => { if (e.target.closest("a") && menu.matches(":popover-open")) menu.hidePopover(); });
  }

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
})();
