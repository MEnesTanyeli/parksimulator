# Parking Empire mimarisi

## Çalışma zamanı

`main.ts` WebGL2 aygıtını açar, kullanılan PlayCanvas bileşenlerini kaydeder ve yerel varlıkları yükler. `GameCore` aynı kare döngüsünde girişi toplar, simülasyonu 90 Hz sabit adımla ilerletir, kamera ile sahneyi günceller ve HUD’a olayları aktarır. Duraklatma simülasyon saatini de durdurur. Araç gövdesi, tekerlekler ve takip kamerası her ekran karesi için son iki fizik adımı arasından hesaplanan konumu kullanır. Park ve çarpışma denetimleri sabit fizik adımında çalışır.

| Sistem | Sorumluluk |
| --- | --- |
| `AssetManager` | Yerel GLB/glTF ve doku kataloğu, PlayCanvas varlıkları, paylaşılan model örnekleri ve yüzey malzemeleri |
| `WorldManager` | Otopark, çevre, ışık, gölge seviyesi, bariyerler ve statik çarpışma sınırları |
| `PlayerController` | Kamera yönüne göre yürüme ve koşma, yatay çarpışma ve duvar boyunca kayma |
| `CameraController` | Birinci şahıs bakış, araç takip kamerası, kamera çarpışması ve hedef işaretleri |
| `VehicleManager` | Altı yeniden kullanılabilir araç, üç ayrı model ve sürüş profili |
| `VehicleController` | Hızlanma, fren, geri vites, tekerlek ve direksiyon animasyonu, çarpışma |
| `ParkingManager` | Altı yerin doluluk takibi, araç sınırlarının ve park hizasının denetimi |
| `CustomerManager` | Müşteri rotaları, görev sırası, teslim ve geri çağırma zamanlaması |
| `InteractionManager` | Kapı yakınlığı, araca geçiş, güvenli iniş ve teslim onayı |
| `EconomyManager`, `ServiceRules` | Sürümlü işletme kaydı, seviye, mağaza, memnuniyet ve müşteri kimliğine göre tek ödeme |
| `UIManager`, `BusinessUI` | Başlangıç ve duraklatma menüsü, HUD, mağaza, şikâyet inceleme ve vardiya raporu |
| `ShiftClock`, `EnvironmentManager`, `LotUpgrades` | Vardiya saati, hava durumu ve satın alınan 3B donanımlar |

`DesktopInput`, `GameInput` arayüzünü uygular. İleride bir gamepad veya dokunmatik giriş kaynağı, hareket ve araç denetleyicilerinin tuşları doğrudan okumasına gerek kalmadan eklenebilir. Tarayıcı imleç kilidini açamazsa sol tuşla sürükleme bakışı yönetir.

## Saha ve fizik

Saha yatay XZ düzlemindedir. Bir dünya birimi bir metredir ve Y yukarıdır. Kuzey `-Z` yönüdür. Saha sınırları, araç geometrisi ve park koordinatları `src/config.ts` içindedir. Araçların kutuları gerçek model genişliği ve uzunluğuna, dingil aralığı ve tekerlek yarıçapı ise dönüştürülmüş GLB tekerleklerine göre ayarlanır.

Yürümede daire, araçlarda yönlü dikdörtgen, sabit engellerde kutu kullanılır. Düşük hızlar ve sabit simülasyon adımı hareketin geçerli konumlarda kalmasını sağlar. Otomatik müşteri sürüşü de aynı engel denetiminden geçer. Bariyer şeridinde araç veya yaya varsa açılmış kol kapanmayı bekler. Takip kamerası, hedef ile göz arasındaki ışını statik engellerin yerel eksenlerinde kısaltır.

Mafia prototipinden kamera yönüne bağlı hareket hesabı, takip kamerası ışınının kutularla kesişimi ve yüzleri gruplayarak statik ağ üretme yaklaşımı uyarlandı. Bu sahada fizik, park alanında gereken hareketleri doğrudan modelleyen düzlemsel bir sistemle çalışır.

## Müşteri akışı

```mermaid
stateDiagram-v2
  [*] --> Geliş
  Geliş --> TeslimAlma: Araç girişteki sarı alanda durur
  TeslimAlma --> ParkEtme: Vale araca biner
  ParkEtme --> ParkEdildi: Konum, açı ve duruş doğrulanır
  ParkEdildi --> Geriİstendi: Bekleme süresi dolar
  Geriİstendi --> Ayrılış: Çıkıştaki mavi alanda teslim ve ödeme
  Ayrılış --> [*]: Araç çıkış bariyerini geçer
```

İlk müşteri hemen yola çıkar. Sonraki gelişler seviyeye göre zamanlanır. Hazır bir geri teslim varsa tek hizmet sırası önce onu işler. Müşterinin sabır süresi aracı alma noktasında durduğunda veya geri teslim isteği sıraya alındığında başlar. Vardiya kapanışında yeni geliş durur ve mevcut görevler tamamlanır.

Vale boş park yerini seçer. Aracın zemin izdüşümünün dört köşesi park çizgilerinin içinde olmalı. Yön toleransı 13 derece, park için en yüksek hız 0,18 m/s ve onay süresi 0,55 saniyedir. İki yönde de park edilebilir. Dolu yer, araç çizgilerin dışına tamamen çıktığında boşalır.

Çıkışın önündeki mavi alanda doğru hizalanmış araç, `E` ile güvenli iniş sırasında müşteriye bırakılır. Güvenli iniş, ayrılan aracın izleyeceği yolu hesaba katar. Otopark içine dönük araçlar sol manevra alanından dolaşarak çıkış şeridine girer. Müşteri kimliği için ödeme kaydı tutulur.

Park puanı araç gövdesi, merkez sapması, çizgilere göre açı ve duruş üzerinden hesaplanır. Hasar kaydı, sürüş adımında çarpışmadan önceki araç hızına dayanır ve aynı temasta tekrar yazılmaz. Kamera yalnızca etkin olduğu sırada giriş durumunu ve hasar olaylarını işaretler. Şikâyet kararı ve teslim ödemesi aynı müşteri kaydına bağlanır.

Yardımcı vale, araç gövdesini gerçek engeller boyunca adım adım sınayan bir manevra rotası arar. Park için seçtiği yeri ayırır ve görevi üstlendiği süre boyunca oyuncu araca binemez. Güvenli rota bulunamazsa görev oyuncuya açık kalır.

İşletme kaydı sürümlüdür ve tarayıcının `localStorage` alanında tek belge olarak saklanır. Müşterinin kimliği, aracı, konumu, park yeri, bekleme zamanı, hasar ve şikâyeti vardiyayla birlikte tutulur. Sayfa tekrar açıldığında oyuncu yaya olarak döner. Yarım kalan yardımcı vale manevraları oyuncuya devredilir. Teslim sonucundaki para, XP, bahşiş ve görev aşaması aynı kayıt yazımında saklanır.

## Grafik ayarları

| Seviye | İç çözünürlük | Varsayılan gölge | Küçük bitki ayrıntıları |
| --- | --- | --- | --- |
| Düşük | %72 | Kapalı | Kapalı |
| Orta | %88 | 1 bölge, 1024, PCF3 | Açık |
| Yüksek | %100 | 2 bölge, 2048, PCF5 | Açık |

Gölge seviyesi ayrıca değiştirilebilir. Ayarlar tarayıcıda saklanır. Statik yol, çizgi ve mimari ağları malzemeye göre birleştirilir. Modeller ortak ağ ve malzemeleri paylaşır. Müşteri araçları yeniden kullanılır. Çevre ışığı atlası yalnızca yükleme sırasında hazırlanır.
