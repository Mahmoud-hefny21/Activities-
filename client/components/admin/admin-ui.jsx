// Building blocks of the admin dashboard: buttons, status labels, menus, popups, side panels and the one
// list (search, filters, sorting, pages, selection) that every tool uses. Styles: assets/css/pages/admin.css.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { paths } from '../../lib/admin-icons.mjs';
import { confirmAction, matches, number, plain, request } from '../../lib/admin-api.mjs';
import { confirmQuestion } from '../shared/site-dialog.jsx';
import { FilterButton } from '../shared/filter-button.jsx';

export function Icon({ name }) {
  return (
    <svg
      className="ad-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: paths[name] || paths.grid }}
    />
  );
}

// kind: primary | danger | quiet (default: outlined). A link when it has href.
export function Button({ kind, icon, busy = false, disabled = false, small = false, className = '', children, ...props }) {
  const Tag = props.href ? 'a' : 'button';
  const own = Tag === 'button' ? { type: 'button', disabled: disabled || busy, 'aria-busy': busy || undefined } : {};
  return (
    <Tag
      {...own}
      {...props}
      className={['ad-btn', kind && `is-${kind}`, small && 'is-small', !children && 'is-icon', className].filter(Boolean).join(' ')}
    >
      {icon && <Icon name={icon} />}
      {children && <span>{children}</span>}
    </Tag>
  );
}

const TONES = { open: 'good', 'opening-soon': 'warn', full: 'info', closed: 'off', pending: 'warn', accepted: 'good', rejected: 'bad' };
export const STATUS_LABELS = {
  open: 'Open',
  'opening-soon': 'Opening soon',
  full: 'Full',
  closed: 'Closed',
  pending: 'Pending',
  accepted: 'Accepted',
  rejected: 'Rejected'
};
export const Status = ({ value, tone, children }) => (
  <span className={`ad-status is-${tone || TONES[value] || 'off'}`}>{children || STATUS_LABELS[value] || plain(value)}</span>
);

export function Avatar({ name, src, photo }) {
  const [broken, setBroken] = useState(false);
  return src && !broken ? (
    <img
      className={'ad-avatar' + (photo ? ' is-photo' : '')}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
    />
  ) : (
    <span className="ad-avatar" aria-hidden="true">
      {String(name || '?')
        .trim()
        .charAt(0)
        .toUpperCase()}
    </span>
  );
}

export const Empty = ({ icon = 'search', title, children, action }) => (
  <div className="ad-empty">
    <Icon name={icon} />
    <strong>{title}</strong>
    {children && <p>{children}</p>}
    {action}
  </div>
);
export const Notice = ({ tone = 'info', children, action }) => (
  <div className={`ad-notice is-${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
    <Icon name={tone === 'good' ? 'check' : 'alert'} />
    <div>{children}</div>
    {action}
  </div>
);
export const Panel = ({ title, note, actions, children, className = '' }) => (
  <section className={`ad-panel ${className}`.trim()}>
    {(title || actions) && (
      <header className="ad-panel-head">
        <div>
          {title && <h2>{title}</h2>}
          {note && <p>{note}</p>}
        </div>
        {actions && <div className="ad-panel-actions">{actions}</div>}
      </header>
    )}
    {children}
  </section>
);
export const Details = ({ items }) => (
  <dl className="ad-details">
    {items
      .filter(([, value]) => value != null && value !== '' && value !== '—')
      .map(([label, value], index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
  </dl>
);
export const Stats = ({ items, label = 'Totals' }) => (
  <section className="ad-stats" aria-label={label}>
    {items.map(({ label, value, note, href, icon }) => {
      const body = (
        <>
          {icon && <Icon name={icon} />}
          <strong>{value}</strong>
          <span>{label}</span>
          {note && <small>{note}</small>}
        </>
      );
      return href ? (
        <a key={label} href={href}>
          {body}
        </a>
      ) : (
        <div key={label}>{body}</div>
      );
    })}
  </section>
);
// A number with its share of the highest one beside it.
export const Meter = ({ value, max, label, title }) => (
  <span className="ad-meter" title={title}>
    <i style={{ '--ad-part': `${Math.min(100, (Number(value || 0) / max) * 100)}%` }} />
    <b>{label}</b>
  </span>
);
export const Loading = ({ children = 'Loading…' }) => (
  <div className="ad-loading" role="status">
    <span className="ad-sr">{children}</span>
    <i />
    <i />
    <i />
    <i />
    <i />
  </div>
);

export const Field = ({ label, hint, optional, wide, children }) => (
  <label className={'ad-field' + (wide ? ' is-wide' : '')}>
    <span className="ad-label">
      {label}
      {optional && <em>optional</em>}
    </span>
    {children}
    {hint && <small>{hint}</small>}
  </label>
);
// An MIU account. list: [[email, name]] offers people while typing a name or an email.
export function MiuEmail({ list, ...props }) {
  const id = useId();
  return (
    <>
      <input
        type="email"
        required
        maxLength="254"
        pattern="[a-zA-Z0-9._%+\-]+@miuegypt[.]edu[.]eg"
        title="An @miuegypt.edu.eg address"
        placeholder="name@miuegypt.edu.eg"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck="false"
        list={list?.length ? id : undefined}
        {...props}
      />
      {list?.length > 0 && (
        <datalist id={id}>
          {list.map(([email, name]) => (
            <option key={email} value={email}>
              {name}
            </option>
          ))}
        </datalist>
      )}
    </>
  );
}
// One choice out of a few, always visible (committee open / full / closed, status filters).
export const Segmented = ({ label, value, options, onChange, disabled }) => (
  <div className="ad-segmented" role="group" aria-label={label}>
    {options.map(option => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        disabled={disabled}
        data-tone={TONES[option.value]}
        onClick={() => option.value !== value && onChange(option.value)}
      >
        {option.label}
        {option.count != null && <b>{number(option.count)}</b>}
      </button>
    ))}
  </div>
);

// The button's extra actions. The browser closes it on Escape and outside clicks (popover).
export function Menu({ label, icon = 'more', items, children, kind = 'quiet' }) {
  const id = useId(),
    button = useRef(null),
    panel = useRef(null);
  const place = event => {
    if (event.newState !== 'open') return;
    const box = button.current.getBoundingClientRect(),
      up = window.innerHeight - box.bottom < 280 && box.top > 280;
    Object.assign(panel.current.style, {
      right: `${Math.max(8, document.documentElement.clientWidth - box.right)}px`,
      top: up ? 'auto' : `${box.bottom + 4}px`,
      bottom: up ? `${window.innerHeight - box.top + 4}px` : 'auto'
    });
  };
  const move = event => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const all = [...panel.current.querySelectorAll('a, button:not(:disabled)')];
    all.at((all.indexOf(document.activeElement) + step) % all.length)?.focus();
  };
  return (
    <span className="ad-menu">
      <Button
        ref={button}
        kind={kind}
        icon={icon}
        popoverTarget={id}
        aria-label={children ? undefined : label}
        title={children ? undefined : label}
        aria-haspopup="menu"
      >
        {children}
      </Button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        className="ad-menu-list"
        role="menu"
        aria-label={label}
        onBeforeToggle={place}
        onToggle={event => event.newState === 'open' && panel.current.querySelector('a, button')?.focus()}
        onKeyDown={move}
      >
        {items.filter(Boolean).map(({ label: text, icon: symbol, danger, onClick, ...props }) => {
          const Tag = props.href ? 'a' : 'button';
          return (
            <Tag
              key={text}
              role="menuitem"
              {...(Tag === 'button' ? { type: 'button' } : {})}
              {...props}
              className={danger ? 'is-danger' : undefined}
              onClick={() => {
                panel.current.hidePopover?.();
                onClick?.();
              }}
            >
              {symbol && <Icon name={symbol} />}
              <span>{text}</span>
            </Tag>
          );
        })}
      </div>
    </span>
  );
}

export const isEdited = scope => Boolean(scope?.querySelector('form[data-miu-dirty="true"]'));
export function markSaved(form) {
  if (!form) return;
  form.dataset.miuDirty = 'false';
  window.MiuSaveFeedback?.markClean(form);
}
export const mayLeave = async scope =>
  !isEdited(scope) ||
  confirmAction({
    title: 'Discard your changes?',
    message: 'What you typed here has not been saved.',
    confirm: 'Discard changes',
    cancel: 'Keep editing',
    danger: true
  });
// Open popups, the top one last. The site's own scripts close a popup on Escape or an outside click without asking
// (layout.js, shared.js), so the top popup answers both itself.
const openPopups = [];
// A popup, or a panel from the side (side). Edited forms ask before they are thrown away. A button with data-close cancels.
export function Dialog({ title, note, onClose, side = false, wide = false, footer, children, className = '', label }) {
  const ref = useRef(null),
    titleId = useId(),
    closing = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current,
      opener = document.activeElement;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => {
      dialog.close?.();
      if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    };
  }, []);
  const close = async () => {
    if (await mayLeave(ref.current)) onClose();
  };
  closing.current = close;
  useEffect(() => {
    const own = ref.current;
    openPopups.push(own);
    const escape = event => {
      if (event.key !== 'Escape' || openPopups.at(-1) !== own || document.querySelector('.feed-video-dialog[open]')) return; // a playing video closes first
      event.stopImmediatePropagation();
      if (own.querySelector(':popover-open')) return; // an open menu closes first, by itself
      event.preventDefault();
      if (own.querySelector('.miu-select-menu'))
        document.dispatchEvent(new Event('pointerdown')); // the site's select list
      else void closing.current();
    };
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('keydown', escape, true);
      openPopups.splice(openPopups.indexOf(own), 1);
    };
  }, []);
  const outside = event => {
    const box = ref.current.getBoundingClientRect();
    if (event.target.closest?.('[data-close]')) return void close();
    if (
      event.target === ref.current &&
      event.detail > 0 &&
      (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
    )
      void close();
  };
  return createPortal(
    <dialog
      ref={ref}
      data-keep-open=""
      onClick={outside}
      className={['ad-dialog', side && 'is-side', wide && 'is-wide', className].filter(Boolean).join(' ')}
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : label}
      onCancel={event => {
        if (event.target === ref.current) {
          event.preventDefault();
          void close();
        }
      }}
      onClose={event => event.target === ref.current && onClose()}
    >
      {title && (
        <header className="ad-dialog-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {note && <p>{note}</p>}
          </div>
          <Button kind="quiet" icon="close" aria-label="Close" title="Close" onClick={close} />
        </header>
      )}
      <div className="ad-dialog-body">{children}</div>
      {footer && <footer className="ad-dialog-foot">{footer}</footer>}
    </dialog>,
    document.body
  );
}

// Every "are you sure?" of the dashboard, embedded tools included (window.miuConfirmAction).
export function ConfirmHost() {
  const [ask, setAsk] = useState(null);
  const pending = useRef(null);
  useEffect(() => {
    window.miuConfirmAction = options =>
      new Promise(resolve => {
        pending.current?.(false);
        pending.current = resolve;
        setAsk({ id: Date.now() + Math.random(), ...confirmQuestion(options) });
      });
    return () => {
      delete window.miuConfirmAction;
    };
  }, []);
  if (!ask) return null;
  const answer = value => {
    pending.current?.(value);
    pending.current = null;
    setAsk(null);
  };
  return (
    <Dialog
      key={ask.id}
      title={ask.title}
      className="ad-confirm"
      onClose={() => answer(false)}
      footer={
        <>
          <Button autoFocus={Boolean(ask.danger)} onClick={() => answer(false)}>
            {ask.cancel || 'Cancel'}
          </Button>
          <Button autoFocus={!ask.danger} kind={ask.danger ? 'danger-solid' : 'primary'} onClick={() => answer(true)}>
            {ask.confirm || 'Continue'}
          </Button>
        </>
      }
    >
      {ask.message && <p>{ask.message}</p>}
      {ask.list?.length > 0 && (
        <ul>
          {ask.list.slice(0, 8).map(item => (
            <li key={item}>{item}</li>
          ))}
          {ask.list.length > 8 && <li>and {ask.list.length - 8} more</li>}
        </ul>
      )}
    </Dialog>
  );
}

// The buttons at the top right of a tool, beside its title.
export function PageActions({ children }) {
  const [host, setHost] = useState(null);
  useEffect(() => setHost(document.getElementById('toolActions')), []);
  return host && createPortal(children, host);
}

// Data of a tool: an address, or a function that loads several. It loads again when the database changes and
// keeps what is on screen meanwhile.
export function useData(source, tools) {
  const [state, setState] = useState({ data: undefined, error: '', loading: true });
  const run = useRef(0),
    key = [].concat(tools || []).join();
  const reload = useCallback(async () => {
    if (!source) return;
    const current = ++run.current;
    setState(previous => ({ ...previous, loading: true }));
    try {
      const data = await (typeof source === 'function' ? source() : request(source));
      if (current === run.current) setState({ data, error: '', loading: false });
    } catch (error) {
      if (current === run.current) setState(previous => ({ ...previous, error: error.message, loading: false }));
    }
  }, [source]);
  useEffect(() => {
    void reload();
    return () => {
      run.current++;
    };
  }, [reload]);
  useEffect(() => {
    const again = () => void reload();
    window.addEventListener('admin:reload', again);
    const stop = window.adminDashboardData?.watch(({ keys, local }) => {
      if (!local && key.split(',').some(tool => keys.includes(tool))) again();
    });
    return () => {
      window.removeEventListener('admin:reload', again);
      stop?.();
    };
  }, [reload, key]);
  const setData = useCallback(
    change => setState(previous => ({ ...previous, data: typeof change === 'function' ? change(previous.data) : change })),
    []
  );
  return { ...state, reload, setData };
}
// Shows a tool once all its data arrived; a failed first load offers Try again, a later one keeps the old data.
export function Loaded({ sources, children }) {
  const failed = sources.find(source => source.data === undefined && source.error);
  if (failed)
    return (
      <Notice
        tone="bad"
        action={
          <Button small icon="refresh" onClick={() => sources.forEach(source => source.data === undefined && source.reload())}>
            Try again
          </Button>
        }
      >
        {failed.error}
      </Notice>
    );
  if (sources.some(source => source.data === undefined)) return <Loading />;
  return children(...sources.map(source => source.data));
}

// Saving a form or running an action: busy while it runs, the error stays next to the button.
export function useSave() {
  const [state, setState] = useState({ busy: false, error: '' });
  const save = async (work, event) => {
    event?.preventDefault();
    const form = event?.currentTarget;
    setState({ busy: true, error: '' });
    try {
      const result = await work(form);
      if (result !== false) markSaved(form);
      setState({ busy: false, error: '' });
      return result ?? true;
    } catch (error) {
      setState({ busy: false, error: error.message || 'Could not save this change.' });
      return false;
    }
  };
  return { ...state, save };
}

// Values kept in the address, so refresh, Back and a shared link show the same list.
export function useAddress(defaults) {
  const [values, setValues] = useState(() => {
    const query = new URLSearchParams(location.search);
    return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, query.get(key) ?? value]));
  });
  useEffect(() => {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(values))
      if (value === defaults[key] || value === '') url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }, [values]);
  return [values, useCallback(change => setValues(current => ({ ...current, ...change })), [])];
}

const compare = (a, b) =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });
// rows, columns [{ key, label, cell(row), sort(row), align }], filters [{ key, label, all, options, test(row, value), tabs }],
// search(row) → values, actions(row) → menu items, onOpen(row), bulk(rows, clear) → buttons,
// tools: more controls in the toolbar, or a function (view, change) → controls.
export function DataList({
  rows,
  columns,
  getKey = row => row.id,
  search,
  searchLabel = 'Search',
  filters = [],
  sort = '',
  actions,
  onOpen,
  bulk,
  noun = ['record'],
  pageSize = 50,
  empty,
  tools,
  note,
  line
}) {
  const [view, setView] = useAddress({
    q: '',
    sort,
    page: '1',
    ...Object.fromEntries(filters.map(filter => [filter.key, filter.initial || '']))
  });
  const [chosen, setChosen] = useState(() => new Set());
  const box = useRef(null),
    top = useRef(null);
  const passes = (row, skip) => filters.every(filter => filter === skip || !view[filter.key] || filter.test(row, view[filter.key]));
  const found = useMemo(() => {
    const list = rows.filter(row => passes(row) && (!view.q || matches(view.q, ...search(row))));
    const column = columns.find(item => item.key === view.sort.replace('-', ''));
    if (column?.sort) list.sort((a, b) => compare(column.sort(a), column.sort(b)) * (view.sort.startsWith('-') ? -1 : 1));
    return list;
  }, [rows, columns, view]);
  const pages = Math.max(1, Math.ceil(found.length / pageSize)),
    page = Math.min(pages, Math.max(1, Number(view.page) || 1));
  const shown = found.slice((page - 1) * pageSize, page * pageSize);
  const selected = bulk ? found.filter(row => chosen.has(getKey(row))) : [];
  const change = patch => setView({ page: '1', ...patch });
  const selects = filters.filter(filter => !filter.tabs);
  const filtered = view.q || filters.some(filter => view[filter.key]);
  useEffect(() => {
    // "/" jumps to the search of the list, as on GitHub or Gmail.
    const focus = event => {
      if (event.key === '/' && !event.target.closest?.('input, textarea, select, [contenteditable], dialog')) {
        event.preventDefault();
        box.current?.focus();
      }
    };
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, []);
  const toggle = row =>
    setChosen(current => {
      const next = new Set(current),
        key = getKey(row);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const turn = to => {
    setView({ page: String(to) });
    top.current?.scrollIntoView({ block: 'start' });
  };
  const clear = () => setChosen(new Set());
  const [one, many = one + 's'] = noun;
  return (
    <section className="ad-list" ref={top}>
      <div className={`ad-toolbar${selects.length > 1 ? ' filter-fold' : ''}`}>
        {search && (
          <div className="ad-search">
            <Icon name="search" />
            <input
              ref={box}
              type="search"
              aria-label={searchLabel}
              placeholder={searchLabel}
              value={view.q}
              onChange={event => change({ q: event.target.value })}
            />
          </div>
        )}
        {filters.map(filter =>
          filter.tabs ? (
            <Segmented
              key={filter.key}
              label={filter.label}
              value={view[filter.key]}
              onChange={value => change({ [filter.key]: value })}
              options={[{ value: '', label: 'All' }, ...filter.options].map(option => ({
                ...option,
                count: rows.filter(row => passes(row, filter) && (!option.value || filter.test(row, option.value))).length
              }))}
            />
          ) : (
            <select
              key={filter.key}
              aria-label={filter.label}
              value={view[filter.key]}
              onChange={event => change({ [filter.key]: event.target.value })}
            >
              <option value="">{filter.all || `${filter.label}: all`}</option>
              {filter.options.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )
        )}
        {typeof tools === 'function' ? tools(view, change) : tools}
        {selects.length > 1 && <FilterButton count={selects.filter(filter => view[filter.key]).length} />}
      </div>
      <p className="ad-count" aria-live="polite">
        {filtered
          ? `${number(found.length)} of ${number(rows.length)} ${many}`
          : `${number(rows.length)} ${rows.length === 1 ? one : many}`}
        {filtered && (
          <button
            type="button"
            className="ad-link"
            onClick={() => change(Object.fromEntries(['q', ...filters.map(filter => filter.key)].map(key => [key, ''])))}
          >
            Clear filters
          </button>
        )}
        {note && <span>{note}</span>}
      </p>
      {!found.length ? (
        filtered || !empty ? (
          <Empty title={rows.length ? `No ${many} match` : `No ${many} yet`}>
            {rows.length ? 'Try another word or clear the filters.' : null}
          </Empty>
        ) : (
          empty
        )
      ) : line ? (
        <ul className="ad-list-lines">{shown.map(line)}</ul>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                {bulk && (
                  <th className="ad-check">
                    <input
                      type="checkbox"
                      aria-label={`Select all ${number(found.length)} ${many}`}
                      checked={selected.length === found.length}
                      ref={input => {
                        if (input) input.indeterminate = selected.length > 0 && selected.length < found.length;
                      }}
                      onChange={event => setChosen(event.target.checked ? new Set(found.map(getKey)) : new Set())}
                    />
                  </th>
                )}
                {columns.map(column => {
                  const active = view.sort.replace('-', '') === column.key,
                    down = view.sort.startsWith('-');
                  return (
                    <th
                      key={column.key}
                      className={column.align ? `is-${column.align}` : undefined}
                      aria-sort={active ? (down ? 'descending' : 'ascending') : undefined}
                    >
                      {column.sort ? (
                        <button type="button" onClick={() => change({ sort: active && !down ? '-' + column.key : column.key })}>
                          {column.label}
                          <Icon name={active ? (down ? 'down' : 'up') : 'sort'} />
                        </button>
                      ) : (
                        column.label
                      )}
                    </th>
                  );
                })}
                {actions && (
                  <th className="ad-actions">
                    <span className="ad-sr">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {shown.map(row => {
                const key = getKey(row);
                return (
                  <tr
                    key={key}
                    className={onOpen ? 'is-openable' : undefined}
                    data-selected={chosen.has(key) || undefined}
                    onClick={
                      onOpen &&
                      (event => {
                        if (!event.target.closest('a, button, input, select, label, [popover]') && !String(getSelection())) onOpen(row);
                      })
                    }
                  >
                    {bulk && (
                      <td className="ad-check">
                        <input
                          type="checkbox"
                          aria-label={`Select ${columns[0].text?.(row) || key}`}
                          checked={chosen.has(key)}
                          onChange={() => toggle(row)}
                        />
                      </td>
                    )}
                    {columns.map((column, index) => (
                      <td
                        key={column.key}
                        data-label={column.label}
                        className={[index === 0 && 'is-main', column.align && `is-${column.align}`].filter(Boolean).join(' ') || undefined}
                      >
                        {column.cell(row)}
                      </td>
                    ))}
                    {actions && <td className="ad-actions">{actions(row)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="ad-pages" aria-label="Pages">
          <span>
            {number((page - 1) * pageSize + 1)}–{number(Math.min(found.length, page * pageSize))} of {number(found.length)}
          </span>
          <Button small disabled={page === 1} onClick={() => turn(page - 1)}>
            Previous
          </Button>
          <Button small disabled={page === pages} onClick={() => turn(page + 1)}>
            Next
          </Button>
        </nav>
      )}
      {selected.length > 0 && (
        <div className="ad-bulk" role="region" aria-label="Selected">
          <strong>
            {number(selected.length)} {selected.length === 1 ? one : many} selected
          </strong>
          {bulk(selected, clear)}
          <Button kind="quiet" small onClick={clear}>
            Clear
          </Button>
        </div>
      )}
    </section>
  );
}
// The clickable name in the first column (also the keyboard way to open a row).
export const RowTitle = ({ title, note, image, avatar, photo, onClick, href }) => {
  const Tag = href ? 'a' : onClick ? 'button' : 'span';
  return (
    <span className="ad-row-title">
      {avatar && <Avatar name={title} src={image} photo={photo} />}
      <span>
        <Tag className="ad-row-name" {...(Tag === 'button' ? { type: 'button', onClick } : href ? { href } : {})}>
          {title}
        </Tag>
        {note && <small>{note}</small>}
      </span>
    </span>
  );
};
