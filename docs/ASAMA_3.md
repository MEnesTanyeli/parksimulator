# Aşama 3 · Araç paketi

Geliştirme ve üretim sürümlerinde iki renkli `Car.001` ile paketteki diğer 10 model müşteri aracı olarak kullanılabiliyor. Kaynak `car/low_poly_sedans_11_cars_pack.glb`, çalışma dosyaları `car/` altında. Uygulamanın sıkıştırılmış araç modülleri `src/assets/vehicle-pack/` içinde. Vite araçları modül olarak yükler, ayrı GLB sunmaz. Araç yapılandırmaları [src/config.ts](../src/config.ts) içinde.

## Paket incelemesi

`car` klasöründeki kaynak tek GLB dosyasıdır. Pakette 11 araç ve `Car.009` adlı 88 üçgenli bir iç detay var. Kaynak dosyadaki `RootNode`, araçların sunum sırasındaki konum ve dönüşlerini taşır. Çocuk ağları gövde paleti, cam ve varsa lamba yüzeylerine göre ayrılmıştır. Tekerlek geometrisi palet ağında yer alır. Dairesel tekerlekler bu ağdaki kopuk geometri bileşenlerinden ölçüldü.

| GLB düğümü | Ölçü, en × boy × yükseklik (m) | Üçgen | Tekerlek veya palet | Cam ve ayrı ışık yüzeyleri |
| --- | --- | ---: | --- | --- |
| `Car.001` | 1,682 × 4,287 × 1,544 | 6.590 | Dört dairesel takım, pilota ayrıldı | Cam, ön far, arka stop |
| `Car.002` | 1,790 × 4,409 × 1,544 | 8.900 | Dört konum, arkada iç ve dış tekerlek bileşenleri | Cam, ön far, arka stop |
| `Car.003` | 1,790 × 3,812 × 1,511 | 8.870 | Dört dairesel takım | Açık ve koyu cam, ön far, arka stop |
| `Car.004` | 1,790 × 4,285 × 1,880 | 8.660 | Dört dairesel takım | Cam, ön far, arka stop |
| `Car.005` | 1,790 × 4,389 × 1,544 | 7.222 | Dört dairesel takım | Cam, ön far, arka stop |
| `Car.006` | 1,764 × 4,278 × 1,515 | 13.368 | Dört deforme lastik, yuvarlanma profilleri düzenlendi | Cam |
| `Car.007` | 1,790 × 5,596 × 1,544 | 7.353 + 88 | Dört dairesel takım, uzun dingil aralığı | Açık ve koyu cam, ön far, arka stop |
| `Car.008` | 1,790 × 4,266 × 1,551 | 8.734 | Dört dairesel takım | Açık ve koyu cam, ön far, arka stop |
| `Car.010` | 1,835 × 4,378 × 1,642 | 13.494 | Dört palet takımı | Cam, ön far, arka stop |
| `Car.011` | 1,795 × 4,252 × 1,937 | 15.846 | Dört palet takımı | Açık ve koyu cam, `headLight` yüzeyleri |
| `Car.013` | 1,799 × 4,287 × 1,991 | 8.390 | Dört dairesel takım | Koyu cam, gövde ve tavanda ışık yüzeyleri, tek arka stop grubu |

İlk satır uyarlama ölçüsüdür. Kaynak `Car.001` eni 1,790 m’dir. Diğer satırlar araçların sahne dizilimi çıkarılmış yerel sınırlarıdır. `Car.009` iç detayı kaynakta aynı konumu paylaşan `Car.007` limuzinine eklendi. Model başına tekerlek veya palet konumları, kamera ve çarpışma ölçüleri katalogda kullanılıyor.

Kapı sacı gövde ağına bağlı. Pilotun arka lamba geometrisi iki kırmızı stop yüzeyinden oluşuyor. Bu yapı nedeniyle kapı ve geri vites lambası animasyonları kapsam dışı kaldı. Pilot özellikleri gündüz fren ışığını, 18.00’den sonra far ve stop ışıklarını kapsıyor. Araca giriş ve çıkışta mevcut etkileşim kullanılıyor.

Diğer modellerin mevcut far ve stop yüzeyleri de bu sisteme bağlı. `Car.006` kaporta ve camdan oluşan yıpranmış modeldir. `Car.011` modelindeki tavan lambaları ve `Car.013` modelindeki ek gövde lambaları dekor olarak kalır. Paletli iki araçta ön palet takımları direksiyona göre döner ve her takımın üç makarası alınan mesafeye göre yuvarlanır. Dış palet bandı sabit ağdır.

## Yüzeyler ve ışık

Kaynak paletten araç başına boya alanları seçildi. Binek araçların verniği gökyüzünü yansıtır. Paletli modellerde saten boya, yıpranmış kasada pürüzlü yüzey kullanıldı. Koyu ve açık camların renkleri, saydamlıkları ve yansımaları ayrı ayarlandı. Metal detaylarla jantlar aynı malzemeyi kullanır. Kaynak kaporta ve jant geometrisi korundu; yeni iç mekân parçaları ayrıca eklendi.

Aynı oyun kamerasından [gündüz](../.test-output/fleet/galeri/Car.002-150.png) ve [gece](../.test-output/fleet/galeri/Car.002-710.png) çekimleri. [Limuzin](../.test-output/fleet/galeri/Car.007-150.png) · [Paletli sedan](../.test-output/fleet/galeri/Car.010-150.png) · [Yeşil araç](../.test-output/fleet/galeri/Car.013-150.png)

## İç mekân ve araç seçimi

11 paket modelin her birine koyu gösterge paneli, sürücü direksiyonu, ön koltuklar, başlıklar ve arka koltuk sırası eklendi. Kenney SUV ve minibüsüne de aynı parçalar çalışma anında ekleniyor. Düşük poligonlu kokpit parçaları camların arkasında konumlanıyor.

Oyun ayarlarında temel sedan, SUV, minibüs ve paket modellerini ayrı ayrı açıp kapatabilirsin. Seçim tarayıcıda saklanır ve yalnızca yeni müşteri gelişlerine uygulanır; devam eden veya park edilmiş araçların kayıtları korunur. Her zaman en az bir araç türü açık kalır.

## Pilotun oyun içindeki davranışı

- Araç geometrisi ileri yönü `−Z`, yukarısı `+Y` olacak şekilde yerleştirildi. Dört tekerlek pivotu aks merkezlerinde. Yarıçap 0,329 m ve görsel dingil aralığı 2,437 m.
- 1,90 × 4,40 m collider mevcut sedanla ortak. En dar park alanı 3,60 × 6,34 m. Tam direksiyonda tekerleklerin yanal zarfı collider içinde kalıyor. Takip odağı yerden yaklaşık 1,20 m ve merkezden 0,55 m ileride.
- Ön tekerleklerin direksiyonu ve dört tekerleğin yuvarlanması ayrı pivotlarda çalışıyor. Yuvarlanma, oyuncu, müşteri veya yardımcı vale ile gerçekleşen işaretli mesafenin tekerlek yarıçapına bölünmesiyle hesaplanıyor.
- Bakır ve petrol mavisi seçenekleri boya yüzeyini kullanıyor. 8 × 8 kaynak renk paleti, UV’ler ve üçgenler korundu. Lastik mat, jant metalik ve cam yarı saydam. Far ve stoplar emissive materyalle çalışıyor. Model ve materyal çeşitleri araç örnekleri arasında paylaşılıyor.
- Otomobil teslim ücreti 50 $, büyük araç teslim ücreti 80 $. Mevcut kayıtlardaki sedan kimliği aynı araç yuvasını açıyor.

## Boyut ve görsel karşılaştırma

| Ölçüm | Kaynak | Yerel uyarlama |
| --- | ---: | ---: |
| `Car.001` uyarlama GLB’si | 8.001.756 bayt, bütün kaynak paket | 494.768 bayt, tek araç |
| `Car.001` geometri ve doku verisi | 490.804 bayt | 481.024 bayt, hizalama dahil |
| `Car.001` kaynak ve ek iç mekân üçgeni | 6.590 | 6.950 |
| Palet boyutu | 8 × 8, 268 bayt | 8 × 8, 268 bayt |

İlk uyarlamada dosya aktarımı %94,2 azaldı. Ek kokpitler özgün kaporta geometrisini korurken `Car.001` modeline 360 üçgen ekliyor. Kaynak ve uyarlama aynı açıdan karşılaştırıldı. Gövde çizgileri, cam sınırları ve jant ayrıntıları görülebiliyor. [Model karşılaştırması](../.test-output/pilot/kaynak-ve-uyarlama.png)

Tam paketin iç mekânlı GLB kaynakları toplam 7.823.196 bayt, yaklaşık 7,82 MB. Oyun açılırken menü ve kayıtlı müşteriler için gerekli modeller, yeni bir araç seçildiğinde de ilgili JavaScript modülü yükleniyor. Önceki kayıtlar ilk altı araç kimliğini kullanıyor. Araç modülleri temiz Git kopyasında da bulunur; kaynak GLB yalnızca modülleri yeniden üretmek için gerekir.

## Yerel doğrulama

```powershell
npm test
npm run build
npm run test:browser
npm run build -- --mode local-car
$env:PARKING_BROWSER_PILOT = '1'
npm run test:browser
Remove-Item Env:PARKING_BROWSER_PILOT
```

Standart `npm run build` ve temiz Git kopyası paketteki modelleri kullanır. Sıkıştırılmış modüller araç seçilince çözülüp belleğe alınır; ayrı model indirme dosyaları üretilmez. [Varlık lisansları](ASSET_LICENSES.md)

Pilot tarayıcı senaryosu ileri ve geri yuvarlanmayı, sağ ve sol direksiyonu, frenlemeyi, durmayı, araca binip inmeyi, parkı, teslimi ve çarpışmayı ölçüyor. Vardiya raporu açıldığında gecikmeli fare kilidini bırakan düzeltme, sonraki vardiyaya tıklayarak doğrulanıyor. Gündüz ve gece kareleri 1920 × 1080 yerel Chrome çıktısıdır. [Tarayıcı raporu](../.test-output/pilot/browser.json)

Önceki yerel filo sürümü 17 birim testi, iki derleme ve Chrome’da 24 tarayıcı kontrolünden geçti. Bu turda üretim derlemesi geçti; araç ayarları ve kokpit görünümü için tarayıcı senaryosu çalıştırılmadı. [Önceki tarayıcı raporu](../.test-output/pilot/browser.json)

- [Gündüz, sağa çevrilmiş ön tekerlekler](../.test-output/pilot/sedan-gunduz-yan.png)
- [Gece, ön farlar](../.test-output/pilot/sedan-gece-on.png)
- [Gece, fren lambaları](../.test-output/pilot/sedan-gece-fren.png)
