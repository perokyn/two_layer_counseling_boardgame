CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE public.questionnaires (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  counselor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title varchar(150) NOT NULL,
  storage_key varchar(255) NOT NULL,
  questions jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(counselor_id,title)
);
CREATE TABLE public.client_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  counselor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_number varchar(100) NOT NULL,
  content_html text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(counselor_id,client_number)
);
CREATE TABLE public.game_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  counselor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_number varchar(100) NOT NULL,
  client_name varchar(100),
  session_code varchar(10) UNIQUE,
  code_expires_at timestamptz,
  is_used boolean NOT NULL DEFAULT false,
  used_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready_to_join','client_waiting','in_game','finished')),
  attached_questionnaire_id uuid REFERENCES public.questionnaires(id) ON DELETE SET NULL,
  attached_questions jsonb NOT NULL DEFAULT '[]',
  step_count integer NOT NULL CHECK(step_count BETWEEN 11 AND 160),
  board_config jsonb,
  game_state jsonb,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(jsonb_typeof(attached_questions)='array'),
  CHECK(jsonb_array_length(attached_questions) BETWEEN 1 AND 150),
  CHECK(step_count >= jsonb_array_length(attached_questions)+10)
);
CREATE INDEX ON public.game_sessions(counselor_id);
ALTER TABLE public.questionnaires ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own questionnaires" ON public.questionnaires FOR ALL TO authenticated USING(auth.uid()=counselor_id) WITH CHECK(auth.uid()=counselor_id);
CREATE POLICY "Own notes" ON public.client_notes FOR ALL TO authenticated USING(auth.uid()=counselor_id) WITH CHECK(auth.uid()=counselor_id);
CREATE POLICY "Read own sessions" ON public.game_sessions FOR SELECT TO authenticated USING(auth.uid()=counselor_id);
CREATE POLICY "Create pending sessions" ON public.game_sessions FOR INSERT TO authenticated WITH CHECK(auth.uid()=counselor_id AND status='pending' AND is_used=false AND session_code IS NULL AND board_config IS NULL AND game_state IS NULL AND version=0);
-- Session mutations are server-only: clients cannot bypass turn validation with the public key.
REVOKE ALL ON public.game_sessions FROM anon, authenticated;
GRANT SELECT, INSERT ON public.game_sessions TO authenticated;
GRANT ALL ON public.game_sessions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_notes,public.questionnaires TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_and_claim_session_code(p_code text,p_client_name text)
RETURNS TABLE(success boolean,error_code text,session_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_session public.game_sessions%ROWTYPE;
BEGIN
  IF length(trim(p_client_name)) NOT BETWEEN 1 AND 100 THEN
    RETURN QUERY SELECT false,'INVALID_NAME'::text,NULL::uuid; RETURN;
  END IF;
  SELECT * INTO v_session FROM public.game_sessions WHERE session_code=upper(trim(p_code)) FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT false,'INVALID_CODE'::text,NULL::uuid; RETURN; END IF;
  IF v_session.is_used THEN RETURN QUERY SELECT false,'CODE_ALREADY_USED'::text,NULL::uuid; RETURN; END IF;
  IF v_session.code_expires_at IS NULL OR v_session.code_expires_at <= clock_timestamp() THEN
    RETURN QUERY SELECT false,'CODE_EXPIRED'::text,NULL::uuid; RETURN;
  END IF;
  IF v_session.status <> 'ready_to_join' THEN RETURN QUERY SELECT false,'NOT_READY'::text,NULL::uuid; RETURN; END IF;
  UPDATE public.game_sessions SET is_used=true,used_at=clock_timestamp(),client_name=trim(p_client_name),status='client_waiting',version=version+1,updated_at=clock_timestamp() WHERE id=v_session.id;
  RETURN QUERY SELECT true,NULL::text,v_session.id;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_and_claim_session_code(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validate_and_claim_session_code(text,text) TO service_role;
