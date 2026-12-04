DROP POLICY IF EXISTS "Signed-in users browse communities" ON public.social_communities;

CREATE POLICY "Owners and members view community rows"
  ON public.social_communities FOR SELECT TO authenticated
  USING (auth.uid() = created_by OR public.is_social_community_member(id));

ALTER TABLE public.social_conversations
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX social_conversations_updated_at_idx
  ON public.social_conversations (updated_at DESC);

CREATE OR REPLACE FUNCTION public.list_social_communities()
RETURNS TABLE(
  id uuid,
  name text,
  description text,
  member_count integer,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in is required to browse communities';
  END IF;

  RETURN QUERY
  SELECT community.id, community.name, community.description,
         community.member_count, community.created_at
  FROM public.social_communities AS community
  ORDER BY community.created_at DESC
  LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.list_social_communities() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_social_communities() TO authenticated;

CREATE OR REPLACE FUNCTION public.bump_social_conversation_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.social_conversations
  SET updated_at = NEW.created_at
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER social_chat_message_updates_conversation
AFTER INSERT ON public.social_chat_messages
FOR EACH ROW EXECUTE FUNCTION public.bump_social_conversation_activity();

REVOKE ALL ON FUNCTION public.bump_social_conversation_activity() FROM PUBLIC, anon, authenticated;
