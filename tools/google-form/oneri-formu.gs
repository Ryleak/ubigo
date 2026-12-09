/**
 * Ubigo öneri formunu kurar. Bu dosya üretilmiştir; elle düzenleme.
 * Kaynak: pipeline/src/oneri/form-spec.ts  ·  Üretmek için: pnpm oneri:form-script
 *
 * Kullanım:
 *  1. https://script.google.com adresinde "Yeni proje" aç.
 *  2. Bu dosyanın tamamını Code.gs içine yapıştır, kaydet.
 *  3. Üstteki işlev listesinden "kur" seçip Çalıştır'a bas; izin iste derse onayla.
 *  4. Bittiğinde Görünüm > Günlükler'de çıkan JSON bloğunu kopyalayıp geliştiriciye ilet.
 *
 * Script yalnız yeni bir form ve yanıt tablosu oluşturur; başka dosyana dokunmaz.
 */
function kur() {
  var form = FormApp.create("Ubigo Ankara: öneri ve bildirim");
  form.setDescription("Ankara için mekan, etkinlik, rota ya da günübirlik gezi öner; yanlış bilgiyi bildir. Her öneri yayından önce elle kontrol edilir. Ad, telefon gibi kişisel bilgi yazma; başka sitelerdeki yorumları kopyalama.");
  form.setConfirmationMessage("Teşekkürler, önerin bize ulaştı. Kontrol edildikten sonra uygun bulunursa sitede yer alacak.");
  form.setCollectEmail(false);
  form.setAllowResponseEdits(false);
  form.setLimitOneResponsePerUser(false);
  form.setShowLinkToRespondAgain(true);
  form.setProgressBar(true);

  var breaks = {};
  var order = [];
  var navChoices = [];
  var reportItem = null;
  var typeItem = null;

  order.push("baslangic");
  var q1 = form.addMultipleChoiceItem().setTitle("Ne göndermek istiyorsun?").setRequired(true);
  navChoices.push({ item: q1, choices: [{"label":"Mekan: yemek, kahve, gece hayatı, aktivite ya da gezilecek yer","goTo":"mekan"},{"label":"Etkinlik: konser, tiyatro, sergi, atölye…","goTo":"etkinlik"},{"label":"Hazır rota: birkaç duraklı gezi planı","goTo":"rota"},{"label":"Günübirlik gezi: Ankara dışında bir gün","goTo":"gunubirlik"},{"label":"Hata bildirimi: yanlış bilgi, kapanma ya da kaldırma talebi","goTo":"bildirim"}] });
  typeItem = q1;
  breaks["mekan"] = form.addPageBreakItem().setTitle("Mekan");
  order.push("mekan");
  var q2 = form.addTextItem().setTitle("Mekanın adı").setRequired(true);
  q2.setValidation(FormApp.createTextValidation().setHelpText("En fazla 140 karakter.").requireTextLengthLessThanOrEqualTo(140).build());
  var q3 = form.addMultipleChoiceItem().setTitle("Kategori").setRequired(true);
  navChoices.push({ item: q3, choices: [{"label":"Yemek","goTo":"mekan-yemek"},{"label":"Kahve ve tatlı","goTo":"mekan-kahve"},{"label":"Gece hayatı","goTo":"mekan-gece-hayati"},{"label":"Aktivite","goTo":"mekan-aktivite"},{"label":"Gezilecek yer","goTo":"mekan-gezilecek"}] });
  breaks["mekan-yemek"] = form.addPageBreakItem().setTitle("Yemek: türü");
  order.push("mekan-yemek");
  var q4 = form.addCheckboxItem().setTitle("Yemek türü").setHelpText("Uyanların hepsini seç. Listede yoksa Diğer’e yaz.").setRequired(true).setChoiceValues(["Kahvaltı","Pide","Lahmacun","Kebap","Ev Yemeği","Döner","Sokak Lezzeti","Gece Açık","Balık","Tatlı","Bistro","Uzak Doğu","Manzaralı","Esnaf Lokantası","Aspava","Türk Mutfağı","Fine Dining","Mantı","Dünya Mutfağı","Pizza","İtalyan","Burger","Sushi","Ramen","Gözleme","Pastane","Ocakbaşı","İskender","Ankara Klasiği","Ankara Tava"]);
  q4.showOtherOption(true);
  breaks["mekan-kahve"] = form.addPageBreakItem().setTitle("Kahve ve tatlı: türü");
  order.push("mekan-kahve");
  var q5 = form.addCheckboxItem().setTitle("Kahve ve tatlı türü").setHelpText("Uyanların hepsini seç. Listede yoksa Diğer’e yaz.").setRequired(true).setChoiceValues(["3. Dalga Kahve","Çalışma Kafesi","Türk Kahvesi","Çay Bahçesi","Bahçeli Kafe","Kitap Kafe","Manzaralı Kafe","Tatlı","Pastane","Plak Kafe"]);
  q5.showOtherOption(true);
  breaks["mekan-gece-hayati"] = form.addPageBreakItem().setTitle("Gece hayatı: türü");
  order.push("mekan-gece-hayati");
  var q6 = form.addCheckboxItem().setTitle("Gece hayatı türü").setHelpText("Uyanların hepsini seç. Listede yoksa Diğer’e yaz.").setRequired(true).setChoiceValues(["Canlı Müzik","Dans Gecesi","Kokteyl Bar","Pub & Bira","Konser Salonu","Bar","Club","Elektronik Müzik","Salsa & Bachata","Bistro","Meyhane","Meze","Alternatif","Dans","Dans Kursu","Caz Bar","Fine Dining","Lounge","Şarap Evi","Peynir Tabağı"]);
  q6.showOtherOption(true);
  breaks["mekan-aktivite"] = form.addPageBreakItem().setTitle("Aktivite: türü");
  order.push("mekan-aktivite");
  var q7 = form.addCheckboxItem().setTitle("Aktivite türü").setHelpText("Uyanların hepsini seç. Listede yoksa Diğer’e yaz.").setRequired(true).setChoiceValues(["Grup Oyunu","Kutu Oyunu","Arcade","Spor","Laser Tag","Kafe","FRP","Kaçış Odası","Bowling","Bilardo","Karting","Adrenalin","Tırmanış","Buz Pateni","Seramik Atölyesi","Sanat Atölyesi","Bisiklet","Kano","Doğa","VR","Paintball","Açık Hava"]);
  q7.showOtherOption(true);
  breaks["mekan-gezilecek"] = form.addPageBreakItem().setTitle("Gezilecek yer: türü");
  order.push("mekan-gezilecek");
  var q8 = form.addCheckboxItem().setTitle("Gezilecek yer türü").setHelpText("Uyanların hepsini seç. Listede yoksa Diğer’e yaz.").setRequired(true).setChoiceValues(["Müze","Tarihi Yapı","Park","Gün Batımı","Anıt","Arkeoloji","Sergi","Konser","Sanat Galerisi","UNESCO Mirası","Antika Pazarı","Bit Pazarı","Piknik","Manzara","Buluşma Noktası","Antik Kalıntı"]);
  q8.showOtherOption(true);
  breaks["mekan-ayrinti"] = form.addPageBreakItem().setTitle("Mekan ayrıntıları").setHelpText("Bildiğin kadarını doldur; boş bıraktıklarını biz tamamlarız.");
  order.push("mekan-ayrinti");
  var q9 = form.addListItem().setTitle("Mekanın semti").setRequired(true).setChoiceValues(["Ayrancı","Tunalı / Kavaklıdere","Tunus / Bestekar","Bahçelievler","Kızılay","Gaziosmanpaşa / Filistin","Balgat","Dikmen","Oran","Ulus","Hamamönü","Çayyolu / Ümitköy","Beysukent","Bilkent","İncek","Gölbaşı","Batıkent","Etimesgut","Listede yok"]);
  var q10 = form.addTextItem().setTitle("Mekanın adresi").setRequired(false);
  q10.setValidation(FormApp.createTextValidation().setHelpText("En fazla 220 karakter.").requireTextLengthLessThanOrEqualTo(220).build());
  var q11 = form.addTextItem().setTitle("Mekanın Google Haritalar bağlantısı").setHelpText("Google Haritalar’da yeri açıp Paylaş > Bağlantıyı kopyala ile aldığın bağlantı. Konumu bununla buluyoruz.").setRequired(true);
  q11.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  var q12 = form.addMultipleChoiceItem().setTitle("Fiyat seviyesi").setRequired(true);
  q12.setChoiceValues(["₺ Uygun","₺₺ Orta","₺₺₺ Pahalı","₺₺₺₺ Çok pahalı"]);
  var q13 = form.addTextItem().setTitle("Çalışma saatleri").setHelpText("Örnek: Her gün 09:00–23:00, Pazartesi kapalı").setRequired(false);
  q13.setValidation(FormApp.createTextValidation().setHelpText("En fazla 180 karakter.").requireTextLengthLessThanOrEqualTo(180).build());
  var q14 = form.addParagraphTextItem().setTitle("Mekanı kısaca anlat").setHelpText("Neyi meşhur, neden gidilmeli? En fazla 240 karakter.").setRequired(true);
  q14.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 240 karakter.").requireTextLengthLessThanOrEqualTo(240).build());
  var q15 = form.addCheckboxItem().setTitle("Ortam ve olanaklar").setRequired(false).setChoiceValues(["Buluşma için uygun","Romantik","Arkadaş grubuyla","Aile ve çocuk dostu","Misafir götürmelik","Tek başına gidilir","Yağmurlu günde iyi","Ekonomik","Gece geç saate kadar açık","Sessiz ve çalışmaya uygun","Bahçe veya teras","Manzaralı","Canlı müzik","Dans","Alkol servisi var","Alkolsüz","Otopark var","Evcil hayvan kabul ediliyor","Wi-Fi var"]);
  var q16 = form.addTextItem().setTitle("Mekanın web sitesi").setRequired(false);
  q16.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  var q17 = form.addTextItem().setTitle("Mekanın Instagram bağlantısı").setRequired(false);
  q17.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  var q18 = form.addTextItem().setTitle("Menü bağlantısı").setRequired(false);
  q18.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  var q19 = form.addParagraphTextItem().setTitle("Eklemek istediğin bir ipucu").setHelpText("Örnek: Hafta sonu kalabalık, rezervasyon iyi olur.").setRequired(false);
  q19.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 260 karakter.").requireTextLengthLessThanOrEqualTo(260).build());
  breaks["etkinlik"] = form.addPageBreakItem().setTitle("Etkinlik").setHelpText("Bildiğin kadarını doldur; boş bıraktıklarını biz tamamlarız.");
  order.push("etkinlik");
  var q20 = form.addTextItem().setTitle("Etkinliğin adı").setRequired(true);
  q20.setValidation(FormApp.createTextValidation().setHelpText("En fazla 140 karakter.").requireTextLengthLessThanOrEqualTo(140).build());
  var q21 = form.addListItem().setTitle("Etkinlik türü").setRequired(true).setChoiceValues(["Konser","Tiyatro","Opera ve bale","Klasik müzik","Stand-up","Festival","Sergi","Atölye","Dans gecesi","Söyleşi","Spor","Çocuk"]);
  var q22 = form.addDateItem().setTitle("Etkinlik tarihi").setRequired(true);
  var q23 = form.addTimeItem().setTitle("Başlangıç saati").setRequired(true);
  var q24 = form.addTimeItem().setTitle("Bitiş saati").setRequired(false);
  var q25 = form.addParagraphTextItem().setTitle("Başka seanslar").setHelpText("Her satıra bir seans yaz. Örnek: 21.12.2026 20:00").setRequired(false);
  q25.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 600 karakter.").requireTextLengthLessThanOrEqualTo(600).build());
  var q26 = form.addTextItem().setTitle("Etkinliğin yapılacağı yer").setRequired(true);
  q26.setValidation(FormApp.createTextValidation().setHelpText("En fazla 120 karakter.").requireTextLengthLessThanOrEqualTo(120).build());
  var q27 = form.addListItem().setTitle("Etkinliğin semti").setRequired(false).setChoiceValues(["Ayrancı","Tunalı / Kavaklıdere","Tunus / Bestekar","Bahçelievler","Kızılay","Gaziosmanpaşa / Filistin","Balgat","Dikmen","Oran","Ulus","Hamamönü","Çayyolu / Ümitköy","Beysukent","Bilkent","İncek","Gölbaşı","Batıkent","Etimesgut","Listede yok"]);
  var q28 = form.addTextItem().setTitle("Etkinlik yerinin Google Haritalar bağlantısı").setHelpText("Google Haritalar’da yeri açıp Paylaş > Bağlantıyı kopyala ile aldığın bağlantı. Konumu bununla buluyoruz.").setRequired(false);
  q28.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  var q29 = form.addMultipleChoiceItem().setTitle("Etkinlik ücretsiz mi?").setRequired(true);
  q29.setChoiceValues(["Evet","Hayır"]);
  var q30 = form.addTextItem().setTitle("En düşük bilet fiyatı (₺)").setRequired(false);
  q30.setValidation(FormApp.createTextValidation().setHelpText("0 ile 100000 arasında bir sayı yaz.").requireNumberBetween(0, 100000).build());
  var q31 = form.addTextItem().setTitle("En yüksek bilet fiyatı (₺)").setRequired(false);
  q31.setValidation(FormApp.createTextValidation().setHelpText("0 ile 100000 arasında bir sayı yaz.").requireNumberBetween(0, 100000).build());
  var q32 = form.addTextItem().setTitle("Bilet ya da resmi duyuru bağlantısı").setRequired(true);
  q32.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  var q33 = form.addTextItem().setTitle("Bilet satıcısı").setHelpText("Örnek: Biletix, Passo, Mobilet, kapıda").setRequired(false);
  q33.setValidation(FormApp.createTextValidation().setHelpText("En fazla 40 karakter.").requireTextLengthLessThanOrEqualTo(40).build());
  var q34 = form.addParagraphTextItem().setTitle("Etkinliği kısaca anlat").setRequired(false);
  q34.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 260 karakter.").requireTextLengthLessThanOrEqualTo(260).build());
  breaks["rota"] = form.addPageBreakItem().setTitle("Hazır rota").setHelpText("Bildiğin kadarını doldur; boş bıraktıklarını biz tamamlarız.");
  order.push("rota");
  var q35 = form.addTextItem().setTitle("Rotanın adı").setRequired(true);
  q35.setValidation(FormApp.createTextValidation().setHelpText("En fazla 140 karakter.").requireTextLengthLessThanOrEqualTo(140).build());
  var q36 = form.addTextItem().setTitle("Rotayı tek cümleyle anlat").setRequired(true);
  q36.setValidation(FormApp.createTextValidation().setHelpText("En fazla 200 karakter.").requireTextLengthLessThanOrEqualTo(200).build());
  var q37 = form.addListItem().setTitle("Rotanın teması").setRequired(true).setChoiceValues(["Tarih","Cumhuriyet","Müze","Lezzet","Doğa","Akşam","Günübirlik"]);
  var q38 = form.addMultipleChoiceItem().setTitle("Nasıl gezilir?").setRequired(true);
  q38.setChoiceValues(["Yürüyerek","Toplu taşımayla","Araçla"]);
  var q39 = form.addTextItem().setTitle("Toplam süre (saat)").setRequired(true);
  q39.setValidation(FormApp.createTextValidation().setHelpText("1 ile 16 arasında bir sayı yaz.").requireNumberBetween(1, 16).build());
  var q40 = form.addTextItem().setTitle("En iyi zaman").setHelpText("Örnek: Hafta sonu sabah, gün batımına doğru").setRequired(true);
  q40.setValidation(FormApp.createTextValidation().setHelpText("En fazla 80 karakter.").requireTextLengthLessThanOrEqualTo(80).build());
  var q41 = form.addMultipleChoiceItem().setTitle("Şehir dışından gelen misafire uygun mu?").setRequired(false);
  q41.setChoiceValues(["Evet","Hayır"]);
  var q42 = form.addParagraphTextItem().setTitle("Duraklar").setHelpText("Her satıra bir durak, sırasıyla. Biçim: Durak adı | Google Haritalar bağlantısı | kaç dakika kalınır | ipucu. Örnek: Anıtkabir | https://maps.app.goo.gl/… | 90 | Sabah erken git").setRequired(true);
  q42.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 4000 karakter.").requireTextLengthLessThanOrEqualTo(4000).build());
  breaks["gunubirlik"] = form.addPageBreakItem().setTitle("Günübirlik gezi").setHelpText("Bildiğin kadarını doldur; boş bıraktıklarını biz tamamlarız.");
  order.push("gunubirlik");
  var q43 = form.addTextItem().setTitle("Gidilecek yer").setRequired(true);
  q43.setValidation(FormApp.createTextValidation().setHelpText("En fazla 140 karakter.").requireTextLengthLessThanOrEqualTo(140).build());
  var q44 = form.addTextItem().setTitle("İl ve ilçe").setHelpText("Örnek: Ankara, Kızılcahamam").setRequired(true);
  q44.setValidation(FormApp.createTextValidation().setHelpText("En fazla 80 karakter.").requireTextLengthLessThanOrEqualTo(80).build());
  var q45 = form.addParagraphTextItem().setTitle("Gezini kısaca anlat").setRequired(true);
  q45.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 260 karakter.").requireTextLengthLessThanOrEqualTo(260).build());
  var q46 = form.addTextItem().setTitle("Yerin Google Haritalar bağlantısı").setHelpText("Google Haritalar’da yeri açıp Paylaş > Bağlantıyı kopyala ile aldığın bağlantı. Konumu bununla buluyoruz.").setRequired(true);
  q46.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  var q47 = form.addTextItem().setTitle("Ankara merkezden uzaklık (km)").setRequired(true);
  q47.setValidation(FormApp.createTextValidation().setHelpText("10 ile 350 arasında bir sayı yaz.").requireNumberBetween(10, 350).build());
  var q48 = form.addTextItem().setTitle("Araçla kaç dakika?").setRequired(true);
  q48.setValidation(FormApp.createTextValidation().setHelpText("15 ile 300 arasında bir sayı yaz.").requireNumberBetween(15, 300).build());
  var q49 = form.addCheckboxItem().setTitle("En iyi mevsim").setRequired(true).setChoiceValues(["İlkbahar","Yaz","Sonbahar","Kış"]);
  var q50 = form.addParagraphTextItem().setTitle("Ne yenir?").setHelpText("Her satıra bir şey yaz.").setRequired(true);
  q50.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 600 karakter.").requireTextLengthLessThanOrEqualTo(600).build());
  var q51 = form.addParagraphTextItem().setTitle("Ne yapılır?").setHelpText("Her satıra bir şey yaz.").setRequired(true);
  q51.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 900 karakter.").requireTextLengthLessThanOrEqualTo(900).build());
  var q52 = form.addTextItem().setTitle("Yürüyüş parkuru bağlantısı").setHelpText("Komoot, Wikiloc ya da AllTrails").setRequired(false);
  q52.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  var q53 = form.addTextItem().setTitle("Toplu taşıma bağlantısı").setHelpText("Rome2Rio").setRequired(false);
  q53.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());
  breaks["bildirim"] = form.addPageBreakItem().setTitle("Hata bildirimi");
  order.push("bildirim");
  var q54 = form.addMultipleChoiceItem().setTitle("Ne bildirmek istiyorsun?").setRequired(true);
  q54.setChoiceValues(["Bilgi yanlış veya eksik","Kapandı ya da taşındı","Etkinlik iptal oldu veya ertelendi","Kaldırılmasını istiyorum (işletme sahibiyim)","Diğer"]);
  var q55 = form.addTextItem().setTitle("İlgili sayfa ya da yerin adı").setRequired(true);
  q55.setValidation(FormApp.createTextValidation().setHelpText("En fazla 300 karakter.").requireTextLengthLessThanOrEqualTo(300).build());
  reportItem = q55;
  var q56 = form.addParagraphTextItem().setTitle("Ne yanlış, doğrusu ne?").setRequired(true);
  q56.setValidation(FormApp.createParagraphTextValidation().setHelpText("En fazla 1000 karakter.").requireTextLengthLessThanOrEqualTo(1000).build());

  // Seçime göre bölüme atlama
  navChoices.forEach(function (nav) {
    nav.item.setChoices(
      nav.choices.map(function (c) {
        return c.goTo ? nav.item.createChoice(c.label, breaks[c.goTo]) : nav.item.createChoice(c.label);
      }),
    );
  });

  // Bölüm sonu: bir sonraki sayfa sonu öğesi, önceki bölümün nereye gideceğini belirler
  var nextMap = {"baslangic":"SUBMIT","mekan":"SUBMIT","mekan-yemek":"mekan-ayrinti","mekan-kahve":"mekan-ayrinti","mekan-gece-hayati":"mekan-ayrinti","mekan-aktivite":"mekan-ayrinti","mekan-gezilecek":"mekan-ayrinti","mekan-ayrinti":"SUBMIT","etkinlik":"SUBMIT","rota":"SUBMIT","gunubirlik":"SUBMIT","bildirim":"SUBMIT"};
  for (var i = 0; i < order.length - 1; i++) {
    var following = breaks[order[i + 1]];
    var target = nextMap[order[i]];
    if (target === 'SUBMIT') {
      following.setGoToPage(FormApp.PageNavigationType.SUBMIT);
    } else {
      following.setGoToPage(breaks[target]);
    }
  }

  var sheet = SpreadsheetApp.create("Ubigo Ankara: öneri ve bildirim — yanıtlar");
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  // Hata bildirimi için ön doldurulmuş bağlantı şablonu
  var response = form.createResponse();
  response.withItemResponse(typeItem.createResponse("Hata bildirimi: yanlış bilgi, kapanma ya da kaldırma talebi"));
  response.withItemResponse(reportItem.createResponse("UBIGO_SAYFA"));
  var prefilled = response.toPrefilledUrl();

  var result = {
    oneriFormu: {
      url: form.getPublishedUrl(),
      bildirimSablonu: prefilled,
    },
    duzenleme: form.getEditUrl(),
    yanitTablosu: sheet.getUrl(),
  };
  Logger.log(JSON.stringify(result, null, 2));
}
