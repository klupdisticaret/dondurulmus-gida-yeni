/* =============================================================
   TEDARİK & RFQ PANELİ
   Lead → ürün kartı → tedarikçi → RFQ metni → teklif karşılaştırma.

   Bu aşamada gizli anahtar gerektiren hiçbir şey yok: mail metni
   burada üretilir, gönderimi kullanıcı kendi mail programından yapar.
   AI ile yazma ve panelden gönderme, Supabase Edge Functions
   kurulduğunda eklenecek (anahtarlar sunucuda kalsın diye).
   ============================================================= */

const DURUMLAR = [
  "Yeni", "Tedarikçi araştırılıyor", "Tedarikçiler bulundu", "RFQ hazırlandı",
  "Mail gönderildi", "Cevap bekleniyor", "Fiyat geldi", "Karşılaştırma hazır",
  "Müşteriye rapor gönderildi", "Tamamlandı", "Askıya alındı",
];
const KUR_ANAHTAR = "tedarik_kurlar";

let KARTLAR = [];
let SECILI = null;      // seçili kart nesnesi
let TEDARIKCILER = [];
let TEKLIFLER = [];     // seçili kartın tüm teklifleri
let LEADLER = [];
let kurlar = { eur: 1.08, try: 34 };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/* ---------------- Giriş ---------------- */

async function girisYap() {
  const err = $("pwErr");
  err.hidden = true;
  if (!sb) { err.textContent = "Supabase bağlantısı yok."; err.hidden = false; return; }
  const { error } = await sb.auth.signInWithPassword({
    email: $("email").value.trim(), password: $("pw").value,
  });
  if (error) { err.textContent = "Giriş başarısız: " + error.message; err.hidden = false; return; }
  paneliAc();
}

async function cikisYap() {
  try { await sb.auth.signOut(); } catch (e) {}
  location.reload();
}

async function paneliAc() {
  $("gate").hidden = true;
  $("admin").hidden = false;
  kurlariYukle();
  await kartlariYukle();
}

/* ---------------- Veri katmanı ---------------- */

/* Tablolar henüz kurulmadıysa anlaşılır bir uyarı göster.
   Supabase eksik tabloda 42P01 döner. */
function tabloHatasiMi(error) {
  return error && (error.code === "42P01" || /does not exist/i.test(error.message || ""));
}

function kurulumUyarisi() {
  const n = $("durumNotu");
  n.className = "note-box hata";
  n.innerHTML = "<b>Tablolar henüz oluşturulmamış.</b><br>" +
    "Supabase panelinde <code>SQL Editor</code> bölümünü açıp depodaki " +
    "<code>sql/tedarik-tablolari.sql</code> dosyasının içeriğini bir kez çalıştırın. " +
    "Bu sayfa ondan sonra çalışacak.";
  n.hidden = false;
}

async function kartlariYukle() {
  const { data, error } = await sb.from("urun_kartlari")
    .select("*").order("created_at", { ascending: false });
  if (error) {
    if (tabloHatasiMi(error)) { kurulumUyarisi(); return; }
    console.warn(error); return;
  }
  $("durumNotu").hidden = true;
  KARTLAR = data || [];
  kartListesiCiz();
}

async function kartOlustur(alanlar) {
  const { data, error } = await sb.from("urun_kartlari")
    .insert(alanlar).select().single();
  if (error) { alert("Kart açılamadı: " + error.message); return null; }
  KARTLAR.unshift(data);
  kartListesiCiz();
  kartSec(data.id);
  return data;
}

async function kartKaydet() {
  if (!SECILI) return;
  const alanlar = {
    urun_ad: $("f_urun").value.trim(),
    urun_ad_en: $("f_urun_en").value.trim(),
    kategori: $("f_kategori").value,
    miktar: $("f_miktar").value.trim(),
    ambalaj: $("f_ambalaj").value.trim(),
    hedef_pazar: $("f_pazar").value.trim(),
    sertifika: $("f_sertifika").value.trim(),
    soguk_zincir: $("f_zincir").value.trim(),
    teslim_zamani: $("f_teslim").value.trim(),
    durum: $("f_durum").value,
    aciklama: $("f_aciklama").value.trim(),
    admin_notu: $("f_not").value.trim(),
  };
  if (!alanlar.urun_ad) { alert("Ürün adı boş olamaz."); return; }
  const { error } = await sb.from("urun_kartlari").update(alanlar).eq("id", SECILI.id);
  if (error) { alert("Kaydedilemedi: " + error.message); return; }
  Object.assign(SECILI, alanlar);
  const i = KARTLAR.findIndex(k => k.id === SECILI.id);
  if (i >= 0) Object.assign(KARTLAR[i], alanlar);
  kartListesiCiz();
  const ok = $("kaydedildi");
  ok.hidden = false; setTimeout(() => { ok.hidden = true; }, 2000);
}

async function kartSil() {
  if (!SECILI) return;
  if (!confirm(`"${SECILI.urun_ad}" kartı, tedarikçileri ve teklifleriyle birlikte silinecek. Emin misiniz?`)) return;
  const { error } = await sb.from("urun_kartlari").delete().eq("id", SECILI.id);
  if (error) { alert("Silinemedi: " + error.message); return; }
  KARTLAR = KARTLAR.filter(k => k.id !== SECILI.id);
  SECILI = null;
  $("detay").hidden = true; $("bosDetay").hidden = false;
  kartListesiCiz();
}

async function tedarikcileriYukle() {
  if (!SECILI) return;
  const { data, error } = await sb.from("tedarikciler")
    .select("*").eq("kart_id", SECILI.id).order("created_at");
  if (error) { console.warn(error); return; }
  TEDARIKCILER = data || [];
  const idler = TEDARIKCILER.map(t => t.id);
  TEKLIFLER = [];
  if (idler.length) {
    const r = await sb.from("teklifler").select("*").in("tedarikci_id", idler);
    if (!r.error) TEKLIFLER = r.data || [];
  }
  tedarikciTablosuCiz();
  teklifTablosuCiz();
}

async function tedarikciEkle() {
  const hata = $("tedHata");
  hata.hidden = true;
  const firma = $("t_firma").value.trim();
  if (!firma) { hata.textContent = "Firma adı zorunlu."; hata.hidden = false; return; }
  const guven = parseInt($("t_guven").value, 10);
  const kayit = {
    kart_id: SECILI.id, firma,
    ulke: $("t_ulke").value.trim(), email: $("t_email").value.trim(),
    web: $("t_web").value.trim(), telefon: $("t_tel").value.trim(),
    tip: $("t_tip").value, kaynak: $("t_kaynak").value.trim(),
    notu: $("t_not").value.trim(),
    guven: Number.isFinite(guven) ? Math.min(5, Math.max(1, guven)) : null,
  };
  const { data, error } = await sb.from("tedarikciler").insert(kayit).select().single();
  if (error) { hata.textContent = "Eklenemedi: " + error.message; hata.hidden = false; return; }
  TEDARIKCILER.push(data);
  ["t_firma","t_ulke","t_email","t_web","t_tel","t_guven","t_kaynak","t_not"]
    .forEach(id => { $(id).value = ""; });
  tedarikciTablosuCiz();
  teklifTablosuCiz();
}

async function tedarikciGuncelle(id, alanlar) {
  const { error } = await sb.from("tedarikciler").update(alanlar).eq("id", id);
  if (error) { alert("Güncellenemedi: " + error.message); return; }
  const t = TEDARIKCILER.find(x => x.id === id);
  if (t) Object.assign(t, alanlar);
  tedarikciTablosuCiz();
  teklifTablosuCiz();
}

async function tedarikciSil(id) {
  const t = TEDARIKCILER.find(x => x.id === id);
  if (!confirm(`"${t ? t.firma : "Firma"}" ve varsa teklifi silinecek. Emin misiniz?`)) return;
  const { error } = await sb.from("tedarikciler").delete().eq("id", id);
  if (error) { alert("Silinemedi: " + error.message); return; }
  TEDARIKCILER = TEDARIKCILER.filter(x => x.id !== id);
  TEKLIFLER = TEKLIFLER.filter(x => x.tedarikci_id !== id);
  tedarikciTablosuCiz();
  teklifTablosuCiz();
}

/* Teklif satırı yoksa oluşturur, varsa günceller. */
async function teklifYaz(tedarikciId, alanlar) {
  const mevcut = TEKLIFLER.find(t => t.tedarikci_id === tedarikciId);
  if (mevcut) {
    const { error } = await sb.from("teklifler").update(alanlar).eq("id", mevcut.id);
    if (error) { alert("Teklif kaydedilemedi: " + error.message); return; }
    Object.assign(mevcut, alanlar);
  } else {
    const { data, error } = await sb.from("teklifler")
      .insert(Object.assign({ tedarikci_id: tedarikciId }, alanlar)).select().single();
    if (error) { alert("Teklif kaydedilemedi: " + error.message); return; }
    TEKLIFLER.push(data);
  }
  teklifTablosuCiz();
}

/* ---------------- Kart listesi ---------------- */

function kartListesiCiz() {
  const kap = $("kartListe");
  if (!KARTLAR.length) {
    kap.innerHTML = '<p class="empty">Henüz kart yok.</p>';
    return;
  }
  kap.innerHTML = KARTLAR.map(k => `
    <button class="kart-item" data-id="${esc(k.id)}"
            aria-current="${SECILI && SECILI.id === k.id ? "true" : "false"}">
      <b>${esc(k.urun_ad)}</b>
      <small>${esc(k.kategori || "—")} · ${esc(k.durum)}${k.lead_ref ? " · " + esc(k.lead_ref) : ""}</small>
    </button>`).join("");
  kap.querySelectorAll(".kart-item").forEach(b =>
    b.addEventListener("click", () => kartSec(b.dataset.id)));
}

async function kartSec(id) {
  SECILI = KARTLAR.find(k => k.id === id) || null;
  if (!SECILI) return;
  $("detay").hidden = false;
  $("bosDetay").hidden = true;
  $("f_urun").value = SECILI.urun_ad || "";
  $("f_urun_en").value = SECILI.urun_ad_en || "";
  $("f_kategori").value = SECILI.kategori || "Meyve";
  $("f_miktar").value = SECILI.miktar || "";
  $("f_ambalaj").value = SECILI.ambalaj || "";
  $("f_pazar").value = SECILI.hedef_pazar || "";
  $("f_sertifika").value = SECILI.sertifika || "";
  $("f_zincir").value = SECILI.soguk_zincir || "";
  $("f_teslim").value = SECILI.teslim_zamani || "";
  $("f_durum").value = SECILI.durum || "Yeni";
  $("f_aciklama").value = SECILI.aciklama || "";
  $("f_not").value = SECILI.admin_notu || "";
  $("rfqMetin").value = "";
  $("rfqKonu").value = "";
  $("raporMetin").value = "";
  kartListesiCiz();
  await tedarikcileriYukle();
}

/* ---------------- Tedarikçi tablosu ---------------- */

function durumRozet(d) {
  const s = d === "Onaylı" ? "rz-onayli" : d === "Elendi" ? "rz-elendi" : "rz-bekliyor";
  return `<span class="rozet ${s}">${esc(d)}</span>`;
}

function tedarikciTablosuCiz() {
  const t = $("tedTablo");
  if (!TEDARIKCILER.length) {
    t.innerHTML = '<tbody><tr><td class="empty">Henüz tedarikçi eklenmedi.</td></tr></tbody>';
    return;
  }
  t.innerHTML = `
    <thead><tr>
      <th>Firma</th><th>Ülke</th><th>E-posta</th><th>Tip</th>
      <th>Güven</th><th>Kaynak</th><th>Durum</th><th></th>
    </tr></thead>
    <tbody>${TEDARIKCILER.map(s => `
      <tr>
        <td class="wrap"><b>${esc(s.firma)}</b>${s.web
            ? `<br><a href="${esc(s.web)}" target="_blank" rel="noopener noreferrer">${esc(s.web)}</a>` : ""}
            ${s.notu ? `<br><small class="muted">${esc(s.notu)}</small>` : ""}</td>
        <td>${esc(s.ulke || "—")}</td>
        <td>${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : "—"}</td>
        <td>${esc(s.tip || "—")}</td>
        <td>${s.guven ? "★".repeat(s.guven) : "—"}</td>
        <td class="wrap">${esc(s.kaynak || "—")}</td>
        <td>${durumRozet(s.durum)}</td>
        <td>
          ${s.durum !== "Onaylı"
            ? `<button class="btn btn--sm" data-onay="${esc(s.id)}">Onayla</button> ` : ""}
          ${s.durum !== "Elendi"
            ? `<button class="btn btn--sm btn--ghost" data-ele="${esc(s.id)}">Ele</button> ` : ""}
          <button class="btn btn--sm btn--danger" data-sil="${esc(s.id)}">Sil</button>
        </td>
      </tr>`).join("")}</tbody>`;

  t.querySelectorAll("[data-onay]").forEach(b =>
    b.addEventListener("click", () => tedarikciGuncelle(b.dataset.onay, { durum: "Onaylı" })));
  t.querySelectorAll("[data-ele]").forEach(b =>
    b.addEventListener("click", () => tedarikciGuncelle(b.dataset.ele, { durum: "Elendi" })));
  t.querySelectorAll("[data-sil]").forEach(b =>
    b.addEventListener("click", () => tedarikciSil(b.dataset.sil)));
}

/* ---------------- RFQ metni ---------------- */

function rfqUret() {
  if (!SECILI) return;
  const k = SECILI;
  const urun = k.urun_ad_en || k.urun_ad || "the product";
  const satir = (etiket, deger) => deger ? `- ${etiket}: ${deger}\n` : "";

  $("rfqKonu").value = `RFQ — ${urun}${k.miktar ? " (" + k.miktar + ")" : ""} | Klüp Dış Ticaret`;

  $("rfqMetin").value =
`Dear Sir / Madam,

We are Klüp Dış Ticaret Ltd. Şti., a Turkish import company with 27 years of
experience in frozen fruit, vegetables, seafood and pulses.

We are currently sourcing the product below for one of our customers and would
appreciate your best offer.

PRODUCT REQUEST
${satir("Product", urun)}${satir("Category", k.kategori)}${satir("Specification", k.aciklama)}${satir("Quantity required", k.miktar)}${satir("Packing required", k.ambalaj)}${satir("Destination", k.hedef_pazar)}${satir("Required delivery time", k.teslim_zamani)}${satir("Cold chain requirement", k.soguk_zincir)}${satir("Certification required", k.sertifika)}
PLEASE QUOTE THE FOLLOWING
- Unit price and currency (please state clearly)
- Incoterm: FOB and CIF (please state loading port / destination port)
- MOQ (minimum order quantity)
- Lead time after order confirmation
- Packing details (net weight per carton, pallet configuration, container capacity)
- Shelf life and production date policy
- Country and region of origin
- Payment terms you can accept
- Whether you are the producer or a trading company

DOCUMENTS
Please attach, if available:
- Company profile
- Product technical datasheet / specification sheet
- Quality certificates (ISO 22000, HACCP, BRC or equivalent)
- Health certificate and phytosanitary certificate samples
- Recent laboratory / microbiological analysis report

Samples may be requested before the first order.

We would be grateful for your reply within 5 business days. If this product is
outside your range, we would appreciate it if you could let us know, and we
remain interested in your other products.

Best regards,

Klüp Dış Ticaret Limited Şirketi
Frozen Fruit, Vegetables, Seafood & Pulses — Import
https://klupdisticaret.com
`;
}

function panoyaKopyala(alanId, btn) {
  const el = $(alanId);
  if (!el.value.trim()) { alert("Önce metni oluşturun."); return; }
  navigator.clipboard.writeText(el.value).then(() => {
    const eski = btn.textContent;
    btn.textContent = "✓ Kopyalandı";
    setTimeout(() => { btn.textContent = eski; }, 1600);
  }).catch(() => {
    el.select();
    alert("Otomatik kopyalanamadı — metin seçildi, Ctrl+C ile kopyalayabilirsiniz.");
  });
}

/* Onaylı ve e-postası olan firmalar için mail taslağı açar. */
function rfqMailAc() {
  const alicilar = TEDARIKCILER.filter(t => t.durum === "Onaylı" && t.email).map(t => t.email);
  if (!alicilar.length) {
    alert("Onaylı ve e-posta adresi olan tedarikçi yok.\n\nÖnce tedarikçileri onaylayın.");
    return;
  }
  if (!$("rfqMetin").value.trim()) { alert("Önce RFQ metnini oluşturun."); return; }
  if (!confirm(`${alicilar.length} onaylı firma için mail taslağı açılacak.\n\n` +
               `Alıcılar BCC'ye konur. Gönderme işlemini siz yapacaksınız.`)) return;
  const url = "mailto:?bcc=" + encodeURIComponent(alicilar.join(","))
    + "&subject=" + encodeURIComponent($("rfqKonu").value)
    + "&body=" + encodeURIComponent($("rfqMetin").value);
  if (url.length > 1900) {
    alert("Metin mail programına sığmayacak kadar uzun.\n\n" +
          "'Kopyala' ile metni alıp mail programınıza yapıştırın.\n\n" +
          "Alıcılar (BCC):\n" + alicilar.join(", "));
    return;
  }
  window.location.href = url;
}

/* ---------------- Teklif karşılaştırma ---------------- */

function kurlariYukle() {
  try {
    const k = JSON.parse(localStorage.getItem(KUR_ANAHTAR));
    if (k && k.eur && k.try) kurlar = k;
  } catch (e) {}
  $("kurEur").value = kurlar.eur;
  $("kurTry").value = kurlar.try;
}

function kurlariKaydet() {
  const eur = parseFloat($("kurEur").value), tl = parseFloat($("kurTry").value);
  if (!(eur > 0) || !(tl > 0)) { alert("Kurlar sıfırdan büyük olmalı."); return; }
  kurlar = { eur, try: tl };
  localStorage.setItem(KUR_ANAHTAR, JSON.stringify(kurlar));
  teklifTablosuCiz();
}

/* Fiyatı USD/kg cinsine çevirir. Çevrilemiyorsa null. */
function usdKg(teklif) {
  const f = parseFloat(teklif && teklif.fiyat);
  if (!Number.isFinite(f) || f <= 0) return null;
  let usd = f;
  if (teklif.para_birimi === "EUR") usd = f * kurlar.eur;
  else if (teklif.para_birimi === "TRY") usd = f / kurlar.try;
  if (teklif.birim === "ton") usd = usd / 1000;
  else if (teklif.birim === "koli") return null;   // koli ağırlığı bilinmeden çevrilemez
  return usd;
}

function teklifTablosuCiz() {
  const t = $("teklifTablo");
  const onayli = TEDARIKCILER.filter(s => s.durum === "Onaylı");
  if (!onayli.length) {
    t.innerHTML = '<tbody><tr><td class="empty">Önce tedarikçi onaylayın; teklifler burada toplanır.</td></tr></tbody>';
    return;
  }
  const bul = (id) => TEKLIFLER.find(x => x.tedarikci_id === id) || {};

  // en ucuz (USD/kg) hangisi?
  let enUcuzId = null, enUcuz = Infinity;
  onayli.forEach(s => {
    const v = usdKg(bul(s.id));
    if (v != null && v < enUcuz) { enUcuz = v; enUcuzId = s.id; }
  });

  const secenek = (secili, liste) => liste.map(o =>
    `<option${o === secili ? " selected" : ""}>${o}</option>`).join("");

  t.innerHTML = `
    <thead><tr>
      <th>Firma</th><th>Fiyat</th><th>Birim</th><th>USD/kg</th><th>Teslim</th>
      <th>MOQ</th><th>Lead time</th><th>Ambalaj</th><th>Sertifika</th>
      <th>Ödeme</th><th>Not</th><th>Karar</th>
    </tr></thead>
    <tbody>${onayli.map(s => {
      const q = bul(s.id);
      const v = usdKg(q);
      const ucuz = s.id === enUcuzId && v != null;
      return `<tr data-ted="${esc(s.id)}">
        <td class="wrap"><b>${esc(s.firma)}</b><br><small class="muted">${esc(s.ulke || "")}</small></td>
        <td><input class="text-input" style="width:100px" type="number" step="0.01"
                   data-f="fiyat" value="${q.fiyat != null ? esc(q.fiyat) : ""}">
            <select class="text-input" style="width:80px;margin-top:4px" data-f="para_birimi">
              ${secenek(q.para_birimi || "USD", ["USD", "EUR", "TRY"])}</select></td>
        <td><select class="text-input" style="width:80px" data-f="birim">
              ${secenek(q.birim || "kg", ["kg", "ton", "koli"])}</select></td>
        <td class="${ucuz ? "en-ucuz" : ""}">${v != null ? v.toFixed(3) : "—"}${ucuz ? "<br><small>en ucuz</small>" : ""}</td>
        <td><input class="text-input" style="width:90px" data-f="teslim"
                   value="${esc(q.teslim || "")}" placeholder="FOB"></td>
        <td><input class="text-input" style="width:90px" data-f="moq" value="${esc(q.moq || "")}"></td>
        <td><input class="text-input" style="width:100px" data-f="lead_time" value="${esc(q.lead_time || "")}"></td>
        <td><input class="text-input" style="width:120px" data-f="ambalaj" value="${esc(q.ambalaj || "")}"></td>
        <td><input class="text-input" style="width:120px" data-f="sertifika" value="${esc(q.sertifika || "")}"></td>
        <td><input class="text-input" style="width:110px" data-f="odeme" value="${esc(q.odeme || "")}"></td>
        <td><input class="text-input" style="width:140px" data-f="notu" value="${esc(q.notu || "")}"></td>
        <td><select class="text-input" style="width:130px" data-f="karar">
              ${secenek(q.karar || "Değerlendiriliyor",
                        ["Değerlendiriliyor", "Uygun", "Yedek", "Elendi"])}</select></td>
      </tr>`;
    }).join("")}</tbody>`;

  // her alan değiştiğinde kaydet
  t.querySelectorAll("tr[data-ted]").forEach(tr => {
    tr.querySelectorAll("[data-f]").forEach(inp => {
      inp.addEventListener("change", () => {
        const alan = inp.dataset.f;
        let deger = inp.value;
        if (alan === "fiyat") deger = deger === "" ? null : parseFloat(deger);
        teklifYaz(tr.dataset.ted, { [alan]: deger });
      });
    });
  });
}

/* ---------------- Rapor ---------------- */

function raporUret() {
  if (!SECILI) return;
  const k = SECILI;
  const onayli = TEDARIKCILER.filter(s => s.durum === "Onaylı");
  const bul = (id) => TEKLIFLER.find(x => x.tedarikci_id === id) || {};
  const cevaplayan = onayli.filter(s => {
    const q = bul(s.id);
    return q.fiyat != null || (q.notu || "").trim();
  });

  const fiyatli = onayli
    .map(s => ({ s, q: bul(s.id), usd: usdKg(bul(s.id)) }))
    .filter(x => x.usd != null)
    .sort((a, b) => a.usd - b.usd);

  const eksikler = [];
  onayli.forEach(s => {
    const q = bul(s.id);
    if (q.fiyat == null) return;                       // hiç cevap yoksa "eksik" değil
    const yok = [];
    if (!q.moq) yok.push("MOQ");
    if (!q.lead_time) yok.push("lead time");
    if (!q.ambalaj) yok.push("ambalaj");
    if (!q.sertifika) yok.push("sertifika");
    if (!q.odeme) yok.push("ödeme şartı");
    if (!q.teslim) yok.push("teslim şekli");
    if (yok.length) eksikler.push(`- ${s.firma}: ${yok.join(", ")} eksik`);
  });

  const ilk3 = fiyatli.slice(0, 3).map((x, i) =>
    `${i + 1}. ${x.s.firma} (${x.s.ulke || "?"}) — ${x.q.fiyat} ${x.q.para_birimi}/${x.q.birim}` +
    ` ≈ ${x.usd.toFixed(3)} USD/kg` +
    `${x.q.teslim ? " · " + x.q.teslim : ""}` +
    `${x.q.moq ? " · MOQ " + x.q.moq : ""}` +
    `${x.q.lead_time ? " · " + x.q.lead_time : ""}`
  ).join("\n") || "Henüz fiyat girilmedi.";

  const aralik = fiyatli.length
    ? `${fiyatli[0].usd.toFixed(3)} – ${fiyatli[fiyatli.length - 1].usd.toFixed(3)} USD/kg`
    : "—";

  $("raporMetin").value =
`ÜRÜN ARAŞTIRMA RAPORU
${k.lead_ref ? "Lead: " + k.lead_ref + "\n" : ""}Tarih: ${new Date().toLocaleDateString("tr-TR")}

ARAŞTIRILAN ÜRÜN
${k.urun_ad}${k.urun_ad_en ? " (" + k.urun_ad_en + ")" : ""}
${k.aciklama || "—"}
Talep: ${k.miktar || "—"} · Ambalaj: ${k.ambalaj || "—"}
Hedef pazar: ${k.hedef_pazar || "—"}

ULAŞILAN FİRMALAR
Araştırılan / eklenen firma: ${TEDARIKCILER.length}
Onaylanıp RFQ gönderilen: ${onayli.length}
Cevap veren: ${cevaplayan.length}

EN UYGUN 3 TEKLİF
${ilk3}

FİYAT ARALIĞI
${aralik}
(EUR→USD ${kurlar.eur} · USD→TRY ${kurlar.try} kuruyla hesaplandı)

EKSİK BİLGİLER
${eksikler.length ? eksikler.join("\n") : "Belirgin eksik yok."}

RİSK / DEĞERLENDİRME NOTU
${k.admin_notu || "—"}
En düşük fiyat tek başına belirleyici değildir; sertifika, MOQ, lead time ve
ambalaj uygunluğu birlikte değerlendirilmelidir.

ÖNERİLEN SONRAKİ ADIM
- Uygun bulunan firmalardan numune talep edilmesi
- Sertifika ve analiz raporlarının doğrulanması
- Nihai fiyat ve ödeme şartlarının görüşülmesi
`;
}

/* ---------------- Lead'den kart açma ---------------- */

async function leadleriAc() {
  $("leadOverlay").hidden = false;
  const t = $("leadTablo");
  t.innerHTML = '<tbody><tr><td class="empty">Yükleniyor…</td></tr></tbody>';
  const { data, error } = await sb.from("leads")
    .select("id, ref_no, created_at, company, contact, group_type, products, tonnage, timing")
    .order("created_at", { ascending: false }).limit(100);
  if (error) {
    t.innerHTML = `<tbody><tr><td class="empty">Lead'ler okunamadı: ${esc(error.message)}</td></tr></tbody>`;
    return;
  }
  LEADLER = data || [];
  if (!LEADLER.length) {
    t.innerHTML = '<tbody><tr><td class="empty">Kayıtlı lead yok.</td></tr></tbody>';
    return;
  }
  t.innerHTML = `
    <thead><tr><th>Ref</th><th>Firma</th><th>Grup</th><th>Ürünler</th><th>Tonaj</th><th></th></tr></thead>
    <tbody>${LEADLER.map(l => `
      <tr>
        <td>${esc(l.ref_no || "—")}</td>
        <td class="wrap">${esc(l.company || l.contact || "—")}</td>
        <td>${esc(l.group_type || "—")}</td>
        <td class="wrap">${esc((l.products || []).join(", ") || "—")}</td>
        <td>${esc(l.tonnage || "—")}</td>
        <td><button class="btn btn--sm" data-lead="${esc(l.id)}">Kart aç</button></td>
      </tr>`).join("")}</tbody>`;
  t.querySelectorAll("[data-lead]").forEach(b =>
    b.addEventListener("click", () => leaddenKartAc(b.dataset.lead)));
}

async function leaddenKartAc(leadId) {
  const l = LEADLER.find(x => String(x.id) === String(leadId));
  if (!l) return;
  const urun = (l.products || [])[0] || l.group_type || "Yeni ürün";
  await kartOlustur({
    lead_id: String(l.id),
    lead_ref: l.ref_no || null,
    urun_ad: urun,
    kategori: ["Meyve", "Sebze", "Deniz ürünleri", "Bakliyat"].includes(l.group_type)
      ? l.group_type : "Diğer",
    miktar: l.tonnage || "",
    teslim_zamani: l.timing || "",
    aciklama: (l.products || []).length > 1
      ? "Lead'de belirtilen diğer ürünler: " + (l.products || []).slice(1).join(", ") : "",
    durum: "Yeni",
  });
  $("leadOverlay").hidden = true;
}

/* ---------------- Başlangıç ---------------- */

$("f_durum").innerHTML = DURUMLAR.map(d => `<option>${d}</option>`).join("");

$("loginBtn").addEventListener("click", girisYap);
$("pw").addEventListener("keydown", e => { if (e.key === "Enter") girisYap(); });
$("logoutBtn").addEventListener("click", cikisYap);

$("yeniKartBtn").addEventListener("click", async () => {
  const ad = prompt("Ürün adı:");
  if (ad && ad.trim()) await kartOlustur({ urun_ad: ad.trim(), durum: "Yeni" });
});
$("leaddenBtn").addEventListener("click", leadleriAc);
$("leadKapat").addEventListener("click", () => { $("leadOverlay").hidden = true; });

$("kartKaydet").addEventListener("click", kartKaydet);
$("kartSil").addEventListener("click", kartSil);
$("tedEkle").addEventListener("click", tedarikciEkle);

$("rfqUret").addEventListener("click", rfqUret);
$("rfqKopyala").addEventListener("click", e => panoyaKopyala("rfqMetin", e.currentTarget));
$("rfqMail").addEventListener("click", rfqMailAc);

$("kurKaydet").addEventListener("click", kurlariKaydet);
$("raporUret").addEventListener("click", raporUret);
$("raporKopyala").addEventListener("click", e => panoyaKopyala("raporMetin", e.currentTarget));

// Zaten giriş yapılmışsa doğrudan panele geç
(async () => {
  if (!sb) return;
  try {
    const { data } = await sb.auth.getSession();
    if (data && data.session) paneliAc();
  } catch (e) {}
})();
