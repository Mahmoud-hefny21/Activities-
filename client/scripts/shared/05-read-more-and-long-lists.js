// Fixed-size cards (MIU Hub, Events, Booths, Sponsors): a description longer than its two lines gets
// a "Read more" button that opens the card's popup (or a text popup for cards without one).
(() => {
  const mark = () =>
    document.querySelectorAll('.miu-hub-card .miu-hub-description').forEach(text => {
      const more = text.querySelector('.miu-read-more');
      const over = text.scrollHeight > text.clientHeight + 2;
      if (over && !more) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'miu-read-more';
        button.setAttribute('aria-label', 'Read more');
        text.append(button);
      } else if (!over && more) more.remove();
    });
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      mark();
    });
  };
  const start = () => {
    new MutationObserver(records => {
      if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && !n.classList.contains('miu-read-more')))) schedule();
    }).observe(document.body, { childList: true, subtree: true });
    addEventListener('resize', schedule);
    schedule();
  };
  if (typeof MutationObserver !== 'function' || typeof document.addEventListener !== 'function') return;
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);

  document.addEventListener(
    'click',
    event => {
      const more = event.target.closest?.('.miu-read-more');
      if (!more) return;
      event.preventDefault();
      event.stopPropagation();
      const card = more.closest('.miu-hub-card');
      const open = card?.querySelector('.miu-hub-circle-btn');
      if (open) {
        open.click();
        return;
      }
      const dialog = document.createElement('dialog');
      dialog.className = 'miu-read-more-dialog';
      dialog.innerHTML = '<header><h2></h2><button type="button" aria-label="Close">×</button></header><p></p>';
      dialog.querySelector('h2').textContent = card?.querySelector('.miu-hub-title')?.textContent || '';
      dialog.querySelector('p').textContent = more.parentElement.textContent;
      dialog.querySelector('button').addEventListener('click', () => dialog.close());
      dialog.addEventListener('click', e => {
        if (e.target === dialog) dialog.close();
      });
      dialog.addEventListener('close', () => dialog.remove());
      document.body.append(dialog);
      dialog.showModal();
    },
    true
  );
})();

// Long lists: a container with data-collapse-after="N" shows its first N items and a
// "Show all (total)" button; pressing it shows the rest ("Show less" folds it again).
(() => {
  const apply = list => {
    const limit = Number(list.dataset.collapseAfter) || 5;
    const items = [...list.children].filter(child => !child.matches('.miu-collapse-toggle'));
    let toggle = list.nextElementSibling?.matches('.miu-collapse-toggle') ? list.nextElementSibling : null;
    if (items.length <= limit) {
      items.forEach(item => {
        item.hidden = false;
      });
      toggle?.remove();
      return;
    }
    const open = list.dataset.collapseOpen === 'true';
    items.forEach((item, index) => {
      item.hidden = !open && index >= limit;
    });
    if (!toggle) {
      toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'secondary-btn miu-collapse-toggle';
      toggle.addEventListener('click', () => {
        list.dataset.collapseOpen = String(list.dataset.collapseOpen !== 'true');
        apply(list);
      });
      list.after(toggle);
    }
    toggle.textContent = open ? 'Show less' : `Show all (${items.length})`;
    toggle.setAttribute('aria-expanded', String(open));
  };
  const scan = () => document.querySelectorAll('[data-collapse-after]').forEach(apply);
  let queued = false;
  const start = () => {
    new MutationObserver(records => {
      if (
        queued ||
        !records.some(
          record =>
            record.target.closest?.('[data-collapse-after]') ||
            [...record.addedNodes].some(
              node => node.nodeType === 1 && (node.matches('[data-collapse-after]') || node.querySelector?.('[data-collapse-after]'))
            )
        )
      )
        return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        scan();
      });
    }).observe(document.body, { childList: true, subtree: true });
    scan();
  };
  if (typeof MutationObserver !== 'function' || typeof document.addEventListener !== 'function') return;
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
