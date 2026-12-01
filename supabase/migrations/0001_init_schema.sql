-- ============================================================================
-- Корпоративная платформа «base» — Начальная схема базы данных (On-Premise / Cloud)
-- Идемпотентная миграция для развёртывания с нуля без демонстрационных данных.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Таблицы предметной области
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'reader' CHECK (role IN ('owner', 'editor', 'reader')),
  must_change_password BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  short_desc TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  parent_id UUID NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS parent_id UUID NULL REFERENCES public.categories(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS public.articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  client_id UUID NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  category_id UUID NULL REFERENCES public.categories(id) ON DELETE SET NULL,
  summary TEXT NOT NULL DEFAULT '',
  blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  last_edited_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_edited_by TEXT NOT NULL DEFAULT 'admin',
  last_edit_comment TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.article_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  title TEXT NOT NULL,
  client_id UUID NULL REFERENCES public.clients(id) ON DELETE SET NULL,
  category_id UUID NULL REFERENCES public.categories(id) ON DELETE SET NULL,
  summary TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  edited_by_username TEXT NOT NULL DEFAULT 'admin',
  comment TEXT NULL,
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_article_versions_article_version UNIQUE (article_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.user_article_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  view_count INTEGER NOT NULL DEFAULT 1 CHECK (view_count >= 0),
  last_viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_article_views_user_article UNIQUE (user_id, article_id)
);

CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  course_type TEXT NOT NULL DEFAULT 'mandatory'
    CHECK (course_type IN ('onboarding', 'mandatory', 'optional')),
  client_id UUID NULL REFERENCES public.clients(id) ON DELETE SET NULL,
  presentation_url TEXT NOT NULL DEFAULT '',
  total_slides INTEGER NOT NULL DEFAULT 1 CHECK (total_slides >= 1),
  slide_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  passing_score INTEGER NOT NULL DEFAULT 80 CHECK (passing_score BETWEEN 1 AND 100),
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('draft', 'public', 'assigned_only')),
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.course_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  deadline TIMESTAMPTZ NULL,
  status TEXT NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned', 'in_progress', 'completed')),
  current_slide INTEGER NOT NULL DEFAULT 1 CHECK (current_slide >= 1),
  best_score INTEGER NULL CHECK (best_score IS NULL OR best_score BETWEEN 0 AND 100),
  attempts_count INTEGER NOT NULL DEFAULT 0 CHECK (attempts_count >= 0),
  completed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_course_assignments_course_user UNIQUE (course_id, user_id)
);

ALTER TABLE public.course_assignments
  ADD COLUMN IF NOT EXISTS assigned_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deadline TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'assigned',
  ADD COLUMN IF NOT EXISTS current_slide INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS best_score INTEGER NULL,
  ADD COLUMN IF NOT EXISTS attempts_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_attribute a
      ON a.attrelid = i.indrelid
     AND a.attnum = ANY(i.indkey)
    WHERE i.indrelid = 'public.course_assignments'::regclass
      AND i.indisunique
      AND i.indnatts = 2
    GROUP BY i.indexrelid
    HAVING array_agg(a.attname::text ORDER BY a.attname::text) = ARRAY['course_id', 'user_id']
  ) THEN
    DELETE FROM public.course_assignments a
    USING public.course_assignments b
    WHERE a.course_id = b.course_id
      AND a.user_id = b.user_id
      AND a.ctid < b.ctid;

    ALTER TABLE public.course_assignments
      ADD CONSTRAINT uq_course_assignments_course_user UNIQUE (course_id, user_id);
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Индексы производительности
-- ----------------------------------------------------------------------------

DROP INDEX IF EXISTS public.idx_categories_client_name_unique;
DROP INDEX IF EXISTS public.idx_categories_general_name_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_client_root_name_unique
  ON public.categories (client_id, name)
  WHERE client_id IS NOT NULL AND parent_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_client_child_name_unique
  ON public.categories (client_id, parent_id, name)
  WHERE client_id IS NOT NULL AND parent_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_general_root_name_unique
  ON public.categories (name)
  WHERE client_id IS NULL AND parent_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_general_child_name_unique
  ON public.categories (parent_id, name)
  WHERE client_id IS NULL AND parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_categories_client_id
  ON public.categories (client_id);

CREATE INDEX IF NOT EXISTS idx_categories_parent
  ON public.categories (parent_id);

CREATE INDEX IF NOT EXISTS idx_articles_client_category_updated
  ON public.articles (client_id, category_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_articles_tags_gin
  ON public.articles USING GIN (tags);

CREATE INDEX IF NOT EXISTS idx_article_versions_article_ver_desc
  ON public.article_versions (article_id, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_user_article_views_user_views
  ON public.user_article_views (user_id, view_count DESC, last_viewed_at DESC);

CREATE INDEX IF NOT EXISTS idx_courses_visibility_created
  ON public.courses (visibility, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_courses_client_id
  ON public.courses (client_id);

CREATE INDEX IF NOT EXISTS idx_course_assignments_user_status
  ON public.course_assignments (user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_course_assignments_course_id
  ON public.course_assignments (course_id);

-- ----------------------------------------------------------------------------
-- 3. Функции безопасности (SECURITY DEFINER, без рекурсии RLS)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.has_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE role = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_editor_or_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('owner', 'editor')
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_to_course(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.course_assignments
    WHERE course_id = p_course_id
      AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_public_course(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses
    WHERE id = p_course_id
      AND visibility = 'public'
  );
$$;

-- ----------------------------------------------------------------------------
-- 4. Триггер первичной регистрации (First-User-is-Owner)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_exists BOOLEAN;
  v_requested_role TEXT;
  v_final_role TEXT;
  v_must_change BOOLEAN;
  v_raw_username TEXT;
  v_clean_username TEXT;
BEGIN
  -- Исключаем состояние гонки при одновременной регистрации первых пользователей
  PERFORM pg_advisory_xact_lock(hashtext('base_profiles_first_owner_lock'));

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE role = 'owner'
  ) INTO v_owner_exists;

  v_raw_username := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'username'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'user'
  );
  v_clean_username := ltrim(v_raw_username, '@');
  IF v_clean_username = '' THEN
    v_clean_username := 'user';
  END IF;

  IF NOT v_owner_exists THEN
    v_final_role := 'owner';
    v_must_change := false;
  ELSE
    v_requested_role := lower(btrim(COALESCE(NEW.raw_user_meta_data ->> 'role', 'reader')));
    IF v_requested_role = 'editor' THEN
      v_final_role := 'editor';
    ELSE
      v_final_role := 'reader';
    END IF;

    v_must_change := COALESCE(
      NULLIF(NEW.raw_user_meta_data ->> 'must_change_password', '')::boolean,
      true
    );
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    username,
    role,
    must_change_password
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    v_clean_username,
    v_final_role,
    v_must_change
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'profiles_id_fkey'
        AND conrelid = 'public.profiles'::regclass
    ) THEN
      ALTER TABLE public.profiles
        ADD CONSTRAINT profiles_id_fkey
        FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;

    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_new_user();
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Бакеты Storage (screenshots и presentations)
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES
      ('screenshots', 'screenshots', true),
      ('presentations', 'presentations', true)
    ON CONFLICT (id) DO UPDATE
    SET public = EXCLUDED.public;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Права доступа (GRANT)
-- ----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

GRANT EXECUTE ON FUNCTION public.has_owner() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_editor_or_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_assigned_to_course(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_course(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Политики Row Level Security (RLS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_article_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_assignments ENABLE ROW LEVEL SECURITY;

-- profiles
DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
CREATE POLICY profiles_select_policy ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_editor_or_owner());

DROP POLICY IF EXISTS profiles_insert_owner_policy ON public.profiles;
CREATE POLICY profiles_insert_owner_policy ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_owner() OR id = auth.uid());

DROP POLICY IF EXISTS profiles_update_policy ON public.profiles;
CREATE POLICY profiles_update_policy ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_owner() OR id = auth.uid())
  WITH CHECK (
    public.is_owner()
    OR (id = auth.uid() AND role = public.current_user_role())
  );

DROP POLICY IF EXISTS profiles_delete_owner_policy ON public.profiles;
CREATE POLICY profiles_delete_owner_policy ON public.profiles
  FOR DELETE TO authenticated
  USING (public.is_owner());

-- clients
DROP POLICY IF EXISTS clients_select_policy ON public.clients;
CREATE POLICY clients_select_policy ON public.clients
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS clients_write_policy ON public.clients;
CREATE POLICY clients_write_policy ON public.clients
  FOR ALL TO authenticated
  USING (public.is_editor_or_owner())
  WITH CHECK (public.is_editor_or_owner());

-- categories
DROP POLICY IF EXISTS categories_select_policy ON public.categories;
CREATE POLICY categories_select_policy ON public.categories
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS categories_write_policy ON public.categories;
CREATE POLICY categories_write_policy ON public.categories
  FOR ALL TO authenticated
  USING (public.is_editor_or_owner())
  WITH CHECK (public.is_editor_or_owner());

-- articles
DROP POLICY IF EXISTS articles_select_policy ON public.articles;
CREATE POLICY articles_select_policy ON public.articles
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS articles_write_policy ON public.articles;
CREATE POLICY articles_write_policy ON public.articles
  FOR ALL TO authenticated
  USING (public.is_editor_or_owner())
  WITH CHECK (public.is_editor_or_owner());

-- article_versions
DROP POLICY IF EXISTS article_versions_select_policy ON public.article_versions;
CREATE POLICY article_versions_select_policy ON public.article_versions
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS article_versions_write_policy ON public.article_versions;
CREATE POLICY article_versions_write_policy ON public.article_versions
  FOR ALL TO authenticated
  USING (public.is_editor_or_owner())
  WITH CHECK (public.is_editor_or_owner());

-- user_article_views
DROP POLICY IF EXISTS user_article_views_select_policy ON public.user_article_views;
CREATE POLICY user_article_views_select_policy ON public.user_article_views
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS user_article_views_insert_policy ON public.user_article_views;
CREATE POLICY user_article_views_insert_policy ON public.user_article_views
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_article_views_update_policy ON public.user_article_views;
CREATE POLICY user_article_views_update_policy ON public.user_article_views
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_article_views_delete_policy ON public.user_article_views;
CREATE POLICY user_article_views_delete_policy ON public.user_article_views
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_editor_or_owner());

-- courses
DROP POLICY IF EXISTS courses_select_policy ON public.courses;
DROP POLICY IF EXISTS "Read courses" ON public.courses;
CREATE POLICY "Read courses" ON public.courses
  FOR SELECT TO authenticated
  USING (
    public.is_editor_or_owner()
    OR visibility = 'public'
    OR (
      visibility = 'assigned_only'
      AND public.is_assigned_to_course(id)
    )
  );

DROP POLICY IF EXISTS courses_write_policy ON public.courses;
CREATE POLICY courses_write_policy ON public.courses
  FOR ALL TO authenticated
  USING (public.is_editor_or_owner())
  WITH CHECK (public.is_editor_or_owner());

-- course_assignments
DROP POLICY IF EXISTS course_assignments_select_policy ON public.course_assignments;
CREATE POLICY course_assignments_select_policy ON public.course_assignments
  FOR SELECT TO authenticated
  USING (public.is_editor_or_owner() OR user_id = auth.uid());

DROP POLICY IF EXISTS course_assignments_insert_policy ON public.course_assignments;
DROP POLICY IF EXISTS "Users self-enroll" ON public.course_assignments;
CREATE POLICY "Users self-enroll" ON public.course_assignments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_editor_or_owner()
    OR (
      user_id = auth.uid()
      AND public.is_public_course(course_id)
    )
  );

DROP POLICY IF EXISTS course_assignments_update_policy ON public.course_assignments;
CREATE POLICY course_assignments_update_policy ON public.course_assignments
  FOR UPDATE TO authenticated
  USING (public.is_editor_or_owner() OR user_id = auth.uid())
  WITH CHECK (public.is_editor_or_owner() OR user_id = auth.uid());

DROP POLICY IF EXISTS course_assignments_delete_policy ON public.course_assignments;
CREATE POLICY course_assignments_delete_policy ON public.course_assignments
  FOR DELETE TO authenticated
  USING (public.is_editor_or_owner());

-- Storage RLS (storage.objects)
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS storage_public_read_media ON storage.objects;
    CREATE POLICY storage_public_read_media ON storage.objects
      FOR SELECT TO public
      USING (bucket_id IN ('screenshots', 'presentations'));

    DROP POLICY IF EXISTS storage_editor_insert_media ON storage.objects;
    CREATE POLICY storage_editor_insert_media ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id IN ('screenshots', 'presentations')
        AND public.is_editor_or_owner()
      );

    DROP POLICY IF EXISTS storage_editor_update_media ON storage.objects;
    CREATE POLICY storage_editor_update_media ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id IN ('screenshots', 'presentations')
        AND public.is_editor_or_owner()
      )
      WITH CHECK (
        bucket_id IN ('screenshots', 'presentations')
        AND public.is_editor_or_owner()
      );

    DROP POLICY IF EXISTS storage_editor_delete_media ON storage.objects;
    CREATE POLICY storage_editor_delete_media ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id IN ('screenshots', 'presentations')
        AND public.is_editor_or_owner()
      );
  END IF;
END;
$$;

-- Обновление кеша схемы PostgREST (если сервис уже запущен)
NOTIFY pgrst, 'reload schema';
