/**
 * Öneri formunun tek doğruluk kaynağı.
 *
 * Google Form'u kuran Apps Script (`tools/google-form/oneri-formu.gs`) ve yanıtları
 * kayda çeviren içe aktarıcı (`import.ts`) bu tanımı kullanır. Soru başlıkları
 * Google E-Tablolar'da sütun adı olur; başlık değişirse script yeniden üretilmeli
 * ve form yeniden kurulmalıdır.
 *
 * Seçenekler koddan değil veriden gelir: semtler `data/{city}/neighborhoods.json`,
 * alt türler mevcut küratörlü mekanlardan (`data/{city}/curated/places.json`).
 */
import type { CategoryId, EventType, MoodTag } from '../schemas/index.js';

export type SectionId =
  | 'baslangic'
  | 'mekan'
  | 'mekan-yemek'
  | 'mekan-kahve'
  | 'mekan-gece-hayati'
  | 'mekan-aktivite'
  | 'mekan-gezilecek'
  | 'mekan-ayrinti'
  | 'etkinlik'
  | 'rota'
  | 'gunubirlik'
  | 'bildirim';

export type QuestionType =
  'text' | 'url' | 'paragraph' | 'choice' | 'checkbox' | 'dropdown' | 'date' | 'time' | 'number';

export interface FormChoice {
  label: string;
  value: string;
  /** Yalnız `choice` sorularında: seçilince gidilecek bölüm. */
  goTo?: SectionId;
}

export interface FormQuestion {
  key: string;
  title: string;
  help?: string;
  type: QuestionType;
  required?: boolean;
  choices?: FormChoice[];
  /** `checkbox`/`choice` için "Diğer" serbest metin seçeneği. */
  allowOther?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
}

export interface FormSection {
  id: SectionId;
  title: string;
  description?: string;
  questions: FormQuestion[];
  /** Bölüm bitince gidilecek yer. */
  next: SectionId | 'SUBMIT';
}

export interface FormSpec {
  title: string;
  description: string;
  confirmation: string;
  sections: FormSection[];
}

export interface NeighborhoodOption {
  slug: string;
  name: string;
  district: string;
}

export const SUBMISSION_TYPES = ['mekan', 'etkinlik', 'rota', 'gunubirlik', 'bildirim'] as const;
export type SubmissionType = (typeof SUBMISSION_TYPES)[number];

export const PLACE_CATEGORIES: readonly {
  id: Extract<CategoryId, 'yemek' | 'kahve' | 'gece-hayati' | 'aktivite' | 'gezilecek'>;
  label: string;
  kind: 'place' | 'activity' | 'sight';
  section: SectionId;
}[] = [
  { id: 'yemek', label: 'Yemek', kind: 'place', section: 'mekan-yemek' },
  { id: 'kahve', label: 'Kahve ve tatlı', kind: 'place', section: 'mekan-kahve' },
  { id: 'gece-hayati', label: 'Gece hayatı', kind: 'place', section: 'mekan-gece-hayati' },
  { id: 'aktivite', label: 'Aktivite', kind: 'activity', section: 'mekan-aktivite' },
  { id: 'gezilecek', label: 'Gezilecek yer', kind: 'sight', section: 'mekan-gezilecek' },
];

export const EVENT_TYPE_CHOICES: readonly { value: EventType; label: string }[] = [
  { value: 'konser', label: 'Konser' },
  { value: 'tiyatro', label: 'Tiyatro' },
  { value: 'opera-bale', label: 'Opera ve bale' },
  { value: 'klasik-muzik', label: 'Klasik müzik' },
  { value: 'stand-up', label: 'Stand-up' },
  { value: 'festival', label: 'Festival' },
  { value: 'sergi', label: 'Sergi' },
  { value: 'atolye', label: 'Atölye' },
  { value: 'dans-gecesi', label: 'Dans gecesi' },
  { value: 'soylesi', label: 'Söyleşi' },
  { value: 'spor', label: 'Spor' },
  { value: 'cocuk', label: 'Çocuk' },
];

export const ROUTE_THEME_CHOICES = [
  { value: 'tarih', label: 'Tarih' },
  { value: 'cumhuriyet', label: 'Cumhuriyet' },
  { value: 'muze', label: 'Müze' },
  { value: 'lezzet', label: 'Lezzet' },
  { value: 'doga', label: 'Doğa' },
  { value: 'aksam', label: 'Akşam' },
  { value: 'gunubirlik', label: 'Günübirlik' },
] as const;

export const TRAVEL_MODE_CHOICES = [
  { value: 'walking', label: 'Yürüyerek' },
  { value: 'transit', label: 'Toplu taşımayla' },
  { value: 'driving', label: 'Araçla' },
] as const;

export const SEASON_CHOICES = [
  { value: 'ilkbahar', label: 'İlkbahar' },
  { value: 'yaz', label: 'Yaz' },
  { value: 'sonbahar', label: 'Sonbahar' },
  { value: 'kis', label: 'Kış' },
] as const;

export const PRICE_CHOICES = [
  { value: '1', label: '₺ Uygun' },
  { value: '2', label: '₺₺ Orta' },
  { value: '3', label: '₺₺₺ Pahalı' },
  { value: '4', label: '₺₺₺₺ Çok pahalı' },
] as const;

/** Ortam etiketleri; bir kısmı `features` alanını da doldurur. */
export const MOOD_CHOICES: readonly { value: MoodTag | 'wifi'; label: string }[] = [
  { value: 'date-uygun', label: 'Buluşma için uygun' },
  { value: 'romantik', label: 'Romantik' },
  { value: 'grup-uygun', label: 'Arkadaş grubuyla' },
  { value: 'aile-dostu', label: 'Aile ve çocuk dostu' },
  { value: 'misafir-icin', label: 'Misafir götürmelik' },
  { value: 'tek-basina', label: 'Tek başına gidilir' },
  { value: 'yagmurlu-gun', label: 'Yağmurlu günde iyi' },
  { value: 'ekonomik', label: 'Ekonomik' },
  { value: 'gece-acik', label: 'Gece geç saate kadar açık' },
  { value: 'sessiz-calisma', label: 'Sessiz ve çalışmaya uygun' },
  { value: 'bahce-teras', label: 'Bahçe veya teras' },
  { value: 'manzarali', label: 'Manzaralı' },
  { value: 'canli-muzik', label: 'Canlı müzik' },
  { value: 'dans', label: 'Dans' },
  { value: 'alkollu', label: 'Alkol servisi var' },
  { value: 'alkolsuz', label: 'Alkolsüz' },
  { value: 'otopark', label: 'Otopark var' },
  { value: 'evcil-hayvan', label: 'Evcil hayvan kabul ediliyor' },
  { value: 'wifi', label: 'Wi-Fi var' },
];

export const REPORT_CHOICES = [
  { value: 'yanlis-bilgi', label: 'Bilgi yanlış veya eksik' },
  { value: 'kapandi', label: 'Kapandı ya da taşındı' },
  { value: 'iptal', label: 'Etkinlik iptal oldu veya ertelendi' },
  { value: 'kaldirma', label: 'Kaldırılmasını istiyorum (işletme sahibiyim)' },
  { value: 'diger', label: 'Diğer' },
] as const;

export const OTHER_NEIGHBORHOOD = { value: 'diger', label: 'Listede yok' } as const;
export const YES_NO = [
  { value: 'evet', label: 'Evet' },
  { value: 'hayir', label: 'Hayır' },
] as const;

/** Soru anahtarları: içe aktarıcı bunlarla okur. */
export const Q = {
  tur: 'tur',
  mekanAd: 'mekan.ad',
  mekanKategori: 'mekan.kategori',
  mekanTur: (cat: string) => `mekan.tur.${cat}`,
  mekanSemt: 'mekan.semt',
  mekanAdres: 'mekan.adres',
  mekanHarita: 'mekan.harita',
  mekanFiyat: 'mekan.fiyat',
  mekanSaat: 'mekan.saat',
  mekanAciklama: 'mekan.aciklama',
  mekanOrtam: 'mekan.ortam',
  mekanWeb: 'mekan.web',
  mekanInstagram: 'mekan.instagram',
  mekanMenu: 'mekan.menu',
  mekanNot: 'mekan.not',
  etkAd: 'etkinlik.ad',
  etkTur: 'etkinlik.tur',
  etkTarih: 'etkinlik.tarih',
  etkSaat: 'etkinlik.saat',
  etkBitis: 'etkinlik.bitis',
  etkSeanslar: 'etkinlik.seanslar',
  etkMekan: 'etkinlik.mekan',
  etkSemt: 'etkinlik.semt',
  etkHarita: 'etkinlik.harita',
  etkUcretsiz: 'etkinlik.ucretsiz',
  etkFiyatMin: 'etkinlik.fiyatMin',
  etkFiyatMax: 'etkinlik.fiyatMax',
  etkBilet: 'etkinlik.bilet',
  etkSatici: 'etkinlik.satici',
  etkAciklama: 'etkinlik.aciklama',
  rotaAd: 'rota.ad',
  rotaAciklama: 'rota.aciklama',
  rotaTema: 'rota.tema',
  rotaUlasim: 'rota.ulasim',
  rotaSure: 'rota.sure',
  rotaZaman: 'rota.zaman',
  rotaMisafir: 'rota.misafir',
  rotaDuraklar: 'rota.duraklar',
  gbAd: 'gunubirlik.ad',
  gbBolge: 'gunubirlik.bolge',
  gbAciklama: 'gunubirlik.aciklama',
  gbHarita: 'gunubirlik.harita',
  gbKm: 'gunubirlik.km',
  gbDakika: 'gunubirlik.dakika',
  gbMevsim: 'gunubirlik.mevsim',
  gbYemek: 'gunubirlik.yemek',
  gbYapilacak: 'gunubirlik.yapilacak',
  gbParkur: 'gunubirlik.parkur',
  gbUlasim: 'gunubirlik.ulasim',
  bilTur: 'bildirim.tur',
  bilSayfa: 'bildirim.sayfa',
  bilAciklama: 'bildirim.aciklama',
} as const;

const MAPS_HELP =
  'Google Haritalar’da yeri açıp Paylaş > Bağlantıyı kopyala ile aldığın bağlantı. Konumu bununla buluyoruz.';

function neighborhoodChoices(neighborhoods: readonly NeighborhoodOption[]): FormChoice[] {
  return [
    ...neighborhoods.map((n) => ({ label: n.name, value: n.slug })),
    { label: OTHER_NEIGHBORHOOD.label, value: OTHER_NEIGHBORHOOD.value },
  ];
}

/**
 * Builds the complete form definition from city data.
 * `subcategoriesByCategory` should be ordered by frequency (most common first).
 */
export function buildFormSpec(
  neighborhoods: readonly NeighborhoodOption[],
  subcategoriesByCategory: Readonly<Record<string, readonly string[]>>,
  cityName = 'Ankara',
): FormSpec {
  const semtler = neighborhoodChoices(neighborhoods);

  const categorySections: FormSection[] = PLACE_CATEGORIES.map((cat) => ({
    id: cat.section,
    title: `${cat.label}: türü`,
    questions: [
      {
        key: Q.mekanTur(cat.id),
        title: `${cat.label} türü`,
        help: 'Uyanların hepsini seç. Listede yoksa Diğer’e yaz.',
        type: 'checkbox',
        required: true,
        allowOther: true,
        choices: (subcategoriesByCategory[cat.id] ?? []).slice(0, 30).map((s) => ({
          label: s,
          value: s,
        })),
      },
    ],
    next: 'mekan-ayrinti',
  }));

  return {
    title: `Ubigo ${cityName}: öneri ve bildirim`,
    description:
      `${cityName} için mekan, etkinlik, rota ya da günübirlik gezi öner; yanlış bilgiyi bildir. ` +
      'Her öneri yayından önce elle kontrol edilir. Ad, telefon gibi kişisel bilgi yazma; ' +
      'başka sitelerdeki yorumları kopyalama.',
    confirmation:
      'Teşekkürler, önerin bize ulaştı. Kontrol edildikten sonra uygun bulunursa sitede yer alacak.',
    sections: [
      {
        id: 'baslangic',
        title: 'Başlangıç',
        questions: [
          {
            key: Q.tur,
            title: 'Ne göndermek istiyorsun?',
            type: 'choice',
            required: true,
            choices: [
              {
                label: 'Mekan: yemek, kahve, gece hayatı, aktivite ya da gezilecek yer',
                value: 'mekan',
                goTo: 'mekan',
              },
              {
                label: 'Etkinlik: konser, tiyatro, sergi, atölye…',
                value: 'etkinlik',
                goTo: 'etkinlik',
              },
              { label: 'Hazır rota: birkaç duraklı gezi planı', value: 'rota', goTo: 'rota' },
              {
                label: `Günübirlik gezi: ${cityName} dışında bir gün`,
                value: 'gunubirlik',
                goTo: 'gunubirlik',
              },
              {
                label: 'Hata bildirimi: yanlış bilgi, kapanma ya da kaldırma talebi',
                value: 'bildirim',
                goTo: 'bildirim',
              },
            ],
          },
        ],
        next: 'SUBMIT',
      },
      {
        id: 'mekan',
        title: 'Mekan',
        questions: [
          { key: Q.mekanAd, title: 'Mekanın adı', type: 'text', required: true, maxLength: 140 },
          {
            key: Q.mekanKategori,
            title: 'Kategori',
            type: 'choice',
            required: true,
            choices: PLACE_CATEGORIES.map((c) => ({
              label: c.label,
              value: c.id,
              goTo: c.section,
            })),
          },
        ],
        next: 'SUBMIT',
      },
      ...categorySections,
      {
        id: 'mekan-ayrinti',
        title: 'Mekan ayrıntıları',
        description: 'Bildiğin kadarını doldur; boş bıraktıklarını biz tamamlarız.',
        questions: [
          {
            key: Q.mekanSemt,
            title: 'Mekanın semti',
            type: 'dropdown',
            required: true,
            choices: semtler,
          },
          { key: Q.mekanAdres, title: 'Mekanın adresi', type: 'text', maxLength: 220 },
          {
            key: Q.mekanHarita,
            title: 'Mekanın Google Haritalar bağlantısı',
            help: MAPS_HELP,
            type: 'url',
            required: true,
          },
          {
            key: Q.mekanFiyat,
            title: 'Fiyat seviyesi',
            type: 'choice',
            required: true,
            choices: PRICE_CHOICES.map((p) => ({ ...p })),
          },
          {
            key: Q.mekanSaat,
            title: 'Çalışma saatleri',
            help: 'Örnek: Her gün 09:00–23:00, Pazartesi kapalı',
            type: 'text',
            maxLength: 180,
          },
          {
            key: Q.mekanAciklama,
            title: 'Mekanı kısaca anlat',
            help: 'Neyi meşhur, neden gidilmeli? En fazla 240 karakter.',
            type: 'paragraph',
            required: true,
            maxLength: 240,
          },
          {
            key: Q.mekanOrtam,
            title: 'Ortam ve olanaklar',
            type: 'checkbox',
            choices: MOOD_CHOICES.map((m) => ({ label: m.label, value: m.value })),
          },
          { key: Q.mekanWeb, title: 'Mekanın web sitesi', type: 'url' },
          { key: Q.mekanInstagram, title: 'Mekanın Instagram bağlantısı', type: 'url' },
          { key: Q.mekanMenu, title: 'Menü bağlantısı', type: 'url' },
          {
            key: Q.mekanNot,
            title: 'Eklemek istediğin bir ipucu',
            help: 'Örnek: Hafta sonu kalabalık, rezervasyon iyi olur.',
            type: 'paragraph',
            maxLength: 260,
          },
        ],
        next: 'SUBMIT',
      },
      {
        id: 'etkinlik',
        title: 'Etkinlik',
        description: 'Bildiğin kadarını doldur; boş bıraktıklarını biz tamamlarız.',
        questions: [
          { key: Q.etkAd, title: 'Etkinliğin adı', type: 'text', required: true, maxLength: 140 },
          {
            key: Q.etkTur,
            title: 'Etkinlik türü',
            type: 'dropdown',
            required: true,
            choices: EVENT_TYPE_CHOICES.map((e) => ({ label: e.label, value: e.value })),
          },
          { key: Q.etkTarih, title: 'Etkinlik tarihi', type: 'date', required: true },
          { key: Q.etkSaat, title: 'Başlangıç saati', type: 'time', required: true },
          { key: Q.etkBitis, title: 'Bitiş saati', type: 'time' },
          {
            key: Q.etkSeanslar,
            title: 'Başka seanslar',
            help: 'Her satıra bir seans yaz. Örnek: 21.12.2026 20:00',
            type: 'paragraph',
            maxLength: 600,
          },
          {
            key: Q.etkMekan,
            title: 'Etkinliğin yapılacağı yer',
            type: 'text',
            required: true,
            maxLength: 120,
          },
          { key: Q.etkSemt, title: 'Etkinliğin semti', type: 'dropdown', choices: semtler },
          {
            key: Q.etkHarita,
            title: 'Etkinlik yerinin Google Haritalar bağlantısı',
            help: MAPS_HELP,
            type: 'url',
          },
          {
            key: Q.etkUcretsiz,
            title: 'Etkinlik ücretsiz mi?',
            type: 'choice',
            required: true,
            choices: YES_NO.map((y) => ({ ...y })),
          },
          {
            key: Q.etkFiyatMin,
            title: 'En düşük bilet fiyatı (₺)',
            type: 'number',
            min: 0,
            max: 100000,
          },
          {
            key: Q.etkFiyatMax,
            title: 'En yüksek bilet fiyatı (₺)',
            type: 'number',
            min: 0,
            max: 100000,
          },
          {
            key: Q.etkBilet,
            title: 'Bilet ya da resmi duyuru bağlantısı',
            type: 'url',
            required: true,
          },
          {
            key: Q.etkSatici,
            title: 'Bilet satıcısı',
            help: 'Örnek: Biletix, Passo, Mobilet, kapıda',
            type: 'text',
            maxLength: 40,
          },
          {
            key: Q.etkAciklama,
            title: 'Etkinliği kısaca anlat',
            type: 'paragraph',
            maxLength: 260,
          },
        ],
        next: 'SUBMIT',
      },
      {
        id: 'rota',
        title: 'Hazır rota',
        description: 'Bildiğin kadarını doldur; boş bıraktıklarını biz tamamlarız.',
        questions: [
          { key: Q.rotaAd, title: 'Rotanın adı', type: 'text', required: true, maxLength: 140 },
          {
            key: Q.rotaAciklama,
            title: 'Rotayı tek cümleyle anlat',
            type: 'text',
            required: true,
            maxLength: 200,
          },
          {
            key: Q.rotaTema,
            title: 'Rotanın teması',
            type: 'dropdown',
            required: true,
            choices: ROUTE_THEME_CHOICES.map((t) => ({ ...t })),
          },
          {
            key: Q.rotaUlasim,
            title: 'Nasıl gezilir?',
            type: 'choice',
            required: true,
            choices: TRAVEL_MODE_CHOICES.map((t) => ({ ...t })),
          },
          {
            key: Q.rotaSure,
            title: 'Toplam süre (saat)',
            type: 'number',
            required: true,
            min: 1,
            max: 16,
          },
          {
            key: Q.rotaZaman,
            title: 'En iyi zaman',
            help: 'Örnek: Hafta sonu sabah, gün batımına doğru',
            type: 'text',
            required: true,
            maxLength: 80,
          },
          {
            key: Q.rotaMisafir,
            title: 'Şehir dışından gelen misafire uygun mu?',
            type: 'choice',
            choices: YES_NO.map((y) => ({ ...y })),
          },
          {
            key: Q.rotaDuraklar,
            title: 'Duraklar',
            help:
              'Her satıra bir durak, sırasıyla. Biçim: Durak adı | Google Haritalar bağlantısı | kaç dakika kalınır | ipucu. ' +
              'Örnek: Anıtkabir | https://maps.app.goo.gl/… | 90 | Sabah erken git',
            type: 'paragraph',
            required: true,
            maxLength: 4000,
          },
        ],
        next: 'SUBMIT',
      },
      {
        id: 'gunubirlik',
        title: 'Günübirlik gezi',
        description: 'Bildiğin kadarını doldur; boş bıraktıklarını biz tamamlarız.',
        questions: [
          { key: Q.gbAd, title: 'Gidilecek yer', type: 'text', required: true, maxLength: 140 },
          {
            key: Q.gbBolge,
            title: 'İl ve ilçe',
            help: 'Örnek: Ankara, Kızılcahamam',
            type: 'text',
            required: true,
            maxLength: 80,
          },
          {
            key: Q.gbAciklama,
            title: 'Gezini kısaca anlat',
            type: 'paragraph',
            required: true,
            maxLength: 260,
          },
          {
            key: Q.gbHarita,
            title: 'Yerin Google Haritalar bağlantısı',
            help: MAPS_HELP,
            type: 'url',
            required: true,
          },
          {
            key: Q.gbKm,
            title: `${cityName} merkezden uzaklık (km)`,
            type: 'number',
            required: true,
            min: 10,
            max: 350,
          },
          {
            key: Q.gbDakika,
            title: 'Araçla kaç dakika?',
            type: 'number',
            required: true,
            min: 15,
            max: 300,
          },
          {
            key: Q.gbMevsim,
            title: 'En iyi mevsim',
            type: 'checkbox',
            required: true,
            choices: SEASON_CHOICES.map((s) => ({ ...s })),
          },
          {
            key: Q.gbYemek,
            title: 'Ne yenir?',
            help: 'Her satıra bir şey yaz.',
            type: 'paragraph',
            required: true,
            maxLength: 600,
          },
          {
            key: Q.gbYapilacak,
            title: 'Ne yapılır?',
            help: 'Her satıra bir şey yaz.',
            type: 'paragraph',
            required: true,
            maxLength: 900,
          },
          {
            key: Q.gbParkur,
            title: 'Yürüyüş parkuru bağlantısı',
            help: 'Komoot, Wikiloc ya da AllTrails',
            type: 'url',
          },
          { key: Q.gbUlasim, title: 'Toplu taşıma bağlantısı', help: 'Rome2Rio', type: 'url' },
        ],
        next: 'SUBMIT',
      },
      {
        id: 'bildirim',
        title: 'Hata bildirimi',
        questions: [
          {
            key: Q.bilTur,
            title: 'Ne bildirmek istiyorsun?',
            type: 'choice',
            required: true,
            choices: REPORT_CHOICES.map((r) => ({ ...r })),
          },
          {
            key: Q.bilSayfa,
            title: 'İlgili sayfa ya da yerin adı',
            type: 'text',
            required: true,
            maxLength: 300,
          },
          {
            key: Q.bilAciklama,
            title: 'Ne yanlış, doğrusu ne?',
            type: 'paragraph',
            required: true,
            maxLength: 1000,
          },
        ],
        next: 'SUBMIT',
      },
    ],
  };
}

/** Every question in the spec, keyed by `key`. */
export function questionsByKey(spec: FormSpec): Map<string, FormQuestion> {
  const map = new Map<string, FormQuestion>();
  for (const section of spec.sections) {
    for (const q of section.questions) map.set(q.key, q);
  }
  return map;
}
