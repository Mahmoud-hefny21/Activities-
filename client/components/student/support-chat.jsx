// "Help & support" on the profile page (any [data-open-support]): the student writes to the administrator and reads the answers in a popup.
// A link with ?support=1 (the notification of an answer) opens it.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Conversation, useInbox } from '../shared/chats.jsx';
import { SiteDialog } from '../shared/site-dialog.jsx';

export function SupportChat() {
  const [open, setOpen] = useState(false);
  useInbox('student');
  useEffect(() => {
    const show = () => setOpen(true),
      press = event => {
        if (event.target.closest?.('[data-open-support]')) {
          event.preventDefault();
          document.querySelector('.dashboard-drawer-close')?.click();
          show();
        }
      };
    document.addEventListener('click', press);
    const url = new URL(location.href);
    if (url.searchParams.has('support')) {
      url.searchParams.delete('support');
      history.replaceState(history.state, '', url);
      show();
    }
    return () => {
      document.removeEventListener('click', press);
    };
  }, []);
  if (!open) return null;
  // On the body: the home page's React root is hidden.
  return createPortal(
    <SiteDialog
      eyebrow="MIU ADMINISTRATION"
      title="Help & support"
      onClose={() => {
        setOpen(false);
        void window.loadInbox?.();
      }}
    >
      <div className="site-dialog-form">
        <div className="site-dialog-body">
          <Conversation side="student" id="admin" whole={false} empty="How can we help?" />
        </div>
      </div>
    </SiteDialog>,
    document.body
  );
}
