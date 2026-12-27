import { act } from '@testing-library/react';
import { expect, test } from 'vitest';
import { startPage } from '../../client/lib/mount.jsx';

test('an inline page bundle leaves the host dashboard root intact', async () => {
  document.body.innerHTML = '<main data-react-root>Dashboard</main><div id="inline"></div>';
  const dashboard = document.querySelector('[data-react-root]');
  const inline = document.querySelector('#inline');
  const App = () => <p>Inline tool</p>;

  try {
    await act(async () => {
      startPage({ App, panel: 'mountInlineTest' }, false);
    });
    expect(dashboard.textContent).toBe('Dashboard');

    await act(async () => {
      void window.mountInlineTest(inline);
    });
    expect(inline.textContent).toBe('Inline tool');
    expect(dashboard.textContent).toBe('Dashboard');
  } finally {
    delete window.mountInlineTest;
    document.body.replaceChildren();
  }
});
