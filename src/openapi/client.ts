export const openApiScript = String.raw`
// Enhance the same links and document that work with scripting turned off.
(() => {
  const list = document.querySelector(".api-list");
  const status = list?.querySelector(".api-status");
  const pane = list?.querySelector(".api-pane");
  const detail = pane?.querySelector(".api-detail");
  const body = pane?.querySelector(".api-content");
  const close = pane?.querySelector(".api-close");
  const method = list?.querySelector(".api-search select");
  const filter = () => method?.form?.requestSubmit();
  method?.addEventListener("change", filter);
  if (!list || !status || !pane || !detail || !body || !close) return;

  let current = list.querySelector('.api-row[aria-expanded="true"]');
  let request;
  function reveal(row) {
    const rect = row.getBoundingClientRect();
    if (rect.top < 72 || rect.bottom > innerHeight - 100) row.scrollIntoView({ block: "start" });
  }
  const select = async (row) => {
    request?.abort();
    const anchor = row ?? current;
    const before = anchor?.getBoundingClientRect().top;
    current?.setAttribute("aria-expanded", "false");
    current = row;
    pane.hidden = !row;
    if (row) {
      const group = row.closest("details");
      if (group) group.open = true;
      row.setAttribute("aria-expanded", "true");
      row.after(pane);
      detail.scrollTop = 0;
      status.textContent = "Loading details…";
      body.textContent = status.textContent;
    } else {
      status.textContent = "";
      body.replaceChildren();
    }
    // A long list reflows when the second column opens. Keep the chosen row under the pointer.
    if (anchor && before !== undefined) window.scrollBy(0, anchor.getBoundingClientRect().top - before);
    if (!row) return;
    reveal(row);
    const controller = new AbortController();
    request = controller;
    const url = new URL(row.href);
    url.searchParams.set("detail", "1");
    try {
      const response = await fetch(url, { signal: controller.signal, mode: "same-origin", redirect: "error" });
      if (!response.ok || response.headers.get("x-fibel-fragment") !== "operation") throw new Error("Missing operation");
      const html = await response.text();
      if (controller.signal.aborted) return;
      body.innerHTML = html;
      status.textContent = "Details loaded for " + url.searchParams.get("op") + ".";
    } catch {
      if (controller.signal.aborted) return;
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "Try again";
      retry.onclick = () => void select(row);
      status.textContent = "Could not load details. Try again.";
      body.replaceChildren("Could not load details. ", retry);
    }
  };
  const activate = (row) => {
    const active = row === current ? null : row;
    history.pushState(null, "", active?.href ?? close.href);
    (active ?? current)?.focus({ preventScroll: true });
    void select(active);
  };
  const timers = new Map();
  const copyText = async (button) => {
    const path = button.parentElement?.querySelector("code");
    const label = button.getAttribute("aria-label") ?? "Copy";
    const name = label === "Copy path" ? "Path" : label.slice(5);
    if (!path || button.disabled) return;
    clearTimeout(timers.get(button));
    delete button.dataset.copied;
    button.disabled = true;
    try {
      await navigator.clipboard.writeText(path.textContent ?? "");
      if (!button.isConnected) return;
      button.dataset.copied = "true";
      status.textContent = name + " copied.";
      button.title = "Copied";
    } catch {
      if (!button.isConnected) return;
      window.getSelection()?.selectAllChildren(path);
      status.textContent = name + " selected. Copy it with your keyboard or device menu.";
      button.title = "Copy selected text";
    } finally {
      button.disabled = false;
      if (button.isConnected) {
        timers.set(
          button,
          setTimeout(() => {
            timers.delete(button);
            delete button.dataset.copied;
            button.title = label;
          }, 2000),
        );
      }
    }
  };
  const click = (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (!(event.target instanceof Element)) return;
    const copy = event.target.closest(".api-copy");
    if (copy) return void copyText(copy);
    const link = event.target.closest(".api-row, .api-close");
    if (!link) return;
    event.preventDefault();
    activate(link === close ? null : link);
  };
  const keydown = (event) => {
    if (event.defaultPrevented) return;
    if (event.key === " " && event.target instanceof HTMLAnchorElement && event.target.matches(".api-row")) {
      event.preventDefault();
      if (!event.repeat) activate(event.target);
    } else if (event.key === "Escape" && current && !(event.target instanceof Element && event.target.closest(".api-search"))) {
      event.preventDefault();
      activate(null);
    }
  };
  const restore = () => {
    const params = new URLSearchParams(location.search);
    const owner = list.dataset.app ?? params.get("app");
    const key = params.get("op");
    const target = Array.from(list.querySelectorAll(".api-row")).find(
      (row) => row.dataset.app === owner && new URL(row.href).searchParams.get("op") === key,
    );
    void select(target ?? null);
  };
  list.addEventListener("click", click);
  list.addEventListener("keydown", keydown);
  window.addEventListener("popstate", restore);
  if (current && !location.hash) reveal(current);
  list.dataset.ready = "true";
})();
`;
