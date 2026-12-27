// <Slot name="TOOL_CONTENT" /> renders as the HTML comment <!-- TOOL_CONTENT -->: a placeholder
// that the server fills in (services/admin/admin-dashboard-pages.js). JSX comments render nothing,
// so server-filled templates use this instead. Static markup only (scripts/react-site/render-static.mjs).
export function Slot() {
  return null;
}
Slot.htmlComment = true;
