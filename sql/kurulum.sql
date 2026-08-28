-- ============================================================
--  DONDURULMUŞ GIDA — LEAD PANELİ / SUPABASE KURULUMU (TEK DOSYA)
--  Supabase → SQL Editor → New query → tamamını yapıştır → Run.
--  Tekrar çalıştırılabilir (idempotent); eksik kolon/izinleri tamamlar.
--  Bu proje eski "dondurulmuş meyve" panelinden AYRI bir Supabase kullanır.
-- ============================================================

-- ============================================================
--  1) LEAD TABLOSU
-- ============================================================
create table if not exists public.leads (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  ref_no text,
  group_type text,
  products text[],
  tonnage text,
  budget text,
  timing text,
  experience text,
  company text,
  contact text,
  phone text,
  whatsapp text,
  email text,
  location text,
  port text,
  score int,
  klass text,
  selected_slot text
);

-- CRM / süreç kolonları (varsa dokunmaz)
alter table public.leads add column if not exists status text default 'Yeni lead';
alter table public.leads add column if not exists notes text;
alter table public.leads add column if not exists lead_group text;      -- A / B / C / D
alter table public.leads add column if not exists wa_shown boolean;     -- WhatsApp gösterildi mi
alter table public.leads add column if not exists meeting_shown boolean;-- Toplantı gösterildi mi
alter table public.leads add column if not exists next_followup text;   -- Sonraki takip tarihi
alter table public.leads add column if not exists slot_key text;        -- Rezerve edilen görüşme anahtarı

-- Diğer kampanya kolonları (bu panelde kullanılmıyor ama kod hepsini bekliyor;
-- açık olması hiçbir zarar vermez, insert/update şeması tam çalışsın diye)
alter table public.leads add column if not exists cin_paid text;
alter table public.leads add column if not exists ambalaj_bambu text;
alter table public.leads add column if not exists ambalaj_hijyen text;
alter table public.leads add column if not exists ambalaj_paketleme text;
alter table public.leads add column if not exists nalburiye_kategori text;
alter table public.leads add column if not exists nalburiye_urun text;

alter table public.leads enable row level security;

drop policy if exists "site can insert leads"        on public.leads;
drop policy if exists "site can update recent slot"  on public.leads;
drop policy if exists "owner can read leads"         on public.leads;
drop policy if exists "owner can update leads"       on public.leads;
drop policy if exists "owner can delete leads"       on public.leads;

-- Site formu YENİ lead ekleyebilir (ziyaretçi = anon)
create policy "site can insert leads"
  on public.leads for insert to anon, authenticated with check (true);

-- Yeni kaydın toplantı/süreç bilgisini güncelleyebilir (son 2 saat)
create policy "site can update recent slot"
  on public.leads for update to anon, authenticated
  using (created_at > now() - interval '2 hours') with check (true);

-- Sadece giriş yapan (sen) leadleri OKUyabilir
create policy "owner can read leads"
  on public.leads for select to authenticated using (true);

-- Sadece giriş yapan süreç/durum/not güncelleyebilir
create policy "owner can update leads"
  on public.leads for update to authenticated using (true) with check (true);

-- Sadece giriş yapan lead silebilir (admin panelindeki 🗑️)
create policy "owner can delete leads"
  on public.leads for delete to authenticated using (true);


-- ============================================================
--  2) FUNNEL ADIM TAKİBİ (ziyaretçi nerede vazgeçiyor?)
--  Kişisel veri tutmaz: rastgele oturum kimliği + adım + zaman.
-- ============================================================
create table if not exists public.funnel_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  session_id text not null,
  step text not null,
  step_index int
);

create unique index if not exists funnel_events_uniq
  on public.funnel_events (session_id, step);
create index if not exists funnel_events_created
  on public.funnel_events (created_at desc);

alter table public.funnel_events enable row level security;

drop policy if exists "site can log funnel"  on public.funnel_events;
drop policy if exists "owner can read funnel" on public.funnel_events;

create policy "site can log funnel"
  on public.funnel_events for insert to anon, authenticated with check (true);
create policy "owner can read funnel"
  on public.funnel_events for select to authenticated using (true);


-- ============================================================
--  3) GÖRÜŞME MÜSAİTLİĞİ  (admin ayarlar, funnel okur)
--  Tarih bazlı: o gün kapalı mı, açık saatler neler.
-- ============================================================
create table if not exists public.meeting_availability (
  date        text primary key,          -- 'YYYY-MM-DD'
  closed      boolean not null default false,
  open_times  text[]  not null default '{}',
  updated_at  timestamptz not null default now()
);

alter table public.meeting_availability enable row level security;

drop policy if exists "anyone can read availability" on public.meeting_availability;
drop policy if exists "owner can write availability" on public.meeting_availability;

-- Funnel (ziyaretçi) müsaitliği okur
create policy "anyone can read availability"
  on public.meeting_availability for select to anon, authenticated using (true);

-- Sadece giriş yapan admin yazar/siler
create policy "owner can write availability"
  on public.meeting_availability for all to authenticated using (true) with check (true);


-- ============================================================
--  4) GÖRÜŞME SLOTU REZERVASYONU  (çifte rezervasyonu önler)
--  Funnel js: sbBookedSlots() -> booked_slots()
--            sbUpdateSlot()   -> reserve_slot(p_ref, p_slot_key, p_selected_slot)
-- ============================================================

-- Dolu (rezerve) slot anahtarlarını döndürür: ["2026-09-01 14:00", ...]
create or replace function public.booked_slots()
returns setof text
language sql
security definer
set search_path = public
as $$
  select distinct slot_key
  from public.leads
  where slot_key is not null and slot_key <> '';
$$;

-- Slotu atomik olarak rezerve eder.
-- Dönüş: 'ok' (yazıldı) | 'taken' (o anahtar başka lead'de dolu).
create or replace function public.reserve_slot(
  p_ref text,
  p_slot_key text,
  p_selected_slot text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conflict int;
begin
  if p_slot_key is not null and p_slot_key <> '' then
    select count(*) into v_conflict
    from public.leads
    where slot_key = p_slot_key
      and coalesce(ref_no, '') <> coalesce(p_ref, '');
    if v_conflict > 0 then
      return 'taken';
    end if;
  end if;

  update public.leads
     set selected_slot = p_selected_slot,
         slot_key      = p_slot_key,
         status        = 'Toplantı planlandı'
   where ref_no = p_ref;

  return 'ok';
end;
$$;

revoke all on function public.booked_slots()                     from public;
revoke all on function public.reserve_slot(text, text, text)     from public;
grant execute on function public.booked_slots()                  to anon, authenticated;
grant execute on function public.reserve_slot(text, text, text)  to anon, authenticated;


-- ============================================================
--  5) TEDARİK / RFQ MODÜLÜ  (admin tarafı — ürün kartı, tedarikçi, teklif)
--  Ofis verisi: sadece giriş yapan okur/yazar.
-- ============================================================
create table if not exists public.urun_kartlari (
  id            uuid primary key default gen_random_uuid(),
  lead_id       text,
  lead_ref      text,
  urun_ad       text not null,
  urun_ad_en    text,
  kategori      text,
  aciklama      text,
  miktar        text,
  ambalaj       text,
  hedef_pazar   text,
  sertifika     text,
  soguk_zincir  text,
  teslim_zamani text,
  admin_notu    text,
  durum         text not null default 'Yeni',
  created_at    timestamptz not null default now()
);

create table if not exists public.tedarikciler (
  id         uuid primary key default gen_random_uuid(),
  kart_id    uuid not null references public.urun_kartlari(id) on delete cascade,
  firma      text not null,
  ulke       text,
  web        text,
  email      text,
  telefon    text,
  tip        text,
  guven      smallint,
  kaynak     text,
  notu       text,
  durum      text not null default 'Onay bekliyor',
  created_at timestamptz not null default now()
);

create table if not exists public.teklifler (
  id           uuid primary key default gen_random_uuid(),
  tedarikci_id uuid not null references public.tedarikciler(id) on delete cascade,
  fiyat        numeric,
  para_birimi  text default 'USD',
  birim        text default 'kg',
  teslim       text,
  moq          text,
  lead_time    text,
  ambalaj      text,
  sertifika    text,
  odeme        text,
  notu         text,
  karar        text not null default 'Değerlendiriliyor',
  created_at   timestamptz not null default now()
);

create index if not exists tedarikciler_kart_idx   on public.tedarikciler(kart_id);
create index if not exists teklifler_tedarikci_idx on public.teklifler(tedarikci_id);
create index if not exists urun_kartlari_lead_idx  on public.urun_kartlari(lead_id);

alter table public.urun_kartlari enable row level security;
alter table public.tedarikciler  enable row level security;
alter table public.teklifler     enable row level security;

drop policy if exists kartlar_auth_all   on public.urun_kartlari;
drop policy if exists tedarikci_auth_all on public.tedarikciler;
drop policy if exists teklif_auth_all    on public.teklifler;

create policy kartlar_auth_all on public.urun_kartlari
  for all to authenticated using (true) with check (true);
create policy tedarikci_auth_all on public.tedarikciler
  for all to authenticated using (true) with check (true);
create policy teklif_auth_all on public.teklifler
  for all to authenticated using (true) with check (true);

-- ============================================================
--  BİTTİ ✅
--  Sonraki adım: Authentication → Users → Add user ile kendine
--  admin kullanıcısı oluştur (Auto Confirm açık). O e-posta+şifre
--  admin.html giriş bilgindir.
-- ============================================================
