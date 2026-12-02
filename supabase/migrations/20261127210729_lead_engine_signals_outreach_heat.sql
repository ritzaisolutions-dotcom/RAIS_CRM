-- Bereits in Produktion angewendet (vom Lead-Engine-Skill, 27.11.2026); hier
-- nachgetragen, damit das Repo das Schema vollständig abbildet.
alter table sales.companies
  add column if not exists heat_score integer check (heat_score between 0 and 100),
  add column if not exists heat_updated_at timestamptz;

create table if not exists sales.signals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references sales.companies(id) on delete cascade,
  quelle text not null,
  typ text not null,
  beschreibung text,
  url text,
  gewicht integer not null check (gewicht >= 0),
  signal_datum date,
  gefunden_am timestamptz not null default now(),
  hash text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists signals_company_idx on sales.signals(company_id);

create table if not exists sales.outreach (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references sales.companies(id) on delete cascade,
  person_id uuid references sales.people(id) on delete set null,
  heat_score integer,
  signal_ids uuid[] not null default '{}',
  hook text,
  subject text,
  body text,
  dm_text text,
  logo_url text,
  brand_color text,
  video_url text,
  video_status text not null default 'offen' check (video_status in ('offen','in_arbeit','fertig','fehler')),
  status text not null default 'entwurf' check (status in ('entwurf','freigegeben','versendet','verworfen')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists outreach_company_idx on sales.outreach(company_id);
create unique index if not exists outreach_one_open_per_company on sales.outreach(company_id) where status in ('entwurf','freigegeben');

alter table sales.signals enable row level security;
alter table sales.outreach enable row level security;

create policy signals_select on sales.signals for select to authenticated using ((select sales.is_app_user()));
create policy signals_insert on sales.signals for insert to authenticated with check ((select sales.is_app_user()));
create policy signals_update on sales.signals for update to authenticated using ((select sales.is_app_user())) with check ((select sales.is_app_user()));
create policy outreach_select on sales.outreach for select to authenticated using ((select sales.is_app_user()));
create policy outreach_insert on sales.outreach for insert to authenticated with check ((select sales.is_app_user()));
create policy outreach_update on sales.outreach for update to authenticated using ((select sales.is_app_user())) with check ((select sales.is_app_user()));

grant select, insert, update on sales.signals, sales.outreach to authenticated;
grant select, insert, update, delete on sales.signals, sales.outreach to service_role;
