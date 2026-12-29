// Runs before the first paint, so a saved theme never flashes. No saved value means "follow the system".
(() => {
  const root = document.documentElement;
  const read = () => {
    try {
      return localStorage.getItem('theme');
    } catch {
      return null;
    }
  };
  const apply = (mode) => {
    if (mode === 'auto') delete root.dataset.theme;
    else root.dataset.theme = mode;
  };
  const valid = (mode) => (mode === 'light' || mode === 'dark' ? mode : 'auto');
  let mode = valid(read());
  apply(mode);

  addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('.theme');
    if (!button) return;
    const show = () => {
      button.dataset.mode = mode;
      const text = `${button.dataset.label}: ${button.dataset[mode]}`;
      button.setAttribute('aria-label', text);
      button.title = text;
    };
    button.addEventListener('click', () => {
      mode = { auto: 'light', light: 'dark', dark: 'auto' }[mode];
      apply(mode);
      try {
        localStorage.setItem('theme', mode);
      } catch {
        // Private windows may refuse storage; the choice then lasts for this page.
      }
      show();
    });
    show();
    button.hidden = false;
  });
})();
