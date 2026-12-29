# Parking Empire · Aşama 2

Karaköy’de altı araçlık bir açık otoparkı yönettiğin masaüstü tarayıcı oyunu. Araçları park et ve sahiplerine geri ver. Otomobil teslimi 50 $, büyük araç teslimi 80 $ kazandırır. Hizmet verdikçe seviye atlar ve otoparka yeni donanımlar alabilirsin.

## Çalıştırma

Node.js 22.12 veya üzeri ve WebGL2 destekli bir masaüstü tarayıcısı gerekir.

```sh
npm ci
npm run dev
```

[Yerel oyunu aç](http://127.0.0.1:5173/) ve **Vardiyaya başla** düğmesine bas. Üretim çıktısını denemek için `npm run build` ve `npm run preview` komutlarını kullan. `dist/` bir statik web sunucusundan servis edilebilir. Çevre modelleri, yazı tipleri ve gökyüzü yerel olarak sunulur. Oyun ayarları > Araç filosu bölümünden yeni müşteri araçlarını seçebilirsin.

### Aşama 3 araç paketi

`car/low_poly_sedans_11_cars_pack.glb` elindeyse aşağıdaki komut 11 modeli hazırlar. Yerel oyunda modeller müşteri araçlarına atanır ve gerektiğinde yüklenir. Limuzin üçüncü seviyeden itibaren büyük araç olarak gelebilir. [Aşama 3 araç raporu](docs/ASAMA_3.md)

```sh
node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/prepare-car-pack.mjs
npm run dev
```

## Kontroller

| Tuş | Yaya | Araçta |
| --- | --- | --- |
| `W` / `S` | İleri / geri | Gaz / fren ve geri vites |
| `A` / `D` | Sola / sağa hareket | Direksiyon |
| Fare | Etrafa bak | Takip kamerasını döndür |
| `Shift` | Koş | |
| `Space` | | El freni |
| `E` | Yakındaki araç kapısından bin | Durduğunda in veya aracı teslim et |
| `Esc` | Duraklat | Duraklat |

1. Gelen aracın üstünde sarı giriş oku ve **GELİYOR** yazısı görünür. Araç durup etiket **ARACI AL** olduğunda bir yan kapıya yaklaş ve `E` ile bin.
2. Üstteki doluluk göstergesine bakıp boş bir park yeri seç. Aracı çizgilerin içinde, paralel ve kısa süre hareketsiz tut. Park onayı gelince in.
3. Geri çağırma bildirimindeki renk ve park yeri numarasıyla aynı aracı bul. Aracı çıkış tarafındaki **GERİ TESLİM** alanına götür, çizgilere paralel dur ve `E` ile teslim et. Onaydan sonra aracın üstünde mavi çıkış oku ve **AYRILIYOR** yazısı görünür.

İkinci seviyede park puanı ve bahşiş açılır. Üçüncü seviyeden itibaren büyük araçlar gelebilir ve müşterilerin bekleme süresi işlemeye başlar. Aracı zamanında almazsan müşteri ayrılabilir. Geri teslim geciktiğinde müşteri aracı beklemeye devam eder ve memnuniyeti düşer.

**Esc → Geliştirme mağazası** üzerinden güvenlik kamerası, içecek otomatı, aydınlatma ve yardımcı vale satın alabilirsin. Seviyesi ve fiyatı her kartta gösterilir. Kamera kurulduktan sonra kaydedilen olaylar şikâyet sırasında incelenebilir. Yardımcı valeyi mağazadan vardiyaya alabilir veya vardiyadan çıkarabilirsin.

Vardiya 08:00’de başlar. Yaklaşık sekiz gerçek dakika sonra, 18:00’de yeni müşteri kabulü kapanır ve araç farları otomatik yanar. Aydınlatma varsa 24:00’e kadar çalışabilirsin. Son araç ayrılınca vardiya raporu açılır. İlerleme ve açık müşteri işlemleri tarayıcıda saklanır. Onuncu seviyede ikinci otopark satın alma hakkı görünür.

Grafik ve gölge kalitesini ana menüden veya duraklatma menüsünden değiştirebilirsin. Vardiya hızı, fiyatlar, seviye eşikleri ve park toleransları `src/config.ts` içinde tanımlı.

## Doğrulama

```sh
npm test
npm run build
npm run test:browser
```

Tarayıcı testi makinede kurulu Chrome ile üretim çıktısını gerçek WebGL2 bağlamında oynatır. Test penceresini görmek için `PARKING_BROWSER_VISIBLE=1`, Edge kullanmak için `PARKING_BROWSER_CHANNEL=msedge` ortam değişkenini ayarla. Test raporu ve 1920 × 1080 ekran görüntüleri `.test-output/` klasörüne yazılır.

Doğrulama temel vale döngüsünü, hizmet ve hasar kurallarını, farklı seviyelerdeki müşteri işlemlerini, mağazayı, vardiyayı ve tekrar yüklemede ödeme kaydını kapsar.

## Ekran görüntüleri

- [Ana menü ve otoparkın genel görünümü](docs/screenshots/ana-menu.webp)
- [Birinci şahıs müşteri karşılaması](docs/screenshots/birinci-sahis.webp)
- [Takip kamerası ve park onayı](docs/screenshots/park-onayi.webp)
- [Teslim ve ücret bildirimi](docs/screenshots/geri-teslim.webp)

[Mimari](docs/ARCHITECTURE.md) · [Varlık lisansları](docs/ASSET_LICENSES.md)
