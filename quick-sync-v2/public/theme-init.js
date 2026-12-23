(function () {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.classList.add('dark');
    }
    var fontLink = document.getElementById('ql-fonts');
    if (fontLink) {
      fontLink.rel = 'stylesheet';
    }
  } catch (e) {}
})();
