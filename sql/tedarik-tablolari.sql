-- ============================================================
--  TEDARİK & RFQ MODÜLÜ — tablo kurulumu
--  Supabase panelinde: SQL Editor > New query > yapıştır > Run
--  Bir kez çalıştırmak yeterli. Tekrar çalıştırmak zarar vermez.
-- ============================================================

-- 1) ÜRÜN KARTI ------------------------------------------------
-- Bir lead'deki talep, üzerinde çalışılabilir bir ürün kartına dönüşür.
-- lead_id/lead_ref yabancı anahtar DEĞİL: leads tablosundaki kayıt
-- silinse bile kart ve altındaki teklif geçmişi kaybolmasın diye.
create table if not exists urun_kartlari (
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

-- 2) TEDARİKÇİ -------------------------------------------------
-- Karta bağlı aday firmalar. Varsayılan durum "Onay bekliyor":
-- admin onaylamadan hiçbir firmaya mail gitmez.
create table if not exists tedarikciler (
  id         uuid primary key default gen_random_uuid(),
  kart_id    uuid not null references urun_kartlari(id) on delete cascade,
  firma      text not null,
  ulke       text,
  web        text,
  email      text,
  telefon    text,
  tip        text,                     -- Üretici / Trader / Bilinmiyor
  guven      smallint,                 -- 1..5
  kaynak     text,                     -- nereden bulundu (link/not)
  notu       text,
  durum      text not null default 'Onay bekliyor',
  created_at timestamptz not null default now()
);

-- 3) TEKLİF ----------------------------------------------------
-- Firmadan gelen cevabın tabloya işlenmiş hâli.
create table if not exists teklifler (
  id           uuid primary key default gen_random_uuid(),
  tedarikci_id uuid not null references tedarikciler(id) on delete cascade,
  fiyat        numeric,
  para_birimi  text default 'USD',
  birim        text default 'kg',      -- kg / ton / koli
  teslim       text,                   -- FOB / CIF / EXW ...
  moq          text,
  lead_time    text,
  ambalaj      text,
  sertifika    text,
  odeme        text,
  notu         text,
  karar        text not null default 'Değerlendiriliyor',
  created_at   timestamptz not null default now()
);

create index if not exists tedarikciler_kart_idx    on tedarikciler(kart_id);
create index if not exists teklifler_tedarikci_idx  on teklifler(tedarikci_id);
create index if not exists urun_kartlari_lead_idx   on urun_kartlari(lead_id);

-- 4) GÜVENLİK (RLS) --------------------------------------------
-- Bu tablolar ofis verisi: tedarikçi e-postaları, alış fiyatları.
-- Sadece giriş yapmış kullanıcı okuyup yazabilir. Anonim ziyaretçi
-- (siteye giren müşteri) hiçbirini göremez.
alter table urun_kartlari enable row level security;
alter table tedarikciler  enable row level security;
alter table teklifler     enable row level security;

drop policy if exists kartlar_auth_all   on urun_kartlari;
drop policy if exists tedarikci_auth_all on tedarikciler;
drop policy if exists teklif_auth_all    on teklifler;

create policy kartlar_auth_all on urun_kartlari
  for all to authenticated using (true) with check (true);
create policy tedarikci_auth_all on tedarikciler
  for all to authenticated using (true) with check (true);
create policy teklif_auth_all on teklifler
  for all to authenticated using (true) with check (true);
