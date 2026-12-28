# Parking Empire · Aşama 1

Karaköy’de altı araçlık bir açık otoparkı yönettiğin masaüstü tarayıcı oyunu. Müşterinin aracını al, boş bir yere park et ve geri istendiğinde teslim ederek 50 oyun parası kazan.

## Çalıştırma

Node.js 22.12 veya üzeri ve WebGL2 destekli bir masaüstü tarayıcısı gerekir.

```sh
npm ci
npm run dev
```

[Yerel oyunu aç](http://127.0.0.1:5173/) ve **Vardiyaya başla** düğmesine bas. Üretim çıktısını denemek için `npm run build` ve `npm run preview` komutlarını kullan. `dist/` bir statik web sunucusundan servis edilebilir. Modeller, yazı tipleri ve gökyüzü yerel olarak sunulur.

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

1. Müşteri girişteki sarı araç alma alanında durduğunda bir yan kapıya yaklaş ve `E` ile bin.
2. Üstteki doluluk göstergesine bakıp boş bir park yeri seç. Aracı çizgilerin içinde, paralel ve kısa süre hareketsiz tut. Park onayı gelince in.
3. Geri çağırma bildiriminde aynı aracı çıkış tarafındaki mavi geri teslim alanına götür. Çizgilere paralel dur ve `E` ile teslim et. Ücret eklendiğinde müşteri aracı çıkış bariyerinden sürerek ayrılır.

Grafik ve gölge kalitesini ana menüden veya duraklatma menüsünden değiştirebilirsin. Ücret, bekleme süresi ve park toleransları `src/config.ts` içinde tanımlı.

## Doğrulama

```sh
npm test
npm run build
npm run test:browser
```

Tarayıcı testi makinede kurulu Chrome’u açar ve üretim çıktısını gerçek WebGL2 bağlamında oynatır. Edge kullanmak için `PARKING_BROWSER_CHANNEL` ortam değişkenini `msedge` olarak ayarla. Test raporu ve 1920 × 1080 ekran görüntüleri `.test-output/` klasörüne yazılır.

Doğrulama hareket ve bakışı, yaya ve araç çarpışmalarını, üç aracın sürüşünü, doğru ve yanlış parkı, duraklatmayı ve ayrı giriş ve çıkış akışını kapsar. Sarı araç alma alanında geri teslim kabul edilmedi. Mavi geri teslim alanındaki işlem 50 oyun parası kazandırdı ve müşteri çıkış bariyerini kullandı. Tekrarlanan etkileşim bakiyeyi değiştirmedi.

GTX 1050 Ti ve Ryzen 5 2600 üzerinde, Chrome ve WebGL2 ile 1920 × 1080 yüksek ayarda yapılan 6 saniyelik takip kamerası ölçümü yaklaşık 75 FPS verdi. Kare sürelerinin %95’i 13,4 ms veya altında kaldı. Ana JavaScript paketi yaklaşık 346 kB gzip boyutunda. Vite bu paket için parça boyutu uyarısı veriyor.

## Ekran görüntüleri

- [Ana menü ve otoparkın genel görünümü](docs/screenshots/ana-menu.webp)
- [Birinci şahıs müşteri karşılaması](docs/screenshots/birinci-sahis.webp)
- [Takip kamerası ve park onayı](docs/screenshots/park-onayi.webp)
- [Teslim ve ücret bildirimi](docs/screenshots/geri-teslim.webp)

[Mimari](docs/ARCHITECTURE.md) · [Varlık lisansları](docs/ASSET_LICENSES.md)
