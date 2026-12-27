// Replaces inline onload=/onclick= attributes so the Content-Security-Policy can forbid inline script.
//   <button data-action="history-back">                    -> back, or home when there is no history
//   <button data-action="reload">                          -> reload the page
//   <button data-close-dialog>  / data-close-dialog="id"   -> close the enclosing dialog / the dialog with that id
(() => {
  document.addEventListener('click', event => {
    const target =
      event.target instanceof Element
        ? event.target.closest('[data-action="history-back"], [data-action="reload"], [data-close-dialog]')
        : null;
    if (!target) return;
    if (target.dataset.action === 'history-back') {
      if (history.length > 1) history.back();
      else location.assign('/');
    } else if (target.dataset.action === 'reload') location.reload();
    else {
      const dialog = target.dataset.closeDialog ? document.getElementById(target.dataset.closeDialog) : target.closest('dialog');
      dialog?.close();
    }
  });
})();
