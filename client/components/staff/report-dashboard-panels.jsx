import { useLayoutEffect } from 'react';
import { connectReportDashboardPanels } from '../../lib/report-dashboard-panels.mjs';

export function ReportDashboardPanels() {
  useLayoutEffect(connectReportDashboardPanels, []);
  return null;
}
