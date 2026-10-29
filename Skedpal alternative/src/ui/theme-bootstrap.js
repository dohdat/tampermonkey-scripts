(() => {
  const pagesByThemeId = {
    "light-daylight": "#f8fafc", "light-sky": "#f0f9ff", "light-lilac": "#faf5ff",
    "light-blush": "#fff1f2", "light-mint": "#ecfdf5", "light-sand": "#fffbeb"
  };

  try {
    const root = document.documentElement;
    const themeId = localStorage.getItem("skedpal-theme-id-v1");
    const page = pagesByThemeId[themeId];
    if (!page) {return;}

    root.dataset.themeId = themeId;
    root.dataset.themeMode = "light";
    root.classList.remove("dark");
    root.style.setProperty("--skedpal-bootstrap-page", page);
    root.style.backgroundColor = page;
  } catch {
    // Theme persistence in IndexedDB remains authoritative when storage is unavailable.
  }
})();
