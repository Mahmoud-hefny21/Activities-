(() => {
  window.createMiuGoogleButton = (host, text = 'signin_with') => {
    let width = 0;
    let frame;
    const render = () => {
      const availableWidth = Math.min(400, Math.floor(host.clientWidth));
      if (availableWidth < 120 || availableWidth === width) return;
      width = availableWidth;
      host.replaceChildren();
      window.google.accounts.id.renderButton(host, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        logo_alignment: 'left',
        locale: 'en',
        text,
        width
      });
    };
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(render);
      });
      observer.observe(host);
    }
    return () => {
      width = 0;
      render();
    };
  };
})();
