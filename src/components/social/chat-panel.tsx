import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Loader2, MessageCircle, Plus, Send, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { searchSocialPeople, type SocialPerson } from "@/lib/posts";
import { cn } from "@/lib/utils";
import { SocialAvatar } from "./social-avatar";
import {
  createDirectConversation,
  createGroupConversation,
  fetchSocialConversations,
  fetchSocialMessages,
  sendSocialMessage,
  type SocialChatMessage,
  type SocialConversation,
  type SocialParticipant,
} from "@/lib/social-chat";

type NewChatMode = "direct" | "group";

function useDebouncedValue(value: string) {
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [value]);
  return debounced;
}

function displayName(person: Pick<SocialParticipant, "username" | "display_name">) {
  return person.display_name?.trim() || person.username || "Trader";
}

function conversationTitle(conversation: SocialConversation, currentUserId: string) {
  if (conversation.is_group) return conversation.title?.trim() || "Group chat";
  const other = conversation.participants.find((person) => person.id !== currentUserId);
  return other ? displayName(other) : "Direct message";
}

export function ChatPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const conversationsQuery = useQuery({
    queryKey: ["social-conversations", user?.id],
    queryFn: () => (user?.id ? fetchSocialConversations(user.id) : Promise.resolve([])),
    enabled: Boolean(user?.id),
  });
  const conversations = conversationsQuery.data ?? [];
  const activeConversation = conversations.find((conversation) => conversation.id === activeId) ?? null;

  const onConversationCreated = async (conversationId: string) => {
    await queryClient.invalidateQueries({ queryKey: ["social-conversations", user?.id] });
    setActiveId(conversationId);
    setNewChatOpen(false);
  };

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-card" aria-label="Chat">
      <div className="grid min-h-[540px] md:grid-cols-[280px_minmax(0,1fr)]">
        <aside className={cn("min-w-0 flex-col border-border md:flex md:border-r", activeConversation ? "hidden" : "flex")}>
          <div className="flex items-center justify-between gap-2 border-b border-border p-3 sm:p-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold">Chats</h2>
              <p className="text-xs text-muted-foreground">Private conversations</p>
            </div>
            <Button type="button" variant="outline" aria-label="Start a chat" className="h-11 w-11 shrink-0 p-0" onClick={() => setNewChatOpen(true)}>
              <Plus />
            </Button>
          </div>
          <div className="min-h-[420px] flex-1 overflow-y-auto p-2">
            {conversationsQuery.isLoading ? (
              <div className="space-y-2 p-2" aria-label="Loading chats">
                <div className="h-16 animate-pulse rounded-lg bg-muted" />
                <div className="h-16 animate-pulse rounded-lg bg-muted" />
                <div className="h-16 animate-pulse rounded-lg bg-muted" />
              </div>
            ) : conversationsQuery.error ? (
              <div className="p-4 text-sm text-destructive" role="alert">Chats could not be loaded. Please try again.</div>
            ) : conversations.length === 0 ? (
              <div className="flex h-full min-h-[360px] flex-col items-center justify-center px-5 text-center">
                <div className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></div>
                <p className="font-medium">Your chats start here</p>
                <p className="mt-1 text-sm text-muted-foreground">Message a trader or create a private group.</p>
                <Button type="button" className="mt-4 h-11" onClick={() => setNewChatOpen(true)}><Plus /> New chat</Button>
              </div>
            ) : (
              <div className="space-y-1">
                {conversations.map((conversation) => {
                  const title = user?.id ? conversationTitle(conversation, user.id) : "Chat";
                  const peer = conversation.is_group
                    ? null
                    : conversation.participants.find((person) => person.id !== user?.id) ?? null;
                  const subtitle = conversation.is_group
                    ? `${conversation.participants.length} members`
                    : peer?.username
                      ? `@${peer.username}`
                      : "Direct message";
                  return (
                    <Button
                      key={conversation.id}
                      type="button"
                      variant="ghost"
                      className={cn("h-auto min-h-[68px] w-full justify-start gap-3 whitespace-normal rounded-lg px-3 py-2 text-left", activeId === conversation.id && "bg-primary/10 text-foreground")}
                      onClick={() => setActiveId(conversation.id)}
                    >
                      {peer ? <SocialAvatar path={peer.avatar_url} name={title} className="h-10 w-10" /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Users className="h-4 w-4" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
                      </span>
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        <div className={cn("min-w-0", activeConversation ? "block" : "hidden md:block")}>
          {activeConversation && user?.id ? (
            <ChatRoom
              key={activeConversation.id}
              conversationId={activeConversation.id}
              title={conversationTitle(activeConversation, user.id)}
              participants={activeConversation.participants}
              onBack={() => setActiveId(null)}
            />
          ) : (
            <div className="hidden h-full min-h-[540px] flex-col items-center justify-center px-6 text-center md:flex">
              <div className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="h-6 w-6" /></div>
              <h3 className="font-semibold">Choose a conversation</h3>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">Your messages stay private to the people in each chat.</p>
            </div>
          )}
        </div>
      </div>

      <NewChatDialog
        open={newChatOpen}
        onOpenChange={setNewChatOpen}
        currentUserId={user?.id ?? null}
        onCreated={onConversationCreated}
      />
    </section>
  );
}

export function ChatRoom({
  conversationId,
  title,
  participants,
  onBack,
  hideHeader = false,
}: {
  conversationId: string;
  title: string;
  participants: SocialParticipant[];
  onBack?: () => void;
  hideHeader?: boolean;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const messageKey = ["social-chat-messages", conversationId] as const;
  const messagesQuery = useQuery({
    queryKey: messageKey,
    queryFn: () => fetchSocialMessages(conversationId),
    enabled: Boolean(conversationId),
  });
  const messages = messagesQuery.data ?? [];
  const participantById = useMemo(() => new Map(participants.map((person) => [person.id, person])), [participants]);

  useEffect(() => {
    const channel = supabase
      .channel(`social-chat-${conversationId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "social_chat_messages", filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const incoming = payload.new as SocialChatMessage;
          queryClient.setQueryData<SocialChatMessage[]>(messageKey, (current = []) => {
            if (current.some((message) => message.id === incoming.id)) return current;
            return [...current, incoming].sort((a, b) => a.created_at.localeCompare(b.created_at));
          });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, messageKey, queryClient]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!user?.id || !body || body.length > 2000 || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const message = await sendSocialMessage(conversationId, user.id, body);
      queryClient.setQueryData<SocialChatMessage[]>(messageKey, (current = []) => {
        if (current.some((existing) => existing.id === message.id)) return current;
        return [...current, message].sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
      setDraft("");
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Message could not be sent.");
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <div className="flex h-full min-h-[540px] min-w-0 flex-col">
      {!hideHeader && (
        <div className="flex min-h-[68px] items-center gap-3 border-b border-border px-3 py-2 sm:px-4">
          {onBack && <Button type="button" variant="ghost" aria-label="Back to chats" className="h-11 w-11 shrink-0 p-0 md:hidden" onClick={onBack}><ArrowLeft /></Button>}
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="h-4 w-4" /></span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{title}</span>
            <span className="block truncate text-xs text-muted-foreground">{participants.length} {participants.length === 1 ? "participant" : "participants"}</span>
          </span>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5" aria-live="polite">
        {messagesQuery.isLoading ? (
          <div className="space-y-4" aria-label="Loading messages">
            <div className="h-12 w-2/3 animate-pulse rounded-xl bg-muted" />
            <div className="ml-auto h-12 w-1/2 animate-pulse rounded-xl bg-primary/10" />
            <div className="h-12 w-3/5 animate-pulse rounded-xl bg-muted" />
          </div>
        ) : messagesQuery.error ? (
          <div className="py-10 text-center text-sm text-destructive" role="alert">Messages could not be loaded.</div>
        ) : messages.length === 0 ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
            <MessageCircle className="mb-3 h-7 w-7 text-primary" />
            <p className="font-medium">Start the conversation</p>
            <p className="mt-1 text-sm text-muted-foreground">Only members of this chat can see its messages.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((message) => {
              const own = message.sender_id === user?.id;
              const sender = participantById.get(message.sender_id);
              const name = sender ? displayName(sender) : "Trader";
              return (
                <div key={message.id} className={cn("flex min-w-0 items-end gap-2", own ? "justify-end" : "justify-start")}>
                  {!own && <SocialAvatar path={sender?.avatar_url ?? null} name={name} className="h-8 w-8" />}
                  <div className={cn("min-w-0 max-w-[85%] rounded-xl px-3 py-2", own ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>
                    {!own && participants.length > 2 && <p className="mb-1 truncate text-[11px] font-semibold text-primary">{name}</p>}
                    <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
                    <time className={cn("mt-1 block text-right text-[10px]", own ? "opacity-70" : "text-muted-foreground")} dateTime={message.created_at}>
                      {new Date(message.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                    </time>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        )}
      </div>

      <form onSubmit={submitMessage} className="border-t border-border p-3 sm:p-4">
        {sendError && <p className="mb-2 text-xs text-destructive" role="alert">{sendError}</p>}
        <div className="flex items-end gap-2">
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleComposerKeyDown}
            maxLength={2000}
            rows={1}
            aria-label="Write a message"
            placeholder="Write a message…"
            className="min-h-11 max-h-32 resize-y text-sm"
          />
          <Button type="submit" aria-label="Send message" disabled={!draft.trim() || draft.length > 2000 || sending} className="h-11 w-11 shrink-0 p-0">
            {sending ? <Loader2 className="animate-spin" /> : <Send />}
          </Button>
        </div>
        <p className="mt-1 text-right text-[10px] text-muted-foreground">{draft.length}/2000 · Enter to send</p>
      </form>
    </div>
  );
}

function NewChatDialog({
  open,
  onOpenChange,
  currentUserId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserId: string | null;
  onCreated: (conversationId: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<NewChatMode>("direct");
  const [search, setSearch] = useState("");
  const [groupTitle, setGroupTitle] = useState("");
  const [selected, setSelected] = useState<Map<string, SocialPerson>>(new Map());
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search);
  const peopleQuery = useQuery({
    queryKey: ["social-chat-people", debouncedSearch],
    queryFn: () => searchSocialPeople(debouncedSearch),
    enabled: open && debouncedSearch.length >= 2,
    staleTime: 15_000,
  });
  const people = useMemo(() => (peopleQuery.data ?? []).filter((person) => person.id !== currentUserId), [currentUserId, peopleQuery.data]);

  const reset = () => {
    setSearch("");
    setGroupTitle("");
    setSelected(new Map());
    setErrorText(null);
    setMode("direct");
  };

  async function startDirect(person: SocialPerson) {
    setSaving(true);
    setErrorText(null);
    try {
      const conversationId = await createDirectConversation(person.id);
      await onCreated(conversationId);
      reset();
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Could not start this chat.");
    } finally {
      setSaving(false);
    }
  }

  function togglePerson(person: SocialPerson) {
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(person.id)) next.delete(person.id);
      else next.set(person.id, person);
      return next;
    });
  }

  async function startGroup() {
    if (selected.size === 0) return;
    setSaving(true);
    setErrorText(null);
    try {
      const conversationId = await createGroupConversation(groupTitle, [...selected.keys()]);
      await onCreated(conversationId);
      reset();
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Could not create this group chat.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
      <DialogContent className="max-h-[min(88dvh,720px)] w-[calc(100vw-1rem)] max-w-lg overflow-hidden border-border bg-card p-4 sm:p-6">
        <DialogHeader className="pr-8">
          <DialogTitle>Start a chat</DialogTitle>
          <DialogDescription>Choose a trader for a private message or build a group.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant={mode === "direct" ? "secondary" : "outline"} className="h-11" aria-pressed={mode === "direct"} onClick={() => setMode("direct")}><MessageCircle /> Direct</Button>
          <Button type="button" variant={mode === "group" ? "secondary" : "outline"} className="h-11" aria-pressed={mode === "group"} onClick={() => setMode("group")}><Users /> Group</Button>
        </div>
        {mode === "group" && (
          <Input value={groupTitle} onChange={(event) => setGroupTitle(event.target.value)} maxLength={60} placeholder="Group name (optional)" aria-label="Group name" className="h-11" />
        )}
        <div className="relative">
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or username" aria-label="Find traders" className="h-11 pr-10" />
          {search && <Button type="button" variant="ghost" aria-label="Clear trader search" className="absolute right-0 top-0 h-11 w-11 p-0" onClick={() => setSearch("")}><X /></Button>}
        </div>
        <div className="max-h-[min(35dvh,300px)] min-h-24 overflow-y-auto rounded-lg border border-border">
          {debouncedSearch.length < 2 ? (
            <p className="p-5 text-center text-sm text-muted-foreground">Enter at least 2 characters to find traders.</p>
          ) : peopleQuery.isFetching ? (
            <div className="flex items-center justify-center gap-2 p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Searching</div>
          ) : peopleQuery.error ? (
            <p className="p-5 text-center text-sm text-destructive">Trader search is unavailable.</p>
          ) : people.length === 0 ? (
            <p className="p-5 text-center text-sm text-muted-foreground">No traders found.</p>
          ) : (
            <div className="space-y-1 p-1">
              {people.map((person) => {
                const name = person.display_name?.trim() || person.username;
                const isSelected = selected.has(person.id);
                return (
                  <Button
                    key={person.id}
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    className="h-auto min-h-14 w-full justify-start gap-3 whitespace-normal rounded-md px-2 py-2 text-left"
                    onClick={() => mode === "direct" ? void startDirect(person) : togglePerson(person)}
                  >
                    <SocialAvatar path={person.avatar_url} name={name} className="h-10 w-10" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{name}</span>
                      <span className="block truncate text-xs text-muted-foreground">@{person.username}</span>
                    </span>
                    {mode === "group" && <span className={cn("grid h-6 w-6 place-items-center rounded-full border", isSelected ? "border-primary bg-primary text-primary-foreground" : "border-border text-transparent")}><Check className="h-4 w-4" /></span>}
                  </Button>
                );
              })}
            </div>
          )}
        </div>
        {errorText && <p className="text-sm text-destructive" role="alert">{errorText}</p>}
        {mode === "group" && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{selected.size} selected · 2–50 participants</p>
            <Button type="button" disabled={selected.size === 0 || saving || groupTitle.length > 60} className="h-11" onClick={() => void startGroup()}>
              {saving && <Loader2 className="animate-spin" />} Create group
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}