# Aşama 3 · İlk sedan

`Car.001` yerel oyunda standart sedanın görseli olarak kullanılıyor. Kaynak paket `car/low_poly_sedans_11_cars_pack.glb`, hazırlanan tek araç `car/pilot-sedan.local.glb`. Araç yapılandırmaları [src/config.ts](../src/config.ts) içinde.

## Paket incelemesi

`car` klasöründeki kaynak tek GLB dosyasıdır. Pakette 11 araç ve `Car.009` adlı 88 üçgenli bir iç detay var. Kaynak dosyadaki `RootNode`, araçların sunum sırasındaki konum ve dönüşlerini taşır. Çocuk ağları gövde paleti, cam ve varsa lamba yüzeylerine göre ayrılmıştır. Tekerlek geometrisi palet ağında yer alır. Dairesel tekerlekler bu ağdaki kopuk geometri bileşenlerinden ölçüldü.

| GLB düğümü | Ölçü, en × boy × yükseklik (m) | Üçgen | Tekerlek veya palet | Cam ve ayrı ışık yüzeyleri |
| --- | --- | ---: | --- | --- |
| `Car.001` | 1,682 × 4,287 × 1,544 | 6.590 | Dört dairesel takım, pilota ayrıldı | Cam, ön far, arka stop |
| `Car.002` | 1,790 × 4,409 × 1,544 | 8.900 | Dört konum, arkada iç ve dış tekerlek bileşenleri | Cam, ön far, arka stop |
| `Car.003` | 1,790 × 3,812 × 1,511 | 8.870 | Dört dairesel takım | Açık ve koyu cam, ön far, arka stop |
| `Car.004` | 1,790 × 4,285 × 1,880 | 8.660 | Dört dairesel takım | Cam, ön far, arka stop |
| `Car.005` | 1,790 × 4,389 × 1,544 | 7.222 | Dört dairesel takım | Cam, ön far, arka stop |
| `Car.006` | 1,764 × 4,278 × 1,515 | 13.368 | Dört farklı açıda takım, yarıçaplar ön ölçüm | Cam |
| `Car.007` | 1,790 × 5,596 × 1,544 | 7.353 | Dört dairesel takım, uzun dingil aralığı | Açık ve koyu cam, ön far, arka stop |
| `Car.008` | 1,790 × 4,266 × 1,551 | 8.734 | Dört dairesel takım | Açık ve koyu cam, ön far, arka stop |
| `Car.010` | 1,835 × 4,378 × 1,642 | 13.494 | Dört palet takımı | Cam, ön far, arka stop |
| `Car.011` | 1,795 × 4,252 × 1,937 | 15.846 | Dört palet takımı | Açık ve koyu cam, `headLight` yüzeyleri |
| `Car.013` | 1,799 × 4,287 × 1,991 | 8.390 | Dört dairesel takım | Koyu cam, gövde ve tavanda ışık yüzeyleri, tek arka stop grubu |

İlk satır uyarlama ölçüsüdür. Kaynak `Car.001` eni 1,790 m’dir. Diğer satırlar kaynak modelin sahne dizilimi çıkarılmış yerel sınırlarıdır. Katalog diğer araçlar için ölçülen tekerlek veya palet konumlarını, kaynak paleti ve önerilen kamera ile collider ölçülerini kaydeder. Bu modeller için park ve sürüş doğrulaması sonraki entegrasyona aittir.

Kapı sacı gövde ağına bağlı. Pilotun arka lamba geometrisi iki kırmızı stop yüzeyinden oluşuyor. Bu yapı nedeniyle kapı ve geri vites lambası animasyonları kapsam dışı kaldı. Pilot özellikleri gündüz fren ışığını, 18.00’den sonra far ve stop ışıklarını kapsıyor. Araca giriş ve çıkışta mevcut etkileşim kullanılıyor.

## Pilotun oyun içindeki davranışı

- Araç geometrisi ileri yönü `−Z`, yukarısı `+Y` olacak şekilde yerleştirildi. Dört tekerlek pivotu aks merkezlerinde. Yarıçap 0,329 m ve görsel dingil aralığı 2,437 m.
- 1,90 × 4,40 m collider mevcut sedanla ortak. En dar park alanı 3,60 × 6,34 m. Tam direksiyonda tekerleklerin yanal zarfı collider içinde kalıyor. Takip odağı yerden yaklaşık 1,20 m ve merkezden 0,55 m ileride.
- Ön tekerleklerin direksiyonu ve dört tekerleğin yuvarlanması ayrı pivotlarda çalışıyor. Yuvarlanma, oyuncu, müşteri veya yardımcı vale ile gerçekleşen işaretli mesafenin tekerlek yarıçapına bölünmesiyle hesaplanıyor.
- Bakır ve petrol mavisi seçenekleri boya yüzeyini kullanıyor. 8 × 8 kaynak renk paleti, UV’ler ve üçgenler korundu. Lastik mat, jant metalik ve cam yarı saydam. Far ve stoplar emissive materyalle çalışıyor. Model ve materyal çeşitleri araç örnekleri arasında paylaşılıyor.
- Otomobil teslim ücreti 50 $, büyük araç teslim ücreti 80 $. Mevcut kayıtlardaki sedan kimliği aynı araç yuvasını açıyor.

## Boyut ve görsel karşılaştırma

| Ölçüm | Kaynak | Yerel uyarlama |
| --- | ---: | ---: |
| Tarayıcının yüklediği GLB | 8.001.756 bayt, bütün paket | 463.832 bayt, yalnızca `Car.001` |
| `Car.001` geometri ve doku verisi | 490.804 bayt | 451.264 bayt, hizalama dahil |
| `Car.001` üçgen sayısı | 6.590 | 6.590 |
| Palet boyutu | 8 × 8, 268 bayt | 8 × 8, 268 bayt |

Tek araç yüklendiğinde dosya aktarımı %94,2, aynı aracın geometri ve doku verisi yaklaşık %8 azaldı. Gövde, cam, lambalar ve tekerlekler araç başına 13 ağ primitifine ayrıldı. Kaynak ve uyarlama aynı açıdan karşılaştırıldı. Gövde çizgileri, cam sınırları ve jant ayrıntıları görülebiliyor. [Model karşılaştırması](../.test-output/pilot/kaynak-ve-uyarlama.png)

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

Yerel model derlemesi `.test-output/pilot/dist/` altında. Normal üretim derlemesi yayımlanabilir Kenney sedanını kullanır. [Varlık lisansları](ASSET_LICENSES.md)

Pilot tarayıcı senaryosu ileri ve geri yuvarlanmayı, sağ ve sol direksiyonu, frenlemeyi, durmayı, araca binip inmeyi, parkı, teslimi ve çarpışmayı ölçüyor. Vardiya raporu açıldığında gecikmeli fare kilidini bırakan düzeltme, sonraki vardiyaya tıklayarak doğrulanıyor. Gündüz ve gece kareleri 1920 × 1080 yerel Chrome çıktısıdır. [Tarayıcı raporu](../.test-output/pilot/browser.json)

17 birim testi ve iki derleme geçti. Windows’ta Chrome 159 ve Intel Arc A310 ile pilot derleme 20, dağıtım derlemesi 15 tarayıcı kontrolünden geçti. [Dağıtım tarayıcı raporu](../.test-output/browser.json)

- [Gündüz, sağa çevrilmiş ön tekerlekler](../.test-output/pilot/sedan-gunduz-yan.png)
- [Gece, ön farlar](../.test-output/pilot/sedan-gece-on.png)
- [Gece, fren lambaları](../.test-output/pilot/sedan-gece-fren.png)
