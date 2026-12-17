// An explicit instant scroll overrides the site's smooth scrolling before the new view paints.
export function scrollToPageStart() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
}
