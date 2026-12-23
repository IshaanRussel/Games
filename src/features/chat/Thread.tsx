import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { qk } from '../../lib/queries';
import { netError } from '../../lib/net';
import { parseBroadcast, ChatBroadcast } from '../../lib/broadcast';
import { myId } from '../../lib/session';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { InviteCard, ResultCard } from './Cards';
import './Thread.css';

export interface Message {
  id: number;
  thread_id: string;
  sender_id: string;
  kind: 'text' | 'invite' | 'result' | 'system';
  body: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
  read_at: string | null;
  pending?: boolean;
  sender_name?: string | null;
}

interface ThreadInfo {
  id: string;
  kind: 'dm' | 'match' | 'general';
  members: { user_id: string; display_name: string; username: string; avatar_id: number; avatar_color: number }[];
}

function useThread(threadId: string) {
  const me = myId();
  return useQuery({
    queryKey: qk.thread(threadId),
    enabled: !!me,
    queryFn: async () => {
      const { data: t, error: te } = await supabase
        .from('threads')
        .select('id, kind')
        .eq('id', threadId)
        .maybeSingle();
      if (te) {
        netError(te, 'load thread');
        return null;
      }
      if (!t) return null;
      /* the general room has no membership rows — it's a group chat */
      if (t.kind === 'general') {
        return { id: t.id, kind: 'general', members: [] } as ThreadInfo;
      }
      const { data: members, error: me_err } = await supabase
        .from('thread_members')
        .select('user_id, profiles!inner(display_name, username, avatar_id, avatar_color)')
        .eq('thread_id', threadId);
      if (me_err) {
        netError(me_err, 'load members');
        return null;
      }
      const rows = (members ?? []).map((m: Record<string, unknown>) => ({
        user_id: m.user_id as string,
        display_name: (m.profiles as Record<string, unknown>).display_name as string,
        username: (m.profiles as Record<string, unknown>).username as string,
        avatar_id: (m.profiles as Record<string, unknown>).avatar_id as number,
        avatar_color: (m.profiles as Record<string, unknown>).avatar_color as number,
      }));
      return { id: t.id, kind: t.kind as 'dm' | 'match' | 'general', members: rows } as ThreadInfo;
    },
  });
}

function useMessages(threadId: string) {
  const me = myId();
  const qc = useQueryClient();
  const list = useQuery<Message[]>({
    queryKey: qk.dm(threadId),
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('messages')
        .select('id, thread_id, sender_id, kind, body, payload, created_at, read_at, profiles(display_name)')
        .eq('thread_id', threadId)
        .order('created_at', { ascending: true })
        .limit(200);
      if (error) {
        netError(error, 'load messages');
        return [];
      }
      return (data ?? []).map((m: Record<string, unknown>) => ({
        ...m,
        sender_name:
          (m.profiles as Record<string, unknown> | null)?.display_name ?? null,
      })) as Message[];
    },
  });

  /* Realtime: broadcast on user:<peer> for instant delivery; the DB row
     is truth (§11.2). */
  useEffect(() => {
    if (!me) return;
    const peerId = threadId.startsWith('dm:')
      ? threadId.split(':').slice(1).find((p) => p !== me)
      : undefined;
    if (!peerId) return;
    const ch = supabase
      .channel(`user:${peerId}`)
      .on('broadcast', { event: 'chat' }, ({ payload }) => {
        const msg = parseBroadcast(ChatBroadcast, payload);
        if (!msg) return;
        void qc.invalidateQueries({ queryKey: qk.dm(threadId) });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [me, threadId, qc]);

  return list;
}

export function Thread() {
  const { threadId } = useParams();
  const go = useNavigate();
  const me = myId();
  const tid = threadId ?? '';
  const thread = useThread(tid);
  const messages = useMessages(tid);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages.data?.length]);

  useEffect(() => {
    if (!me || !tid) return;
    void supabase.rpc('mark_read', { thread: tid });
  }, [me, tid, messages.data?.length]);

  if (thread.isLoading || messages.isLoading) return null;
  if (!thread.data) {
    return (
      <EmptyState
        icon="chat"
        title="Thread missing."
        action="Back"
        onAction={() => go('/friends')}
      />
    );
  }

  const peer =
    thread.data.kind === 'general'
      ? null
      : thread.data.members.find((m) => m.user_id !== me) ?? thread.data.members[0]!;
  const isGeneral = thread.data.kind === 'general';

  const send = async () => {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('send_message', {
      thread: tid,
      body,
      kind: 'text',
    });
    setBusy(false);
    if (error) {
      netError(error, 'send message');
      return;
    }
    setDraft('');
    void qc.invalidateQueries({ queryKey: qk.dm(tid) });
  };

  return (
    <section className="thread">
      <header className="th-head">
        <IconButton icon="back" label="Back" onClick={() => { if (isGeneral) go('/chat'); else go(-1); }} size={36} />
        {peer ? (
          <>
            <Avatar
              id={peer.avatar_id}
              color={peer.avatar_color}
              size={32}
              name={peer.display_name}
            />
            <div className="th-meta">
              <span className="th-name">{peer.display_name}</span>
              <span className="th-user num">@{peer.username}</span>
            </div>
          </>
        ) : (
          <div className="th-meta">
            <span className="th-name">General</span>
            <span className="th-user">everyone signed in</span>
          </div>
        )}
      </header>

      <div className="th-scroll">
        {messages.data?.length === 0 ? (
          <EmptyState icon="chat" title="Say something first." />
        ) : (
          (messages.data ?? []).map((m) =>
            m.kind === 'invite' ? (
              <InviteCard key={m.id} payload={m.payload} body={m.body} />
            ) : m.kind === 'result' ? (
              <ResultCard key={m.id} payload={m.payload} me={me ?? ''} />
            ) : (
              <div
                key={m.id}
                className={`bubble${m.sender_id === me ? ' mine' : ' theirs'}${
                  m.pending ? ' pending' : ''
                }`}
              >
                {isGeneral && m.sender_id !== me && (
                  <span className="bubble-who">
                    {m.sender_name ?? 'player'}
                  </span>
                )}
                {m.body}
              </div>
            )
          )
        )}
        <div ref={bottom} />
      </div>

      <footer className="th-compose">        <input
          className="th-in"
          value={draft}
          placeholder="Message"
          aria-label="Message"
          maxLength={500}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Button
          variant="primary"
          onClick={send}
          disabled={busy || draft.trim().length === 0}
          aria-label="Send"
        >
          Send
        </Button>
      </footer>
    </section>
  );
}

export function ThreadsList() {
  return null; // the app has no threads index; DMs open from friend rows
}


export default Thread;
