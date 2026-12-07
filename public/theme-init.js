try {
  if (localStorage.getItem('savi-theme') === 'light') {
    document.documentElement.dataset.theme = 'light';
    document.querySelector('meta[name="theme-color"]').content = '#f7f7f7';
  }
} catch {
  // Dark is the default when browser storage is unavailable.
}
