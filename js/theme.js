// Applies the saved or system theme before first paint, so dark-mode visitors never see a
// light flash. Loaded without defer in <head>; keep it tiny because it blocks rendering.
(() => {
  let saved = null;
  try {
    saved = localStorage.getItem("theme");
  } catch {
    // localStorage unavailable (e.g. Safari private browsing)
  }
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle(
    "dark-mode",
    saved === "dark" || (!saved && prefersDark)
  );
})();
