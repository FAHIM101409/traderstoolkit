DROP POLICY IF EXISTS "Signed-in users view public profiles" ON public.profiles;
CREATE POLICY "Owners and public usernames view profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id OR username IS NOT NULL);

REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, display_name, avatar_url, created_at, username, bio, trading_style, experience_level, favorite_pairs, country, show_stats_on_profile)
  ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.profiles
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.*
  FROM public.profiles AS p
  WHERE p.id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

DROP POLICY IF EXISTS "Signed-in users view avatars" ON storage.objects;
CREATE POLICY "Owners and visible avatars read"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      owner_id = (SELECT auth.uid()::text)
      OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
      OR EXISTS (
        SELECT 1
        FROM public.profiles AS profile
        WHERE profile.avatar_url = name
      )
    )
  );

DROP POLICY IF EXISTS "post-images signed-in read" ON storage.objects;
CREATE POLICY "Owners and published post images read"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'post-images'
    AND (
      owner_id = (SELECT auth.uid()::text)
      OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
      OR EXISTS (
        SELECT 1
        FROM public.posts AS post
        WHERE post.images ? name
      )
    )
  );