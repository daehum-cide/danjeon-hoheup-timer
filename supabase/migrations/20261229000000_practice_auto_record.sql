-- 9-4장: 수련 자동 기록과 소감 항목을 일지 테이블에 추가한다.
-- 이미 있는 일지는 그대로 두며, 여러 번 실행해도 안전하다.

alter table public.journal_entries
  add column if not exists actual_seconds  int,
  add column if not exists reached_seconds int,
  add column if not exists held_seconds    int,
  add column if not exists breath_count    int,
  add column if not exists completed       boolean,
  add column if not exists mind_before     text,
  add column if not exists mind_after      text,
  add column if not exists focus           int check (focus between 1 and 5),
  add column if not exists body_feelings   text[];

-- 소감을 나중에 고치려면 본인 행을 수정하는 정책이 있어야 한다. 없을 때만 만든다.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'journal_entries' and cmd in ('UPDATE', 'ALL')
  ) then
    create policy "본인 일지 수정" on public.journal_entries
      for update to authenticated
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;

-- 회원별 최신 일지를 빠르게 찾기 위한 색인
create index if not exists journal_entries_user_date_idx
  on public.journal_entries (user_id, practice_date desc);

-- 새 항목을 API가 바로 알아보게 한다
notify pgrst, 'reload schema';
