import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Compass, Loader2, LogIn, LogOut, MessageCircle, Plus, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { ChatRoom } from "./chat-panel";
import { SocialAvatar } from "./social-avatar";
import {
  createCommunity,
  fetchCommunityConversation,
  fetchCommunityDirectory,
  fetchCommunityMembers,
  joinCommunity,
  leaveCommunity,
  type SocialCommunity,
} from "@/lib/social-chat";

function CommunitySkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2" aria-label="Loading communities">
      {[0, 1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-muted" />)}
    </div>
  );
}

export function CommunitiesPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const communitiesQuery = useQuery({
    queryKey: ["social-communities", user?.id],
    queryFn: () => (user?.id ? fetchCommunityDirectory(user.id) : Promise.resolve([])),
    enabled: Boolean(user?.id),
  });
  const communities = communitiesQuery.data ?? [];
  const selectedCommunity = communities.find((community) => community.id === selectedId) ?? null;
  const filteredCommunities = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return communities;
    return communities.filter((community) => `${community.name} ${community.description}`.toLocaleLowerCase().includes(term));
  }, [communities, search]);
  const membersQuery = useQuery({
    queryKey: ["social-community-members", selectedId],
    queryFn: () => (selectedId ? fetchCommunityMembers(selectedId) : Promise.resolve([])),
    enabled: Boolean(selectedId && selectedCommunity?.is_member),
  });
  const discussionQuery = useQuery({
    queryKey: ["social-community-conversation", selectedId],
    queryFn: () => (selectedId ? fetchCommunityConversation(selectedId) : Promise.resolve(null)),
    enabled: Boolean(selectedId && selectedCommunity?.is_member),
  });

  async function refreshDirectory() {
    await queryClient.invalidateQueries({ queryKey: ["social-communities", user?.id] });
    await queryClient.invalidateQueries({ queryKey: ["social-community-members", selectedId] });
    await queryClient.invalidateQueries({ queryKey: ["social-community-conversation", selectedId] });
  }

  async function toggleMembership(community: SocialCommunity) {
    setActionError(null);
    try {
      if (community.is_member) {
        await leaveCommunity(community.id);
        setSelectedId(null);
      } else {
        await joinCommunity(community.id);
      }
      await refreshDirectory();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Community update failed.");
    }
  }

  return (
    <section className="min-w-0" aria-label="Communities">
      {selectedCommunity ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex min-w-0 items-start gap-3">
              <Button type="button" variant="ghost" aria-label="Back to communities" className="h-11 w-11 shrink-0 p-0" onClick={() => { setSelectedId(null); setActionError(null); }}><ArrowLeft /></Button>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Users className="h-5 w-5" /></span>
              <div className="min-w-0 pt-1">
                <h2 className="break-words text-base font-semibold">{selectedCommunity.name}</h2>
                <p className="mt-1 break-words text-sm text-muted-foreground">{selectedCommunity.description || "A Tradivo trading community."}</p>
                <p className="mt-2 text-xs text-muted-foreground">{selectedCommunity.member_count} {selectedCommunity.member_count === 1 ? "member" : "members"}</p>
              </div>
            </div>
            <Button
              type="button"
              variant={selectedCommunity.is_member ? "outline" : "default"}
              className="h-11 shrink-0"
              onClick={() => void toggleMembership(selectedCommunity)}
            >
              {selectedCommunity.is_member ? <LogOut /> : <LogIn />}
              {selectedCommunity.is_member ? "Leave" : "Join community"}
            </Button>
          </div>

          {actionError && <p className="text-sm text-destructive" role="alert">{actionError}</p>}
          {selectedCommunity.is_member ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
              <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-4 py-2">
                <div className="flex min-w-0 items-center gap-2"><MessageCircle className="h-4 w-4 shrink-0 text-primary" /><h3 className="truncate text-sm font-semibold">Community discussion</h3></div>
                <div className="flex -space-x-2">
                  {(membersQuery.data ?? []).slice(0, 4).map((member) => (
                    <SocialAvatar key={member.id} path={member.avatar_url} name={member.display_name || member.username || "Trader"} className="h-8 w-8 border-2 border-card" />
                  ))}
                </div>
              </div>
              {discussionQuery.isLoading || membersQuery.isLoading ? (
                <div className="flex min-h-[360px] items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Opening the discussion</div>
              ) : discussionQuery.error || membersQuery.error || !discussionQuery.data ? (
                <div className="flex min-h-[360px] items-center justify-center px-6 text-center text-sm text-destructive" role="alert">This discussion could not be opened.</div>
              ) : (
                <ChatRoom
                  key={discussionQuery.data}
                  conversationId={discussionQuery.data}
                  title={selectedCommunity.name}
                  participants={membersQuery.data ?? []}
                  hideHeader
                />
              )}
            </div>
          ) : (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 text-center">
              <Compass className="mb-3 h-7 w-7 text-primary" />
              <h3 className="font-semibold">Join to take part</h3>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">The discussion and member list are visible only after you join this community.</p>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Communities</h2>
              <p className="mt-1 text-sm text-muted-foreground">Find your trading circle and join the conversation.</p>
            </div>
            <Button type="button" className="h-11" onClick={() => setCreateOpen(true)}><Plus /> Create community</Button>
          </div>
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search communities" aria-label="Search communities" className="h-11 pl-9" />
          </div>

          {communitiesQuery.isLoading ? (
            <CommunitySkeleton />
          ) : communitiesQuery.error ? (
            <div className="rounded-xl border border-border p-8 text-center text-sm text-destructive" role="alert">Communities could not be loaded. Please try again.</div>
          ) : filteredCommunities.length === 0 ? (
            <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 text-center">
              <div className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><Users className="h-6 w-6" /></div>
              <h3 className="font-semibold">{search.trim() ? "No communities found" : "Start a trading community"}</h3>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">{search.trim() ? "Try a different search." : "Create a place for traders to learn, share ideas, and chat together."}</p>
              {!search.trim() && <Button type="button" className="mt-4 h-11" onClick={() => setCreateOpen(true)}><Plus /> Create community</Button>}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredCommunities.map((community) => (
                <Button
                  key={community.id}
                  type="button"
                  variant="outline"
                  className="h-auto min-h-24 w-full justify-start gap-3 whitespace-normal rounded-xl p-4 text-left"
                  onClick={() => { setSelectedId(community.id); setActionError(null); }}
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Users className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{community.name}</span>
                      {community.is_member && <span className="shrink-0 text-[10px] font-semibold uppercase text-primary">Joined</span>}
                    </span>
                    <span className="mt-1 block line-clamp-2 text-xs font-normal text-muted-foreground">{community.description || "A Tradivo trading community."}</span>
                    <span className="mt-2 block text-[11px] font-normal text-muted-foreground">{community.member_count} {community.member_count === 1 ? "member" : "members"}</span>
                  </span>
                </Button>
              ))}
            </div>
          )}
          <CreateCommunityDialog
            open={createOpen}
            onOpenChange={setCreateOpen}
            onCreated={async (communityId) => {
              await queryClient.invalidateQueries({ queryKey: ["social-communities", user?.id] });
              setSelectedId(communityId);
            }}
          />
        </>
      )}
    </section>
  );
}

function CreateCommunityDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (communityId: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  function reset() {
    setName("");
    setDescription("");
    setErrorText(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 3 || name.trim().length > 50 || description.length > 280 || saving) return;
    setSaving(true);
    setErrorText(null);
    try {
      const communityId = await createCommunity(name.trim(), description.trim());
      await onCreated(communityId);
      reset();
      onOpenChange(false);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Community could not be created.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
      <DialogContent className="max-h-[min(88dvh,680px)] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto border-border bg-card p-4 sm:p-6">
        <DialogHeader className="pr-8">
          <DialogTitle>Create a community</DialogTitle>
          <DialogDescription>Your community will be discoverable to signed-in Tradivo traders. Discussions are limited to members.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="community-name" className="text-sm font-medium">Name</label>
            <Input id="community-name" value={name} onChange={(event) => setName(event.target.value)} minLength={3} maxLength={50} required placeholder="e.g. London Session Setups" className="h-11" />
            <p className="text-right text-xs text-muted-foreground">{name.length}/50</p>
          </div>
          <div className="space-y-2">
            <label htmlFor="community-description" className="text-sm font-medium">Description</label>
            <Textarea id="community-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={280} rows={4} placeholder="What brings this group together?" />
            <p className="text-right text-xs text-muted-foreground">{description.length}/280</p>
          </div>
          {errorText && <p className="text-sm text-destructive" role="alert">{errorText}</p>}
          <Button type="submit" disabled={saving || name.trim().length < 3 || name.trim().length > 50 || description.length > 280} className="h-11 w-full">
            {saving && <Loader2 className="animate-spin" />} Create community
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}