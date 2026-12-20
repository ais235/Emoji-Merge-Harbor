# Переводы: глоссарий и правила

Перевод устроен в `src/i18n/index.ts`: ключ — русская строка, словари — `src/i18n/<язык>/**/*.json`
(`{"русская строка": "English string"}`). Полноту держит `npx tsx scripts/check-i18n.ts`.

Ниже — английский; остальные языки — таблицей в конце, тон и длина у них те же.

## Тон

Уютная казуальная игра о внучке, которая восстанавливает бабушкино кафе в приморском
городке. Тёплый, простой, разговорный английский (американское написание). Шутки и
интонацию сохранять, дословность — нет. Реплики героев звучат как живая речь.

## Длина

- `label` мебели и короткие подписи — 1–2 слова, не длиннее русского.
- Названия предметов цепочек (на карточках заказов) — до ~18 знаков.
- `description` мебели — короткая строка под карточкой, до ~32 знаков.
- Реплики (`line`, `text`) — одна-две фразы, можно короче русского.
- Параметры в фигурных скобках (`{n}`, `{name}`) переносить как есть.

## Имена

| Русское | Английское | Кто |
|---|---|---|
| Лена | Lena | героиня, внучка |
| Том | Tom | сосед с гаражом |
| Незнакомка | The Stranger | до того, как назвалась |
| Вера | Vera | бабушкина подруга и совладелица |
| Нина | Nina | флорист |
| Гриша | Grisha | пекарь |
| Зоя | Zoya | почтальонша |
| Лев | Lev | музыкант |
| Ося | Osya | капитан |
| Тамара | Tamara | повариха |
| Пётр Ильич | Pyotr Ilyich | смотритель маяка |
| Ольга / мама | Olga / Mom | мама Лены |
| бабушка | Grandma | (с большой буквы, как имя) |

Названия городских мест — описательно по-английски: «Рыбный ряд» → Fish Row,
«Набережная» → Embankment, «Маяк» → Lighthouse, «Маяк ночью» → Lighthouse at Night.

## Термины игры

| Русское | Английское |
|---|---|
| заказ | order |
| монеты | coins |
| энергия | energy |
| опыт | XP |
| уровень, ур. | level, Lv. |
| генератор / источник предметов | generator |
| слияние, соединить | merge |
| ящик | crate |
| паутина | cobweb |
| склад | storage |
| улучшения (магазин) | Upgrades |
| коллекция | Collection |
| задания (дня) | (daily) tasks |
| Дом (экран) | Home |
| комната | room |
| обставить, мебель | furnish, furniture |
| ремонт / восстановление кафе | restoration |
| слава кафе | Café fame |
| настроение комнаты | room mood |

## Остальные языки

Обращение к игроку — на «ты»: es «tú» (нейтральный латиноамериканский), pt-BR «você», de «du»,
fr «tu», tr «sen». Лена говорит старшим героям «вы» (usted / Sie / vous / siz), Тому и маме — «ты».

| Русское | es | pt-BR | de | fr | tr |
|---|---|---|---|---|---|
| заказ | pedido | pedido | Bestellung | commande | sipariş |
| монеты | monedas | moedas | Münzen | pièces | altın |
| энергия | energía | energia | Energie | énergie | enerji |
| уровень, ур. | nivel, Nv. | nível, Nv. | Level, Lv. | niveau, Niv. | seviye, Sv. |
| генератор | generador | gerador | Generator | générateur | üretici |
| соединить | fusionar | combinar | verbinden | fusionner | birleştir |
| ящик | caja | caixote | Kiste | caisse | kutu |
| паутина | telaraña | teia | Spinnweben | toile d’araignée | örümcek ağı |
| склад | almacén | depósito | Lager | réserve | depo |
| улучшения | mejoras | melhorias | Upgrades | améliorations | geliştirmeler |
| коллекция | colección | coleção | Sammlung | collection | koleksiyon |
| задания дня | misiones diarias | tarefas diárias | Tagesaufgaben | missions du jour | günlük görevler |
| Дом (экран) | Casa | Casa | Haus | Accueil | Ev |
| комната | sala | cômodo | Raum | lieu (pièce — это монета) | oda |
| слава кафе | fama del café | fama do café | Café-Ruhm | renommée du café | kafenin ünü |
| настроение | ambiente | clima | Raumstimmung | ambiance | odanın havası |
| Отдать | Entregar | Entregar | Abgeben | Servir | Ver |
| Незнакомка | La Desconocida | A Desconhecida | Die Fremde | L’Inconnue | Yabancı Kadın |
| Гриша, Зоя | Grisha, Zoya | Grisha, Zoya | Grischa, Zoja | Gricha, Zoïa | Grişa, Zoya |
| Лев, Ося | Lev, Osya | Lev, Osya | Lew, Osja | Lev, Ossia | Lev, Osya |
| Пётр Ильич | Piotr Ilich | Piotr Ilitch | Pjotr Iljitsch | Piotr Ilitch | Pyotr İlyiç |

Падеж к параметру `{name}` не приклеивать (турецкий): слово может быть любым, гармония
гласных сломается. Французский — с неразрывным пробелом перед `! ? : ;` и внутри « ».
