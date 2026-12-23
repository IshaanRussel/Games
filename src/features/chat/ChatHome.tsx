/* ChatHome — /chat. The chat tab's home: the General room (a group chat
   for every signed-in player) + your DM conversations with friends.
   Each row shows the peer, the last message preview and unread count,
   most recent activity first. In-game chat launches this same list as a
   popup (the GameChatDock reuses ChatListRows). */

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { myId } from '../../lib/session';
import { netError } from '../../lib/net';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/icons/Icon';
import './Chat.css';

export interface ChatListRow {
  thread_id: string;
  kind: 'general' | 'dm';
  peer_id: string | null;
  peer_username: string | null;
  peer_display_name: string;
  peer_avatar_id: number;
  peer_avatar_color: number;
  last_body: string | null;
  last_at: string | null;
  unread: number;
}

/* Shared with the in-game GameChatDock. */
export function useChatList() {
  const me = myId();
  return useQuery<ChatListRow[]>({
    queryKey: ['chat-list'],
    enabled: !!me,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_threads');
      if (error) {
        netError(error, 'load chats');
        return [];
      }
      return (data ?? []) as ChatListRow[];
    },
  });
}

/* One row. The general room is always pinned on top. */
export function ChatListRowView({
  row,
  onOpen,
}: {
  row: ChatListRow;
  onOpen: (threadId: string) => void;
}) {
  const me = myId();
  const isGeneral = row.kind === 'general';
  return (
    <button
      type="button"
      className={`chat-row${isGeneral ? ' general' : ''}`}
      onClick={() => onOpen(row.thread_id)}
    >
      {isGeneral ? (
        <span className="chat-general-av" aria-hidden="true">
          <Icon name="chat" size={20} />
        </span>
      ) : (
        <Avatar
          id={row.peer_avatar_id}
          color={row.peer_avatar_color}
          size={38}
          name={row.peer_display_name}
        />
      )}
      <span className="chat-row-main">
        <span className="chat-row-name">
          {isGeneral ? 'General' : row.peer_display_name}
        </span>
        <span className="chat-row-prev">
          {row.last_body ?? (isGeneral ? 'Say hello — everyone is here.' : 'No messages yet.')}
        </span>
      </span>
      {row.unread > 0 && (
        <span className="chat-unread num" aria-label={`${row.unread} unread`}>
          {row.unread > 99 ? '99+' : row.unread}
        </span>
      )}
      {isGeneral && <span className="chat-public">public</span>}
      {row.peer_id === me && <span className="chat-public">you</span>}
    </button>
  );
}

export function ChatHome() {
  const go = useNavigate();
  const list = useChatList();

  const rows = (list.data ?? [])
    .slice()
    .sort((a, b) => {
      if (a.kind === 'general') return -1;
      if (b.kind === 'general') return 1;
      return (Date.parse(b.last_at ?? '') || 0) - (Date.parse(a.last_at ?? '') || 0);
    });

  return (
    <section className="chat-home">
      <h1 className="page-h">Chat</h1>
      {list.isLoading ? (
        <p className="chat-loading">Loading…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          icon="chat"
          title="General is open to everyone."
          action="Open General"
          onAction={() => go('/chat/general')}
        />
      ) : (
        <ul className="chat-list" aria-label="Conversations">
          {rows.map((r) => (
            <li key={r.thread_id}>
              <ChatListRowView row={r} onOpen={(t) => go(`/chat/${encodeURIComponent(t)}`)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default ChatHome;
