-- Jalankan file ini di Supabase: SQL Editor → New query → Run
-- Aman dijalankan berkali-kali.

-- Tabel
create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  term text not null check (term in ('short', 'long')),
  title text not null,
  who text,
  category text,
  area text,
  due date,
  status text not null default 'Not started',
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists evaluations (
  id uuid primary key default gen_random_uuid(),
  issue text not null,
  lesson text,
  improvement text,
  who text,
  status text not null default 'Open',
  entry_date date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists albums (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  album_date date,
  created_at timestamptz not null default now()
);

create table if not exists album_photos (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references albums(id) on delete cascade,
  storage_path text not null,
  created_at timestamptz not null default now()
);

-- Keamanan: hanya dua akun ini yang bisa membaca dan menulis
alter table goals enable row level security;
alter table evaluations enable row level security;
alter table albums enable row level security;
alter table album_photos enable row level security;

drop policy if exists "couple only" on goals;
create policy "couple only" on goals for all to authenticated
  using (auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'))
  with check (auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'));

drop policy if exists "couple only" on evaluations;
create policy "couple only" on evaluations for all to authenticated
  using (auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'))
  with check (auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'));

drop policy if exists "couple only" on albums;
create policy "couple only" on albums for all to authenticated
  using (auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'))
  with check (auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'));

drop policy if exists "couple only" on album_photos;
create policy "couple only" on album_photos for all to authenticated
  using (auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'))
  with check (auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'));

-- Penyimpanan foto (bucket privat)
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;

drop policy if exists "couple photos" on storage.objects;
create policy "couple photos" on storage.objects for all to authenticated
  using (bucket_id = 'photos' and auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'))
  with check (bucket_id = 'photos' and auth.email() in ('abbdi.putra@gmail.com', 'Rahmadian.eko01@gmail.com'));

-- Update realtime: perubahan dari satu akun langsung muncul di akun lain
do $$
begin
  alter publication supabase_realtime add table goals, evaluations, albums, album_photos;
exception when duplicate_object then
  null;
end $$;
