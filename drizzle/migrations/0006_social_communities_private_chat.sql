CREATE TABLE public.social_communities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_communities_name_length CHECK (char_length(btrim(name)) BETWEEN 3 AND 50),
  CONSTRAINT social_communities_description_length CHECK (char_length(description) <= 280),
  CONSTRAINT social_communities_member_count_nonnegative CHECK (member_count >= 0)
);

CREATE TABLE public.social_community_members (
  community_id uuid NOT NULL REFERENCES public.social_communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id),
  CONSTRAINT social_community_members_role CHECK (role IN ('owner', 'member'))
);

CREATE TABLE public.social_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text,
  is_group boolean NOT NULL DEFAULT false,
  community_id uuid UNIQUE REFERENCES public.social_communities(id) ON DELETE CASCADE,
  participant_key text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_conversations_title_length CHECK (title IS NULL OR char_length(btrim(title)) BETWEEN 1 AND 60),
  CONSTRAINT social_conversations_community_is_group CHECK (community_id IS NULL OR is_group)
);

CREATE UNIQUE INDEX social_conversations_direct_pair_idx
  ON public.social_conversations (participant_key)
  WHERE participant_key IS NOT NULL;

CREATE TABLE public.social_conversation_members (
  conversation_id uuid NOT NULL REFERENCES public.social_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE public.social_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.social_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_chat_messages_body_length CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000)
);

CREATE INDEX social_communities_created_at_idx ON public.social_communities (created_at DESC);
CREATE UNIQUE INDEX social_communities_name_lower_idx ON public.social_communities (lower(name));
CREATE INDEX social_community_members_user_idx ON public.social_community_members (user_id, joined_at DESC);
CREATE INDEX social_conversations_created_at_idx ON public.social_conversations (created_at DESC);
CREATE INDEX social_conversation_members_user_idx ON public.social_conversation_members (user_id, joined_at DESC);
CREATE INDEX social_chat_messages_conversation_created_idx ON public.social_chat_messages (conversation_id, created_at DESC);

GRANT SELECT ON public.social_communities TO authenticated;
GRANT ALL ON public.social_communities TO service_role;
GRANT SELECT ON public.social_community_members TO authenticated;
GRANT ALL ON public.social_community_members TO service_role;
GRANT SELECT ON public.social_conversations TO authenticated;
GRANT ALL ON public.social_conversations TO service_role;
GRANT SELECT ON public.social_conversation_members TO authenticated;
GRANT ALL ON public.social_conversation_members TO service_role;
GRANT SELECT ON public.social_chat_messages TO authenticated;
GRANT INSERT (conversation_id, sender_id, body) ON public.social_chat_messages TO authenticated;
GRANT ALL ON public.social_chat_messages TO service_role;

ALTER TABLE public.social_communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_community_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_chat_messages ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_social_community_member(p_community_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.social_community_members AS member_row
    WHERE member_row.community_id = p_community_id
      AND member_row.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_social_conversation_member(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.social_conversations AS conversation
    WHERE conversation.id = p_conversation_id
      AND (
        (conversation.community_id IS NOT NULL AND public.is_social_community_member(conversation.community_id))
        OR
        (conversation.community_id IS NULL AND EXISTS (
          SELECT 1
          FROM public.social_conversation_members AS member_row
          WHERE member_row.conversation_id = conversation.id
            AND member_row.user_id = auth.uid()
        ))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.update_social_community_member_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.social_communities
    SET member_count = member_count + 1
    WHERE id = NEW.community_id;
    RETURN NEW;
  END IF;

  UPDATE public.social_communities
  SET member_count = GREATEST(member_count - 1, 0)
  WHERE id = OLD.community_id;
  RETURN OLD;
END;
$$;

CREATE TRIGGER social_community_member_count_insert
AFTER INSERT ON public.social_community_members
FOR EACH ROW EXECUTE FUNCTION public.update_social_community_member_count();

CREATE TRIGGER social_community_member_count_delete
AFTER DELETE ON public.social_community_members
FOR EACH ROW EXECUTE FUNCTION public.update_social_community_member_count();

CREATE OR REPLACE FUNCTION public.create_social_community(p_name text, p_description text DEFAULT '')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_description text := btrim(coalesce(p_description, ''));
  v_community_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in is required';
  END IF;
  IF char_length(v_name) NOT BETWEEN 3 AND 50 THEN
    RAISE EXCEPTION 'Community name must be 3 to 50 characters';
  END IF;
  IF char_length(v_description) > 280 THEN
    RAISE EXCEPTION 'Community description must be 280 characters or fewer';
  END IF;

  INSERT INTO public.social_communities (name, description, created_by)
  VALUES (v_name, v_description, v_user_id)
  RETURNING id INTO v_community_id;

  INSERT INTO public.social_conversations (title, is_group, community_id, created_by)
  VALUES (v_name, true, v_community_id, v_user_id);

  INSERT INTO public.social_community_members (community_id, user_id, role)
  VALUES (v_community_id, v_user_id, 'owner');

  RETURN v_community_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_social_community(p_community_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in is required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.social_communities WHERE id = p_community_id) THEN
    RAISE EXCEPTION 'Community not found';
  END IF;
  INSERT INTO public.social_community_members (community_id, user_id)
  VALUES (p_community_id, v_user_id)
  ON CONFLICT (community_id, user_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_social_community(p_community_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in is required';
  END IF;
  DELETE FROM public.social_community_members
  WHERE community_id = p_community_id
    AND user_id = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.create_social_direct_conversation(p_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_pair_key text;
  v_conversation_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in is required';
  END IF;
  IF p_user_id IS NULL OR p_user_id = v_user_id THEN
    RAISE EXCEPTION 'Choose another trader';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_user_id AND username IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Trader not found';
  END IF;

  v_pair_key := LEAST(v_user_id::text, p_user_id::text) || ':' || GREATEST(v_user_id::text, p_user_id::text);
  INSERT INTO public.social_conversations (is_group, participant_key, created_by)
  VALUES (false, v_pair_key, v_user_id)
  ON CONFLICT (participant_key) WHERE participant_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_conversation_id;

  IF v_conversation_id IS NULL THEN
    SELECT id INTO v_conversation_id
    FROM public.social_conversations
    WHERE participant_key = v_pair_key;
  END IF;

  INSERT INTO public.social_conversation_members (conversation_id, user_id)
  VALUES (v_conversation_id, v_user_id), (v_conversation_id, p_user_id)
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN v_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_social_group_chat(p_title text DEFAULT NULL, p_user_ids uuid[] DEFAULT ARRAY[]::uuid[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_members uuid[];
  v_valid_count integer;
  v_conversation_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in is required';
  END IF;
  IF v_title IS NOT NULL AND char_length(v_title) > 60 THEN
    RAISE EXCEPTION 'Group name must be 60 characters or fewer';
  END IF;

  SELECT array_agg(member_id ORDER BY member_id)
  INTO v_members
  FROM (
    SELECT DISTINCT candidate.member_id
    FROM unnest(coalesce(p_user_ids, ARRAY[]::uuid[]) || ARRAY[v_user_id]) AS candidate(member_id)
    WHERE candidate.member_id IS NOT NULL
  ) AS unique_members;

  IF coalesce(array_length(v_members, 1), 0) < 2 OR array_length(v_members, 1) > 50 THEN
    RAISE EXCEPTION 'A group chat needs 2 to 50 participants';
  END IF;

  SELECT count(*)::integer INTO v_valid_count
  FROM public.profiles AS profile
  WHERE profile.id = ANY(v_members)
    AND profile.id <> v_user_id
    AND profile.username IS NOT NULL;

  IF v_valid_count <> array_length(v_members, 1) - 1 THEN
    RAISE EXCEPTION 'Choose existing public trader profiles';
  END IF;

  INSERT INTO public.social_conversations (title, is_group, created_by)
  VALUES (coalesce(v_title, 'Group chat'), true, v_user_id)
  RETURNING id INTO v_conversation_id;

  INSERT INTO public.social_conversation_members (conversation_id, user_id)
  SELECT v_conversation_id, member_id FROM unnest(v_members) AS participant(member_id);

  RETURN v_conversation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.is_social_community_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_social_community_member(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_social_conversation_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_social_conversation_member(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.update_social_community_member_count() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_social_community(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_social_community(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.join_social_community(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_social_community(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.leave_social_community(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_social_community(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.create_social_direct_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_social_direct_conversation(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.create_social_group_chat(text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_social_group_chat(text, uuid[]) TO authenticated;

CREATE POLICY "Signed-in users browse communities"
  ON public.social_communities FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Community members view memberships"
  ON public.social_community_members FOR SELECT TO authenticated
  USING (public.is_social_community_member(community_id));

CREATE POLICY "Conversation members view conversations"
  ON public.social_conversations FOR SELECT TO authenticated
  USING (public.is_social_conversation_member(id));

CREATE POLICY "Conversation members view participants"
  ON public.social_conversation_members FOR SELECT TO authenticated
  USING (public.is_social_conversation_member(conversation_id));

CREATE POLICY "Conversation members read messages"
  ON public.social_chat_messages FOR SELECT TO authenticated
  USING (public.is_social_conversation_member(conversation_id));

CREATE POLICY "Conversation members send own messages"
  ON public.social_chat_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_social_conversation_member(conversation_id)
  );

ALTER PUBLICATION supabase_realtime ADD TABLE public.social_chat_messages;
