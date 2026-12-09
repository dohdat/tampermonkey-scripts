(() => {
  try {
    const root = document.documentElement;
    const themeId = localStorage.getItem("skedpal-theme-id-v1");
    if (!themeId) {return;}

    const light = themeId.startsWith("light-");
    root.dataset.themeId = themeId;
    root.dataset.themeMode = light ? "light" : "dark";
    root.classList.toggle("dark", !light);
  } catch {
    // Theme persistence in IndexedDB remains authoritative when storage is unavailable.
  }
})();
