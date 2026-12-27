import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { StaffOverviewCard } from '../components/staff/staff-overview-card.jsx';
import { StaffAttention } from '../components/staff/staff-attention.jsx';

import { StaffSidebar } from '../components/staff/staff-sidebar.jsx';

const root = createRoot(document.createDocumentFragment());
const role = document.querySelector('.committee-sidebar')?.dataset.unreadScope;
if (role)
  flushSync(() =>
    root.render(
      <>
        <StaffSidebar />
        {role === 'dean' && <StaffOverviewCard />}
        <StaffAttention />
      </>
    )
  );
