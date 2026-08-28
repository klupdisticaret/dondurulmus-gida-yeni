-- ============================================================
--  AMBALAJ SARF MALZEMELERİ — geçmiş leadlerin sınıfını doldur
--  Supabase panelinde: SQL Editor > New query > yapıştır > Run
--  Bir kez çalıştırmak yeterli. Tekrar çalıştırmak zarar vermez
--  (yalnızca klass boş olan satırları günceller).
--
--  Neden gerekli: Ambalaj leadleri ilk eklendiğinde (commit 2eea92b)
--  sınıflandırma yoktu, klass="" olarak kaydediliyordu. Bütçeye göre
--  sınıflandırma sonradan eklendi (commit 43ed7c4) ama bu sadece YENİ
--  gelen leadlere uygulanıyor — eski kayıtlar admin panelinde
--  "Sınıfsız" kalıp sıralamaya girmiyordu. Bu betik js/scoring.js
--  içindeki BUDGET_ONLY_CLASS eşlemesiyle aynı değerleri kullanarak
--  eski kayıtları geriye dönük sınıflandırır.
-- ============================================================

update public.leads
set
  klass = case budget
    when '10.000 USD altı'     then 'Düşük Öncelikli Lead'
    when '10.000 – 25.000 USD' then 'Takip Edilecek Lead'
    when '25.000 – 50.000 USD' then 'Sıcak Lead'
    when '50.000 USD üzeri'    then 'VIP Lead'
  end,
  score = case budget
    when '10.000 USD altı'     then 10
    when '10.000 – 25.000 USD' then 35
    when '25.000 – 50.000 USD' then 65
    when '50.000 USD üzeri'    then 90
  end,
  lead_group = case budget
    when '10.000 USD altı'     then 'A'
    when '10.000 – 25.000 USD' then 'B'
    when '25.000 – 50.000 USD' then 'C'
    when '50.000 USD üzeri'    then 'D'
  end
where group_type = 'ambalaj'
  and (klass is null or klass = '')
  and budget in ('10.000 USD altı', '10.000 – 25.000 USD', '25.000 – 50.000 USD', '50.000 USD üzeri');

-- Kontrol: güncelledikten sonra "Sınıfsız" kalan ambalaj leadi var mı?
-- (varsa büyük ihtimalle bütçe sorusu boş bırakılmış demektir)
select id, ref_no, company, budget, klass
from public.leads
where group_type = 'ambalaj' and (klass is null or klass = '');
