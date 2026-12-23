/* GameChatDock — the in-game chat popup. Matches Screen and SoloScreen
   mount this instead of navigating away: a slide-in panel listing the
   same conversations as the Chat tab (General first, then DMs). Tapping
   General opens a live mini chat right inside the dock; tapping a DM
   opens the full thread page (the game screen stays mounted underneath
   for turn games, so nothing is lost). */

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { myId } from '../../lib/session';
import { netError } from '../../lib/net';
import { play as sfx } from '../../lib/sound';
import { IconButton } from '../../ui/IconButton';
import { Icon } from '../../ui/icons/Icon';
import { useChatList, ChatListRowView } from './ChatHome';
import './Chat.css';

interface GenMsg {
  id: number;
  sender_id: string;
  body: string | null;
  created_at: string;
}

/* The mini general-room view inside the dock. */
function GeneralMini({ onBack }: { onBack: () => void }) {
  const me = myId();
  const [msgs, setMsgs] = useState<GenMsg[] | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data, error } = await supabase
        .from('messages')
        .select('id, sender_id, body, created_at')
        .eq('thread_id', 'general')
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) {
        netError(error, 'load general');
        if (alive) setMsgs([]);
        return;
      }
      if (alive) setMsgs(((data ?? []) as GenMsg[]).reverse());
    })();
    return () => {
      alive = false;
    };
  }, []);

  /* realtime inserts on the general thread */
  useEffect(() => {
    const ch = supabase
      .channel('pg:messages:general')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: 'thread_id=eq.general' },
        () => void load()
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, []);

  const load = async () => {
    const { data, error } = await supabase
      .from('messages')
      .select('id, sender_id, body, created_at')
      .eq('thread_id', 'general')
      .order('created_at', { ascending: false })
      .limit(40);
    if (!error) setMsgs(((data ?? []) as GenMsg[]).reverse());
  };

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [msgs?.length]);

  const send = async () => {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('send_message', {
      thread: 'general',
      body,
      kind: 'text',
    });
    setBusy(false);
    if (error) {
      netError(error, 'send message');
      return;
    }
    setDraft('');
    void load();
    sfx('tap');
  };

  return (
    <div className="gcd-general">
      <header className="gcd-head">
        <button type="button" className="gcd-title gcd-back" onClick={onBack}>
          ← Chats
        </button>
        <span className="chat-public">public</span>
      </header>
      <div className="gcd-general-scroll">
        {msgs === null ? (
          <p className="chat-loading">Loading…</p>
        ) : msgs.length === 0 ? (
          <p className="chat-loading">Empty room — say something.</p>
        ) : (
          msgs.map((m) => (
            <div key={m.id} className={`gcd-line${m.sender_id === me ? ' mine' : ''}`}>
              {m.sender_id !== me && <span className="gcd-who">@player</span>}
              {m.body}
            </div>
          ))
        )}
        <div ref={bottom} />
      </div>
      <div className="gcd-compose">
        <input
          className="gcd-in"
          value={draft}
          placeholder="Message General"
          aria-label="Message General"
          maxLength={500}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <IconButton icon="send" label="Send" onClick={() => void send()} size={40} />
      </div>
    </div>
  );
}

/* The dock itself: chat list or the mini general view. */
export function GameChatDock({ onClose }: { onClose: () => void }) {
  const go = useNavigate();
  const list = useChatList();
  const [view, setView] = useState<'list' | 'general'>('list');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows = (list.data ?? [])
    .slice()
    .sort((a, b) => {
      if (a.kind === 'general') return -1;
      if (b.kind === 'general') return 1;
      return (Date.parse(b.last_at ?? '') || 0) - (Date.parse(a.last_at ?? '') || 0);
    });

  return (
    <>
      <div className="gcd-mask" onClick={onClose} aria-hidden="true" />
      <div className="gcd" role="dialog" aria-label="Chat">
        {view === 'general' ? (
          <GeneralMini onBack={() => setView('list')} />
        ) : (
          <>
            <header className="gcd-head">
              <span className="gcd-title">Chat</span>
              <IconButton icon="x" label="Close" onClick={onClose} size={36} />
            </header>
            <div className="gcd-list">
              {list.isLoading ? (
                <p className="chat-loading">Loading…</p>
              ) : rows.length === 0 ? (
                <p className="chat-loading">
                  <Icon name="chat" size={20} /> General is open to everyone.
                </p>
              ) : (
                rows.map((r) => (
                  <ChatListRowView
                    key={r.thread_id}
                    row={r}
                    onOpen={(t) => {
                      if (t === 'general') setView('general');
                      else {
                        onClose();
                        go(`/chat/${encodeURIComponent(t)}`);
                      }
                    }}
                  />
                ))
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

export default GameChatDock;
