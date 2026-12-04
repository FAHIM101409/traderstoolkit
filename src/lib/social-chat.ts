import { supabase } from "@/integrations/supabase/client";

export type SocialIdentity = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
};

export type SocialParticipant = SocialIdentity & {
  role?: string;
};

export type SocialCommunity = {
  id: string;
  name: string;
  description: string;
  member_count: number;
  created_at: string;
  is_member: boolean;
  role: string | null;
};

export type SocialConversation = {
  id: string;
  title: string | null;
  is_group: boolean;
  community_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  participants: SocialParticipant[];
};

export type SocialChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export async function fetchCommunityDirectory(userId: string): Promise<SocialCommunity[]> {
  const [communitiesResult, membershipsResult] = await Promise.all([
    supabase.rpc("list_social_communities"),
    supabase.from("social_community_members").select("community_id, role").eq("user_id", userId),
  ]);
  if (communitiesResult.error) throw new Error(communitiesResult.error.message);
  if (membershipsResult.error) throw new Error(membershipsResult.error.message);

  const roles = new Map((membershipsResult.data ?? []).map((row) => [row.community_id, row.role]));
  return (communitiesResult.data ?? []).map((community) => {
    const role = roles.get(community.id) ?? null;
    return {
      ...community,
      is_member: role !== null,
      role,
    };
  });
}

export async function createCommunity(name: string, description: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_social_community", {
    p_name: name,
    p_description: description,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function joinCommunity(communityId: string): Promise<void> {
  const { error } = await supabase.rpc("join_social_community", { p_community_id: communityId });
  if (error) throw new Error(error.message);
}

export async function leaveCommunity(communityId: string): Promise<void> {
  const { error } = await supabase.rpc("leave_social_community", { p_community_id: communityId });
  if (error) throw new Error(error.message);
}

export async function fetchCommunityMembers(communityId: string): Promise<SocialParticipant[]> {
  const { data, error } = await supabase
    .from("social_community_members")
    .select("user_id, role, profile:profiles!social_community_members_user_id_fkey(id, username, display_name, avatar_url)")
    .eq("community_id", communityId)
    .order("joined_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.user_id,
    username: row.profile?.username ?? null,
    display_name: row.profile?.display_name ?? null,
    avatar_url: row.profile?.avatar_url ?? null,
    role: row.role,
  }));
}

export async function fetchCommunityConversation(communityId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("social_conversations")
    .select("id")
    .eq("community_id", communityId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

export async function fetchSocialConversations(userId: string): Promise<SocialConversation[]> {
  const { data: ownMemberships, error: ownMembershipError } = await supabase
    .from("social_conversation_members")
    .select("conversation_id")
    .eq("user_id", userId);
  if (ownMembershipError) throw new Error(ownMembershipError.message);
  const conversationIds = [...new Set((ownMemberships ?? []).map((row) => row.conversation_id))];
  if (conversationIds.length === 0) return [];

  const [conversationResult, memberResult] = await Promise.all([
    supabase
      .from("social_conversations")
      .select("id, title, is_group, community_id, created_by, created_at, updated_at")
      .in("id", conversationIds)
      .is("community_id", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("social_conversation_members")
      .select("conversation_id, user_id, profile:profiles!social_conversation_members_user_id_fkey(id, username, display_name, avatar_url)")
      .in("conversation_id", conversationIds),
  ]);
  if (conversationResult.error) throw new Error(conversationResult.error.message);
  if (memberResult.error) throw new Error(memberResult.error.message);

  const participantsByConversation = new Map<string, SocialParticipant[]>();
  for (const row of memberResult.data ?? []) {
    const list = participantsByConversation.get(row.conversation_id) ?? [];
    list.push({
      id: row.user_id,
      username: row.profile?.username ?? null,
      display_name: row.profile?.display_name ?? null,
      avatar_url: row.profile?.avatar_url ?? null,
    });
    participantsByConversation.set(row.conversation_id, list);
  }

  return (conversationResult.data ?? []).map((conversation) => ({
    ...conversation,
    participants: participantsByConversation.get(conversation.id) ?? [],
  }));
}

export async function createDirectConversation(userId: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_social_direct_conversation", { p_user_id: userId });
  if (error) throw new Error(error.message);
  return data;
}

export async function createGroupConversation(title: string, userIds: string[]): Promise<string> {
  const { data, error } = await supabase.rpc("create_social_group_chat", {
    p_title: title.trim() || null,
    p_user_ids: userIds,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchSocialMessages(conversationId: string): Promise<SocialChatMessage[]> {
  const { data, error } = await supabase
    .from("social_chat_messages")
    .select("id, conversation_id, sender_id, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(150);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function sendSocialMessage(conversationId: string, senderId: string, body: string): Promise<SocialChatMessage> {
  const { data, error } = await supabase
    .from("social_chat_messages")
    .insert({ conversation_id: conversationId, sender_id: senderId, body })
    .select("id, conversation_id, sender_id, body, created_at")
    .single();
  if (error) throw new Error(error.message);
  return data;
}