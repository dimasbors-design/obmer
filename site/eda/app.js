// «Я то что я ЕМ» — интерфейс. Данные лежат только в телефоне (IndexedDB), копия — файлом.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var E = window.EDA;

  // ---------- тексты RU / UK ----------
  var TX = {
    ru: {
      title: 'Я то что я ЕМ', tabScan: 'Скан', tabHist: 'Каталог', tabCal: 'Калории', tabFam: 'Семья', tabSet: 'Настройки', back: '‹ Назад',
      camStart: 'Включить камеру', camStop: '⏹ Стоп', camAuto: 'Камера выключилась сама через минуту, чтобы не садить батарею. Нажмите, чтобы включить снова.', camHint: 'Наведите на штрихкод товара', camAsk: 'Разрешите доступ к камере, когда телефон спросит.',
      camNo: 'Камера недоступна. Введите цифры штрихкода или сфотографируйте его.', codePh: 'Цифры штрихкода', photoCode: '📸 Сфотографировать штрихкод',
      recent: 'Недавние', noRecent: 'Здесь появятся отсканированные товары.', looking: 'Ищу товар…', notFoundPhoto: 'На фото не нашёл штрихкод. Снимите ближе и ровнее.',
      badCode: 'Похоже, цифры введены с ошибкой (не сходится контрольная цифра). Проверьте.', offline: 'Нет интернета: искать можно только в своей базе.',
      notFound: 'Товара нет ни в одной открытой базе.', addIt: 'Добавить в свою базу', srcOff: 'Open Food Facts', srcObf: 'Open Beauty Facts', srcOpf: 'Open Products Facts', srcOwn: 'своя база',
      codeReg: 'Штрихкод зарегистрирован: ', codeRegNote: '(страна регистрации кода, не обязательно страна производства)',
      vGood: '🟢 Можно часто', vSome: '🟡 Иногда', vAvoid: '🔴 Лучше не брать', vNone: 'Мало данных для оценки', why: 'Почему: ',
      forFamily: 'Для семьи', allOk: 'Для профилей семьи особых предупреждений нет.', noProfiles: 'Добавьте членов семьи во вкладке «Семья», и здесь появятся личные предупреждения.',
      notMedical: 'Это общие подсказки по открытым данным, не медицинский совет.',
      composition: 'Состав', compNone: 'Состав не указан. Можно дополнить: «Изменить».', tapHint: 'Нажмите на ингредиент, чтобы прочитать пояснение.',
      unknownIng: 'нет в справочнике', unknownCnt: 'Не распознано ингредиентов: ', additives: 'Добавки', noAdd: 'Пищевых добавок (E) не найдено.',
      nutr: 'Пищевая ценность на 100 г', kcal: 'Энергия', protein: 'Белки', fat: 'Жиры', sat: 'в т.ч. насыщенные', carbs: 'Углеводы', sugars: 'в т.ч. сахара', fiber: 'Клетчатка', salt: 'Соль',
      low: 'мало', mid: 'средне', high: 'много', nsCalc: 'посчитано приложением', novaT: 'NOVA', nova1: 'не обработан', nova2: 'кулинарный ингредиент', nova3: 'обработанный', nova4: 'сильно переработанный',
      good: '⭐ Хороший', bad: '🚫 Больше не брать', ate: '🍽 Съел', compare: '⚖️ Сравнить', edit: '✏️ Изменить', delOwn: 'Удалить из своей базы', price: '💰 Где купить и цены',
      priceHint: 'Откроется поиск в браузере. Цены прямо в приложении появятся во второй версии с домашним сервером.',
      nonFood: 'Это не продукт питания. Разбор 🟢🟡🔴 сделан только для еды, состав показан как есть.',
      lvl0: 'обычный', lvl1: 'стоит знать', lvl2: 'лучше избегать', mayContain: 'Может содержать следы: ',
      addTitle: 'Новый товар', editTitle2: 'Изменить товар', addHint: 'Обязательно только название, остальное по желанию. Сфотографируйте лицевую сторону, состав и таблицу. Текст можно скопировать с фото (на iPhone: нажать на фото и удерживать текст; на Android: Google Lens) и вставить сюда.',
      code: 'Штрихкод', kind: 'Что это', kFood: '🍎 Еда', kBeauty: '🧴 Косметика', kHome: '🧽 Бытовое', name: 'Название', brand: 'Марка', qty: 'Вес / объём', front: 'Фото лицевой стороны', takePhoto: '📸 Сфотографировать',
      ingr: 'Состав (как на упаковке)', ocrIngr: '🔎 Распознать состав с фото', ocrHint: 'Распознавание бесплатное и работает в телефоне; первый раз загрузит около 9 МБ. Проверьте текст после распознавания.',
      nutrL: 'На 100 г (как в таблице)', ocrNutr: '🔎 Распознать таблицу с фото', save: 'Сохранить', saved: 'Сохранено', needName: 'Укажите название',
      ocrLoad: 'Загружаю распознаватель…', ocrRun: 'Распознаю текст… ', ocrDone: 'Готово. Проверьте и поправьте текст.', ocrFail: 'Не получилось распознать: ', nutrFound: 'Нашёл значений: ',
      ai: 'Распознать через ИИ', aiHint: 'Выберите 2–4 фото: лицевая сторона, состав, таблица. Платно: около 2–5 центов за товар с вашего ключа.', aiBtn: '📸 Выбрать фото для ИИ',
      aiRun: 'Отправляю фото ИИ…', aiDone: 'ИИ заполнил поля. Проверьте перед сохранением.', aiFail: 'ИИ не ответил: ',
      hist: 'Каталог товаров', secAll: 'Все разделы', sortDate: 'Сначала новые', sortName: 'По названию', sortMark: 'Сначала ⭐', catL: 'Раздел', catAuto: 'Определить само', catChange: 'изменить', catPick: 'В какой раздел положить', more: '🔎 Подробнее', moreT: 'Подробнее о товаре', mBase: 'Страница товара в открытой базе', mWeb: 'Google: всё о товаре', mRev: 'Google: отзывы', mHow: 'Google: инструкция, как пользоваться', mAlt: 'Google: чем заменить', aiRec: '🤖 Рекомендации ИИ', aiRecHint: 'Что это, как пользоваться и хранить, кому осторожно, чем заменить. Около 1 цента с вашего ключа.', aiRecRun: 'Спрашиваю ИИ…', aiRecT: '🤖 Рекомендации', aiRecNote: 'Общие советы, не медицинская рекомендация.', aiRecDel: 'Убрать', fAll: 'Все', fGood: '⭐ Хорошие', fBad: '🚫 Больше не брать', fOwn: '✍️ Своя база', search: 'Поиск по названию', cmpMode: '⚖️ Сравнить два', cmpPick: 'Выберите два товара', cmpCancel: 'Отмена',
      histEmpty: 'Пока пусто.', cmpT: 'Сравнение', verdict: 'Вывод', addCnt: 'Добавок E', redCnt: 'Лучше избегать', per100: 'на 100 г',
      cal: 'Калории', today: 'Сегодня', norm: 'Норма', eaten: 'Съедено', left: 'Осталось', over: 'Перебор', calEmpty: 'Записей за день нет. Отсканируйте продукт и нажмите «Съел».',
      addManual: 'Добавить вручную', mName: 'Что съели', mGr: 'Граммы', mKcal: 'Ккал на 100 г', add: 'Добавить', who: 'Кто съел', grams: 'Сколько граммов', calNoNorm: 'Укажите в профиле дату рождения, вес и рост, чтобы посчитать норму.',
      calHint: 'Норма — ориентир по формуле Миффлина — Сан Жеора с учётом активности. Детям — по возрастным нормам.',
      noKcal: 'У товара нет калорийности. Дополните таблицу: «Изменить».', needPerson: 'Сначала добавьте человека во вкладке «Семья».',
      fam: 'Семья', famHint: 'У каждого свой профиль. Предупреждения в карточке товара показываются для всех сразу.', addPerson: '+ Добавить человека', person: 'Профиль',
      pName: 'Имя', pBirth: 'Месяц и год рождения', pSex: 'Пол', male: 'мужской', female: 'женский', pW: 'Вес, кг', pH: 'Рост, см', pAct: 'Активность',
      act1: 'сидячий образ жизни', act2: 'немного движения', act3: 'спорт 3–5 раз в неделю', act4: 'много физической работы', pKcal: 'Своя норма ккал (если знаете)',
      pCond: 'Состояния здоровья', pAll: 'Аллергии', cDiab: 'Диабет', cPress: 'Давление', cLact: 'Лактоза', cGlut: 'Глютен (целиакия)', cAsth: 'Астма (сульфиты)', cPku: 'Фенилкетонурия',
      pHint: 'Дети до 3 лет определяются по дате рождения автоматически. Подсказки общие, решение за вами и врачом.', del: 'Удалить', confirmDel: 'Удалить?',
      set: 'Настройки', lang: 'Язык', aiSet: 'ИИ для распознавания фото (необязательно)', aiSetHint: 'Без ключа всё работает бесплатно. Ключ берётся на console.anthropic.com, хранится только в этом телефоне. Поставьте там месячный лимит трат.',
      key: 'Ключ Claude API', model: 'Модель', keySave: 'Сохранить ключ', keySaved: 'Ключ сохранён', backup: 'Копия и перенос', backupHint: 'Файл с вашей базой, семьёй, списками и дневником. Откройте его на другом телефоне кнопкой «Загрузить». Ключ ИИ в файл не попадает.',
      exp: '📤 Сохранить копию', imp: '📥 Загрузить копию', impDone: 'Загружено: ', products: 'товаров',
      about: 'Данные о товарах: Open Food Facts, Open Beauty Facts, Open Products Facts (открытые базы, лицензия ODbL). Оценки Nutri-Score и NOVA из базы или посчитаны приложением. Справочник добавок по позициям EFSA и ВОЗ. Приложение — подсказчик, не врач.',
      kindFood: 'еда', kindBeauty: 'косметика', kindHome: 'бытовое', noBarcode: '✍️ Добавить товар без штрихкода', noCode: 'без штрихкода', unHist: '🗑 Убрать из истории', unHistOk: 'Убрано из истории', codeOpt: 'Штрихкод (если нет — оставьте пустым)', gPrice: 'Google: поиск по штрихкоду', gShop: 'Google Покупки', ateOk: 'Записано в дневник', unnamed: 'Без названия'
    },
    uk: {
      title: 'Я то що я ЇМ', tabScan: 'Скан', tabHist: 'Каталог', tabCal: 'Калорії', tabFam: 'Сім\'я', tabSet: 'Налаштування', back: '‹ Назад',
      camStart: 'Увімкнути камеру', camStop: '⏹ Стоп', camAuto: 'Камера вимкнулася сама через хвилину, щоб не садити батарею. Натисніть, щоб увімкнути знову.', camHint: 'Наведіть на штрихкод товару', camAsk: 'Дозвольте доступ до камери, коли телефон запитає.',
      camNo: 'Камера недоступна. Введіть цифри штрихкоду або сфотографуйте його.', codePh: 'Цифри штрихкоду', photoCode: '📸 Сфотографувати штрихкод',
      recent: 'Нещодавні', noRecent: 'Тут з\'являться відскановані товари.', looking: 'Шукаю товар…', notFoundPhoto: 'На фото не знайшов штрихкод. Зніміть ближче і рівніше.',
      badCode: 'Схоже, цифри введені з помилкою (не сходиться контрольна цифра). Перевірте.', offline: 'Немає інтернету: шукати можна лише у своїй базі.',
      notFound: 'Товару немає в жодній відкритій базі.', addIt: 'Додати у свою базу', srcOff: 'Open Food Facts', srcObf: 'Open Beauty Facts', srcOpf: 'Open Products Facts', srcOwn: 'своя база',
      codeReg: 'Штрихкод зареєстровано: ', codeRegNote: '(країна реєстрації коду, не обов\'язково країна виробництва)',
      vGood: '🟢 Можна часто', vSome: '🟡 Іноді', vAvoid: '🔴 Краще не брати', vNone: 'Замало даних для оцінки', why: 'Чому: ',
      forFamily: 'Для родини', allOk: 'Для профілів родини особливих попереджень немає.', noProfiles: 'Додайте членів родини у вкладці «Сім\'я», і тут з\'являться особисті попередження.',
      notMedical: 'Це загальні підказки за відкритими даними, не медична порада.',
      composition: 'Склад', compNone: 'Склад не вказано. Можна доповнити: «Змінити».', tapHint: 'Натисніть на інгредієнт, щоб прочитати пояснення.',
      unknownIng: 'немає в довіднику', unknownCnt: 'Не розпізнано інгредієнтів: ', additives: 'Добавки', noAdd: 'Харчових добавок (E) не знайдено.',
      nutr: 'Харчова цінність на 100 г', kcal: 'Енергія', protein: 'Білки', fat: 'Жири', sat: 'у т.ч. насичені', carbs: 'Вуглеводи', sugars: 'у т.ч. цукри', fiber: 'Клітковина', salt: 'Сіль',
      low: 'мало', mid: 'середньо', high: 'багато', nsCalc: 'пораховано застосунком', novaT: 'NOVA', nova1: 'не оброблений', nova2: 'кулінарний інгредієнт', nova3: 'оброблений', nova4: 'сильно перероблений',
      good: '⭐ Добрий', bad: '🚫 Більше не брати', ate: '🍽 З\'їв', compare: '⚖️ Порівняти', edit: '✏️ Змінити', delOwn: 'Видалити зі своєї бази', price: '💰 Де купити і ціни',
      priceHint: 'Відкриється пошук у браузері. Ціни прямо в застосунку з\'являться в другій версії з домашнім сервером.',
      nonFood: 'Це не продукт харчування. Розбір 🟢🟡🔴 зроблено лише для їжі, склад показано як є.',
      lvl0: 'звичайний', lvl1: 'варто знати', lvl2: 'краще уникати', mayContain: 'Може містити сліди: ',
      addTitle: 'Новий товар', editTitle2: 'Змінити товар', addHint: 'Обов\'язкова лише назва, решта за бажанням. Сфотографуйте лицьовий бік, склад і таблицю. Текст можна скопіювати з фото (на iPhone: натиснути на фото й утримувати текст; на Android: Google Lens) і вставити сюди.',
      code: 'Штрихкод', kind: 'Що це', kFood: '🍎 Їжа', kBeauty: '🧴 Косметика', kHome: '🧽 Побутове', name: 'Назва', brand: 'Марка', qty: 'Вага / об\'єм', front: 'Фото лицьового боку', takePhoto: '📸 Сфотографувати',
      ingr: 'Склад (як на упаковці)', ocrIngr: '🔎 Розпізнати склад з фото', ocrHint: 'Розпізнавання безкоштовне і працює в телефоні; перший раз завантажить близько 9 МБ. Перевірте текст після розпізнавання.',
      nutrL: 'На 100 г (як у таблиці)', ocrNutr: '🔎 Розпізнати таблицю з фото', save: 'Зберегти', saved: 'Збережено', needName: 'Вкажіть назву',
      ocrLoad: 'Завантажую розпізнавач…', ocrRun: 'Розпізнаю текст… ', ocrDone: 'Готово. Перевірте й виправте текст.', ocrFail: 'Не вдалося розпізнати: ', nutrFound: 'Знайшов значень: ',
      ai: 'Розпізнати через ШІ', aiHint: 'Виберіть 2–4 фото: лицьовий бік, склад, таблиця. Платно: близько 2–5 центів за товар з вашого ключа.', aiBtn: '📸 Вибрати фото для ШІ',
      aiRun: 'Надсилаю фото ШІ…', aiDone: 'ШІ заповнив поля. Перевірте перед збереженням.', aiFail: 'ШІ не відповів: ',
      hist: 'Каталог товарів', secAll: 'Усі розділи', sortDate: 'Спочатку нові', sortName: 'За назвою', sortMark: 'Спочатку ⭐', catL: 'Розділ', catAuto: 'Визначити самостійно', catChange: 'змінити', catPick: 'У який розділ покласти', more: '🔎 Детальніше', moreT: 'Детальніше про товар', mBase: 'Сторінка товару у відкритій базі', mWeb: 'Google: усе про товар', mRev: 'Google: відгуки', mHow: 'Google: інструкція, як користуватися', mAlt: 'Google: чим замінити', aiRec: '🤖 Поради ШІ', aiRecHint: 'Що це, як користуватися і зберігати, кому обережно, чим замінити. Близько 1 цента з вашого ключа.', aiRecRun: 'Питаю ШІ…', aiRecT: '🤖 Поради', aiRecNote: 'Загальні поради, не медична рекомендація.', aiRecDel: 'Прибрати', fAll: 'Усі', fGood: '⭐ Добрі', fBad: '🚫 Більше не брати', fOwn: '✍️ Своя база', search: 'Пошук за назвою', cmpMode: '⚖️ Порівняти два', cmpPick: 'Виберіть два товари', cmpCancel: 'Скасувати',
      histEmpty: 'Поки порожньо.', cmpT: 'Порівняння', verdict: 'Висновок', addCnt: 'Добавок E', redCnt: 'Краще уникати', per100: 'на 100 г',
      cal: 'Калорії', today: 'Сьогодні', norm: 'Норма', eaten: 'З\'їдено', left: 'Залишилось', over: 'Перебір', calEmpty: 'Записів за день немає. Відскануйте продукт і натисніть «З\'їв».',
      addManual: 'Додати вручну', mName: 'Що з\'їли', mGr: 'Грами', mKcal: 'Ккал на 100 г', add: 'Додати', who: 'Хто з\'їв', grams: 'Скільки грамів', calNoNorm: 'Вкажіть у профілі дату народження, вагу і зріст, щоб порахувати норму.',
      calHint: 'Норма — орієнтир за формулою Міффліна — Сан Жеора з урахуванням активності. Дітям — за віковими нормами.',
      noKcal: 'У товару немає калорійності. Доповніть таблицю: «Змінити».', needPerson: 'Спочатку додайте людину у вкладці «Сім\'я».',
      fam: 'Сім\'я', famHint: 'У кожного свій профіль. Попередження в картці товару показуються для всіх одразу.', addPerson: '+ Додати людину', person: 'Профіль',
      pName: 'Ім\'я', pBirth: 'Місяць і рік народження', pSex: 'Стать', male: 'чоловіча', female: 'жіноча', pW: 'Вага, кг', pH: 'Зріст, см', pAct: 'Активність',
      act1: 'сидячий спосіб життя', act2: 'трохи руху', act3: 'спорт 3–5 разів на тиждень', act4: 'багато фізичної роботи', pKcal: 'Своя норма ккал (якщо знаєте)',
      pCond: 'Стан здоров\'я', pAll: 'Алергії', cDiab: 'Діабет', cPress: 'Тиск', cLact: 'Лактоза', cGlut: 'Глютен (целіакія)', cAsth: 'Астма (сульфіти)', cPku: 'Фенілкетонурія',
      pHint: 'Діти до 3 років визначаються за датою народження автоматично. Підказки загальні, рішення за вами і лікарем.', del: 'Видалити', confirmDel: 'Видалити?',
      set: 'Налаштування', lang: 'Мова', aiSet: 'ШІ для розпізнавання фото (необов\'язково)', aiSetHint: 'Без ключа все працює безкоштовно. Ключ береться на console.anthropic.com, зберігається лише в цьому телефоні. Поставте там місячний ліміт витрат.',
      key: 'Ключ Claude API', model: 'Модель', keySave: 'Зберегти ключ', keySaved: 'Ключ збережено', backup: 'Копія і перенесення', backupHint: 'Файл з вашою базою, родиною, списками і щоденником. Відкрийте його на іншому телефоні кнопкою «Завантажити». Ключ ШІ у файл не потрапляє.',
      exp: '📤 Зберегти копію', imp: '📥 Завантажити копію', impDone: 'Завантажено: ', products: 'товарів',
      about: 'Дані про товари: Open Food Facts, Open Beauty Facts, Open Products Facts (відкриті бази, ліцензія ODbL). Оцінки Nutri-Score і NOVA з бази або пораховані застосунком. Довідник добавок за позиціями EFSA і ВООЗ. Застосунок — підказувач, не лікар.',
      kindFood: 'їжа', kindBeauty: 'косметика', kindHome: 'побутове', noBarcode: '✍️ Додати товар без штрихкоду', noCode: 'без штрихкоду', unHist: '🗑 Прибрати з історії', unHistOk: 'Прибрано з історії', codeOpt: 'Штрихкод (якщо немає — залиште порожнім)', gPrice: 'Google: пошук за штрихкодом', gShop: 'Google Покупки', ateOk: 'Записано в щоденник', unnamed: 'Без назви'
    }
  };
  var S = {lang: 'ru', apiKey: '', model: 'claude-opus-5-5'};
  function T(k) { return (TX[S.lang] || TX.ru)[k] || TX.ru[k] || k; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;'}[c]; }); }
  function fmt(v) { return v == null || isNaN(v) ? '—' : E.fmt(v); }

  // ---------- хранилище ----------
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (ok, no) {
      var r = indexedDB.open('ya-em', 1);
      r.onupgradeneeded = function () { var d = r.result; d.createObjectStore('products', {keyPath: 'code'}); d.createObjectStore('kv'); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
    });
    return dbp;
  }
  function tx(store, mode, fn) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction(store, mode), s = t.objectStore(store), res = fn(s); t.oncomplete = function () { ok(res && typeof res === 'object' && 'readyState' in res ? res.result : res); }; t.onerror = function () { no(t.error); }; }); }); }
  function kvGet(k, def) { return tx('kv', 'readonly', function (s) { return s.get(k); }).then(function (v) { return v === undefined ? def : v; }); }
  function kvSet(k, v) { return tx('kv', 'readwrite', function (s) { s.put(v, k); }); }
  function fixP(p) { if (p) ['name', 'brand', 'quantity', 'ingredients'].forEach(function (k) { if (p[k] && p[k].indexOf('&') >= 0) p[k] = E.decodeEnt(p[k]); }); return p; }
  function pGet(code) { return tx('products', 'readonly', function (s) { return s.get(code); }).then(fixP); }
  function pPut(p) { return tx('products', 'readwrite', function (s) { s.put(p); }); }
  function pDel(code) { return tx('products', 'readwrite', function (s) { s.delete(code); }); }
  function pAll() { return tx('products', 'readonly', function (s) { return s.getAll(); }).then(function (a) { return (a || []).map(fixP); }); }

  var profiles = [], marks = {}, history = [], diary = {};
  function saveProfiles() { return kvSet('profiles', profiles); }
  function saveMarks() { return kvSet('marks', marks); }
  function saveHistory() { return kvSet('history', history); }
  function saveDiary() { return kvSet('diary', diary); }
  function saveSettings() { return kvSet('settings', S); }

  // ---------- навигация ----------
  var stack = [], cur = 'v-scan';
  function show(id, push) {
    if (push !== false && cur !== id) stack.push(cur);
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('on', v.id === id); });
    cur = id; window.scrollTo(0, 0);
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === id); });
    if (id !== 'v-scan') stopCam();
  }
  function back() { show(stack.pop() || 'v-scan', false); refreshCurrent(); }
  function refreshCurrent() { if (cur === 'v-scan') renderRecent(); if (cur === 'v-hist') renderHist(); if (cur === 'v-cal') renderCal(); if (cur === 'v-fam') renderFam(); }
  function toast(t) { var el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 2600); }
  function sheet(html) { $('sheetBox').innerHTML = html; $('sheet').classList.add('on'); }
  function closeSheet() { $('sheet').classList.remove('on'); }
  $('sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet') closeSheet(); });

  // ---------- камера и штрихкод ----------
  var stream = null, timer = null, autoOff = null, lastCode = '', lastCnt = 0, zx = null, native = null;
  function loadScript(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error('load ' + src)); }; document.head.appendChild(s); }); }
  function getDecoder() {
    if (native || zx) return Promise.resolve();
    var tryNative = ('BarcodeDetector' in window) ? window.BarcodeDetector.getSupportedFormats().then(function (f) {
      if (f.indexOf('ean_13') >= 0) native = new window.BarcodeDetector({formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e']});
    }).catch(function () {}) : Promise.resolve();
    return tryNative.then(function () {
      if (native) return;
      return loadScript('vendor/zxing-reader.js').then(function () {
        zx = window.ZXingWASM;
        zx.prepareZXingModule({overrides: {locateFile: function (p, prefix) { return p.slice(-5) === '.wasm' ? new URL('vendor/zxing_reader.wasm', location.href).href : prefix + p; }}, fireImmediately: true});
      });
    });
  }
  function decode(src) {
    if (native) return native.detect(src).then(function (r) { return r.map(function (x) { return x.rawValue; }); });
    return zx.readBarcodes(src, {formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1}).then(function (r) { return r.filter(function (x) { return x.isValid; }).map(function (x) { return x.text; }); });
  }
  function startCam() {
    $('camHint').textContent = T('camAsk');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('camHint').textContent = T('camNo'); return; }
    Promise.all([navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}}, audio: false}), getDecoder()]).then(function (r) {
      stream = r[0];
      $('cam').innerHTML = '<video playsinline muted autoplay></video><div class="frame"></div><div class="line"></div><div class="msg">' + esc(T('camHint')) + '</div><button class="camstop" id="btnCamStop">' + esc(T('camStop')) + '</button>';
      $('btnCamStop').onclick = stopCam;
      autoOff = setTimeout(function () { stopCam(); $('camHint').textContent = T('camAuto'); }, 60000);
      var v = $('cam').querySelector('video'); v.srcObject = stream; v.play().catch(function () {});
      var c = document.createElement('canvas'), ctx = c.getContext('2d', {willReadFrequently: true}), busy = false;
      lastCode = ''; lastCnt = 0;
      timer = setInterval(function () {
        if (busy || !v.videoWidth) return;
        busy = true;
        var w = v.videoWidth, h = v.videoHeight, cw = Math.round(w * 0.8), ch = Math.round(h * 0.45);
        c.width = cw; c.height = ch; ctx.drawImage(v, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
        var src = native ? c : ctx.getImageData(0, 0, cw, ch);
        decode(src).then(function (codes) {
          var code = (codes[0] || '').replace(/\D/g, '');
          if (code && E.eanValid(code)) {
            if (code === lastCode) lastCnt++; else { lastCode = code; lastCnt = 1; }
            if (lastCnt >= 2 || native) { if (navigator.vibrate) navigator.vibrate(80); stopCam(); openCode(code); }
          }
        }).catch(function () {}).then(function () { busy = false; });
      }, 220);
    }).catch(function (e) { $('camHint').textContent = T('camNo') + ' (' + (e && e.name || e) + ')'; });
  }
  function stopCam() {
    if (timer) { clearInterval(timer); timer = null; }
    if (autoOff) { clearTimeout(autoOff); autoOff = null; }
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; camIdle(); }
  }
  function camIdle() {
    $('cam').innerHTML = '<div class="camoff" id="camOff"><div style="font-size:44px">📷</div><button class="main" id="btnCam">' + esc(T('camStart')) + '</button><div class="small" id="camHint"></div></div>';
    $('btnCam').onclick = startCam;
  }
  $('btnCode').onclick = function () {
    var c = $('codeIn').value.replace(/\D/g, '');
    if (!c) return;
    if ((c.length === 8 || c.length >= 12) && !E.eanValid(c)) { $('scanStatus').textContent = T('badCode'); return; }
    openCode(c);
  };
  $('codeIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnCode').click(); });
  $('btnPhotoCode').onclick = function () { $('fileCode').click(); };
  $('btnNoCode').onclick = function () { stopCam(); openEdit({code: '', kind: 'food', own: true}); };
  $('fileCode').onchange = function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    $('scanStatus').textContent = T('looking');
    getDecoder().then(function () {
      if (native) return createImageBitmap(f).then(decode);
      return decode(f);
    }).then(function (codes) {
      var code = (codes[0] || '').replace(/\D/g, '');
      if (code) openCode(code); else $('scanStatus').textContent = T('notFoundPhoto');
    }).catch(function (e) { $('scanStatus').textContent = T('notFoundPhoto') + ' ' + (e.message || ''); });
  };

  // ---------- поиск товара ----------
  var BASES = [['food', 'https://world.openfoodfacts.org'], ['beauty', 'https://world.openbeautyfacts.org'], ['home', 'https://world.openproductsfacts.org']];
  var FIELDS = 'code,product_name,product_name_ru,product_name_uk,product_name_en,generic_name,brands,quantity,image_front_small_url,image_front_url,image_url,ingredients_text,ingredients_text_ru,ingredients_text_uk,ingredients_text_en,nutriments,nutriscore_grade,nova_group,allergens_tags,traces_tags,additives_tags,categories,countries,stores';
  function fetchJSON(url) { return fetch(url, {headers: {'Accept': 'application/json'}}).then(function (r) { if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status); return r.json(); }); }
  function lookupOnline(code) {
    var i = 0;
    function next() {
      if (i >= BASES.length) return null;
      var b = BASES[i++];
      return fetchJSON(b[1] + '/api/v2/product/' + code + '.json?fields=' + FIELDS).then(function (j) {
        if (j && j.status === 1 && j.product) { var p = E.fromOFF(j.product, b[0], S.lang); p.code = code; return p; }
        return next();
      });
    }
    return next();
  }
  function openCode(code) {
    $('codeIn').value = '';
    $('scanStatus').textContent = T('looking');
    pGet(code).then(function (local) {
      if (local && (local.own || local.edited)) return local;
      if (!navigator.onLine && local) return local;
      return lookupOnline(code).then(function (p) {
        if (p) { p.cached = true; return pPut(p).then(function () { return p; }); }
        return local || null;
      }).catch(function () {
        if (local) return local;
        $('scanStatus').textContent = T('offline');
        return {code: code, missing: true, offline: true};
      });
    }).then(function (p) {
      $('scanStatus').textContent = '';
      addHistory(code);
      renderProduct(p || {code: code, missing: true});
      show('v-product');
    });
  }
  function addHistory(code) {
    history = history.filter(function (h) { return h.code !== code; });
    history.unshift({code: code, t: Date.now()});
    if (history.length > 500) history.length = 500;
    saveHistory();
  }

  // ---------- карточка товара ----------
  var curP = null;
  function kindOf(p) { return p.kind || 'food'; }
  function catName(k) { var c = E.CATMAP[k]; return c ? c.icon + ' ' + (S.lang === 'uk' ? c.uk : c.ru) : ''; }
  function shortName(p) {
    var words = E.decodeEnt(p.name || '').replace(/["'«»„“”()\[\],.:;!?\/]+/g, ' ').replace(/\d+([.,]\d+)?\s*%/g, ' ').replace(/\d+([.,]\d+)?\s*(г|кг|мл|л|g|kg|ml|l)(?![a-zа-яіїє])/gi, ' ').split(/\s+/).filter(function (w) { return w.length > 1; });
    var brand = E.decodeEnt((p.brand || '').split(',')[0]).trim();
    return (brand ? [brand] : []).concat(words.filter(function (w) { return w.toLowerCase() !== brand.toLowerCase(); }).slice(0, brand ? 2 : 3)).join(' ');
  }
  function srcName(p) { return p.own ? T('srcOwn') : p.src === 'obf' ? T('srcObf') : p.src === 'opf' ? T('srcOpf') : T('srcOff'); }
  function dotCls(l) { return l === 0 ? 'd0' : l === 1 ? 'd1' : l === 2 ? 'd2' : 'dn'; }
  function renderProduct(p) {
    curP = p;
    var own = /^own-/.test(p.code), h = '', c = own ? null : E.gs1Country(p.code, S.lang);
    if (p.missing) {
      h += '<h1>' + esc(p.code) + '</h1>';
      if (c) h += '<div class="muted">' + esc(T('codeReg') + c.name) + ' ' + esc(T('codeRegNote')) + '</div>';
      h += '<div class="card">' + esc(p.offline ? T('offline') : T('notFound')) + '</div>';
      h += '<button class="main wide" id="pAdd">' + esc(T('addIt')) + '</button>';
      h += '<button class="wide" style="margin-top:10px" id="pUnHist">' + esc(T('unHist')) + '</button>';
      $('product').innerHTML = h;
      $('pAdd').onclick = function () { openEdit({code: p.code, kind: 'food', own: true}); };
      $('pUnHist').onclick = function () { history = history.filter(function (x) { return x.code !== p.code; }); saveHistory().then(function () { toast(T('unHistOk')); back(); }); };
      return;
    }
    var food = kindOf(p) === 'food';
    var an = E.analyze(p, S.lang);
    h += '<div class="row" style="align-items:flex-start">';
    var img = p.photo || p.image;
    h += img ? '<img src="' + esc(img) + '" style="width:92px;height:92px;object-fit:contain;border-radius:12px;background:#fff;flex:none">' : '<div class="thumb" style="width:92px;height:92px;font-size:40px">' + E.CATMAP[E.categoryOf(p)].icon + '</div>';
    h += '<div class="grow"><h2 style="margin:0 0 4px">' + esc(p.name || T('unnamed')) + '</h2><div class="muted">' + esc([p.brand, p.quantity].filter(Boolean).join(' · ')) + '</div>';
    h += '<div class="muted small">' + esc(own ? T('noCode') : p.code) + ' · ' + esc(srcName(p)) + '</div></div></div>';
    if (c) h += '<div class="muted small" style="margin-top:6px">' + esc(T('codeReg') + c.name) + ' ' + esc(T('codeRegNote')) + '</div>';
    h += '<div class="small" style="margin-top:6px">' + esc(T('catL')) + ': <b>' + esc(catName(E.categoryOf(p))) + '</b> <a href="#" id="pCat">' + esc(T('catChange')) + '</a></div>';

    if (food) {
      var vk = an.verdict || 'none';
      h += '<div class="verdict v-' + vk + '">' + esc({good: T('vGood'), sometimes: T('vSome'), avoid: T('vAvoid'), none: T('vNone')}[vk]);
      if (an.reasons.length) h += '<div class="why">' + esc(T('why')) + an.reasons.map(function (r) { return esc(r[1]); }).join('; ') + '</div>';
      h += '</div>';
      // семья
      h += '<h3>👨‍👩‍👧 ' + esc(T('forFamily')) + '</h3>';
      if (!profiles.length) h += '<div class="hint">' + esc(T('noProfiles')) + '</div>';
      else {
        var any = false;
        profiles.forEach(function (pr) {
          var w = E.warningsFor(pr, p, an, S.lang);
          w.forEach(function (x) { any = true; h += '<div class="warn ' + (x.lvl === 'warn' ? 'w' : 'n') + '"><b>' + esc(pr.name) + ':</b> ' + (x.lvl === 'warn' ? '⚠ ' : '') + esc(x.text) + '</div>'; });
        });
        if (!any) h += '<div class="warn" style="background:var(--gbg);color:var(--g)">' + esc(T('allOk')) + '</div>';
        h += '<div class="hint">' + esc(T('notMedical')) + '</div>';
      }
      // оценки
      h += '<div class="badges">';
      if (an.nutriscore && an.nutriscore.grade) h += '<span class="badge ns-' + an.nutriscore.grade + '">Nutri-Score ' + an.nutriscore.grade + (an.nutriscore.src === 'calc' ? '*' : '') + '</span>';
      if (an.nova && an.nova.group) h += '<span class="badge nv-' + an.nova.group + '">NOVA ' + an.nova.group + (an.nova.src === 'calc' ? '*' : '') + ' · ' + esc(T('nova' + an.nova.group)) + '</span>';
      h += '</div>';
      if ((an.nutriscore && an.nutriscore.src === 'calc') || (an.nova && an.nova.src === 'calc')) h += '<div class="hint">* ' + esc(T('nsCalc')) + '</div>';
      if (an.levels.length) {
        h += '<div class="lv">' + an.levels.map(function (l) { return '<div class="l' + l.level + '"><b>' + fmt(l.value) + '</b>' + esc(l.label) + '<br>' + esc([T('low'), T('mid'), T('high')][l.level]) + '</div>'; }).join('') + '</div>';
      }
    } else h += '<div class="card">' + esc(T('nonFood')) + '</div>';

    // кнопки
    var m = marks[p.code];
    h += '<div class="row wrap" style="margin:10px 0">';
    h += '<button class="sm' + (m === 'good' ? ' main' : '') + '" id="mGood">' + esc(T('good')) + '</button>';
    h += '<button class="sm' + (m === 'bad' ? ' bad' : '') + '" id="mBad">' + esc(T('bad')) + '</button>';
    if (food) h += '<button class="sm" id="pAte">' + esc(T('ate')) + '</button>';
    h += '<button class="sm" id="pCmp">' + esc(T('compare')) + '</button>';
    h += '<button class="sm" id="pPrice">' + esc(T('price')) + '</button>';
    h += '<button class="sm" id="pEdit">' + esc(T('edit')) + '</button>';
    h += '<button class="sm" id="pMore">' + esc(T('more')) + '</button>';
    h += '</div>';
    if (p.aiNote) h += '<h3>' + esc(T('aiRecT')) + '</h3><div class="card small" style="white-space:pre-wrap">' + esc(p.aiNote) + '<div class="muted small" style="margin-top:6px">' + esc(T('aiRecNote')) + ' <a href="#" id="pAiDel">' + esc(T('aiRecDel')) + '</a></div></div>';

    // состав
    h += '<h3>' + esc(T('composition')) + '</h3>';
    if (!p.ingredients) h += '<div class="hint">' + esc(T('compNone')) + '</div>';
    else if (!food) h += '<div class="card small">' + esc(p.ingredients) + '</div>';
    else {
      h += '<div class="hint">' + esc(T('tapHint')) + '</div><div class="card" id="ingList">';
      an.items.forEach(function (r) {
        if (r.trace) { h += '<div class="ing"><div class="t"><span class="dot dn"></span><span class="nm muted">' + esc(r.raw) + '</span></div></div>'; return; }
        var lvlT = r.lvl == null ? T('unknownIng') : T('lvl' + r.lvl);
        h += '<div class="ing' + (r.level ? ' sub' : '') + '"><div class="t"><span class="dot ' + dotCls(r.lvl) + '"></span><span class="nm">' + esc(r.name) + '</span><span class="muted small">' + esc(lvlT) + '</span></div>';
        if (r.name !== r.raw) h += '<div class="raw" style="margin-left:21px">' + esc(r.raw) + '</div>';
        var nt = [r.cat ? r.cat[0].toUpperCase() + r.cat.slice(1) + '.' : '', r.note || ''].filter(Boolean).join(' ');
        if (r.more) nt += ' + ' + r.more.join(', ');
        if (nt) h += '<div class="nt">' + esc(nt) + '</div>';
        h += '</div>';
      });
      h += '</div>';
      if (an.unknown) h += '<div class="hint">' + esc(T('unknownCnt')) + an.unknown + '</div>';
      // добавки
      h += '<h3>' + esc(T('additives')) + '</h3>';
      if (!an.additives.length) h += '<div class="hint">' + esc(T('noAdd')) + '</div>';
      else h += '<div class="card">' + an.additives.map(function (x) {
        var a = x.add; if (!a) return '<div class="kv"><span><span class="dot dn"></span> ' + esc(x.code) + '</span></div>';
        return '<div class="ing"><div class="t"><span class="dot ' + dotCls(a.lvl) + '"></span><span class="nm"><b>' + esc(a.code) + '</b> ' + esc(S.lang === 'uk' ? a.uk : a.ru) + '</span><span class="muted small">' + esc(S.lang === 'uk' ? a.catUk : a.catRu) + '</span></div><div class="nt">' + esc(S.lang === 'uk' ? a.noteUk : a.noteRu) + '</div></div>';
      }).join('') + '</div>';
    }
    // пищевая ценность
    var n = p.nutr || {};
    if (food && Object.keys(n).some(function (k) { return n[k] != null; })) {
      h += '<h3>' + esc(T('nutr')) + '</h3><table class="nut card">';
      [['kcal', ' ккал'], ['protein', ' г'], ['fat', ' г'], ['sat', ' г'], ['carbs', ' г'], ['sugars', ' г'], ['fiber', ' г'], ['salt', ' г']].forEach(function (x) {
        if (n[x[0]] != null) h += '<tr><td>' + esc(T(x[0])) + '</td><td><b>' + fmt(n[x[0]]) + '</b>' + x[1] + '</td></tr>';
      });
      h += '</table>';
    }
    h += '<button class="wide" style="margin-top:14px" id="pUnHist">' + esc(T('unHist')) + '</button>';
    if (p.own || p.edited) h += '<button class="bad wide" style="margin-top:8px" id="pDel">' + esc(T('delOwn')) + '</button>';
    $('product').innerHTML = h;

    document.querySelectorAll('#product .ing').forEach(function (el) { el.onclick = function () { el.classList.toggle('open'); }; });
    $('mGood').onclick = function () { setMark(p.code, 'good'); };
    $('mBad').onclick = function () { setMark(p.code, 'bad'); };
    if ($('pAte')) $('pAte').onclick = function () { ateSheet(p); };
    $('pCmp').onclick = function () { cmpFirst = p.code; show('v-hist'); cmpMode = true; renderHist(); };
    $('pPrice').onclick = function () { priceSheet(p); };
    $('pEdit').onclick = function () { openEdit(JSON.parse(JSON.stringify(p))); };
    $('pMore').onclick = function () { moreSheet(p); };
    $('pCat').onclick = function (e) { e.preventDefault(); catSheet(p); };
    if ($('pAiDel')) $('pAiDel').onclick = function (e) { e.preventDefault(); delete p.aiNote; pPut(p).then(function () { renderProduct(p); }); };
    $('pUnHist').onclick = function () {
      history = history.filter(function (x) { return x.code !== p.code; }); delete marks[p.code];
      Promise.all([saveHistory(), saveMarks(), (p.own || p.edited) ? null : pDel(p.code)]).then(function () { toast(T('unHistOk')); back(); });
    };
    if ($('pDel')) $('pDel').onclick = function () { if (!confirm(T('confirmDel'))) return; history = history.filter(function (x) { return x.code !== p.code; }); saveHistory(); pDel(p.code).then(function () { back(); }); };
  }
  function setMark(code, m) {
    if (marks[code] === m) delete marks[code]; else marks[code] = m;
    saveMarks(); renderProduct(curP);
  }
  function priceSheet(p) {
    // короткий запрос: марка + первые слова названия, без кавычек, процентов и веса
    var short = shortName(p);
    var q = encodeURIComponent(p.code), nm = encodeURIComponent(short || p.code);
    var links = [
      [T('gPrice'), 'https://www.google.com/search?q=' + q + '+%D1%86%D1%96%D0%BD%D0%B0'],
      [T('gShop'), 'https://www.google.com/search?tbm=shop&gl=ua&q=' + nm],
      ['Zakaz.ua (Novus, Metro, Auchan, Varus…)', 'https://www.google.com/search?q=site%3Azakaz.ua+' + nm],
      ['Сільпо', 'https://www.google.com/search?q=site%3Asilpo.ua+' + nm],
      ['АТБ', 'https://www.google.com/search?q=site%3Aatbmarket.com+' + nm],
      ['Rozetka', 'https://rozetka.com.ua/ua/search/?text=' + nm],
      ['Hotline', 'https://hotline.ua/sr/?q=' + nm]
    ];
    sheet('<h2 style="margin-top:0">' + esc(T('price')) + '</h2><div class="hint">' + esc(T('priceHint')) + '</div><ul class="list card">' +
      links.map(function (l) { return '<li><a class="grow" href="' + esc(l[1]) + '" target="_blank" rel="noopener">' + esc(l[0]) + '</a><span>↗</span></li>'; }).join('') + '</ul>');
  }
  function catSheet(p) {
    var curC = E.categoryOf(p);
    sheet('<h2 style="margin-top:0">' + esc(T('catPick')) + '</h2><div class="chips" id="catChips">' +
      E.CATS.map(function (c) { return '<button class="chip' + (c[0] === curC ? ' sel' : '') + '" data-c="' + c[0] + '">' + esc(catName(c[0])) + '</button>'; }).join('') +
      '<button class="chip" data-c="">' + esc(T('catAuto')) + '</button></div>');
    document.querySelectorAll('#catChips .chip').forEach(function (b) { b.onclick = function () {
      if (b.dataset.c) { p.cat = b.dataset.c; p.kind = E.CATMAP[p.cat].kind; } else delete p.cat;
      pPut(p).then(function () { closeSheet(); renderProduct(p); });
    }; });
  }
  function moreSheet(p) {
    var own = /^own-/.test(p.code), k = E.categoryOf(p), q = shortName(p) || p.name || p.code, enc = encodeURIComponent;
    var base = p.src === 'obf' ? 'https://world.openbeautyfacts.org' : p.src === 'opf' ? 'https://world.openproductsfacts.org' : 'https://world.openfoodfacts.org';
    var uk = S.lang === 'uk', links = [];
    if (!own && !p.own) links.push([T('mBase'), base + '/product/' + p.code]);
    links.push([T('mWeb'), 'https://www.google.com/search?q=' + enc(q + (own ? '' : ' ' + p.code))]);
    links.push([T('mRev'), 'https://www.google.com/search?q=' + enc(q + (uk ? ' відгуки' : ' отзывы'))]);
    if (kindOf(p) !== 'food') links.push([T('mHow'), 'https://www.google.com/search?q=' + enc(q + (uk ? ' інструкція застосування' : ' инструкция применение'))]);
    links.push([T('mAlt'), 'https://www.google.com/search?q=' + enc(q + (uk ? ' аналоги' : ' аналоги'))]);
    var h = '<h2 style="margin-top:0">' + esc(T('moreT')) + '</h2><ul class="list card">' +
      links.map(function (l) { return '<li><a class="grow" href="' + esc(l[1]) + '" target="_blank" rel="noopener">' + esc(l[0]) + '</a><span>↗</span></li>'; }).join('') + '</ul>';
    if (S.apiKey) h += '<button class="main wide" id="mAi">' + esc(T('aiRec')) + '</button><div class="hint" id="mAiSt">' + esc(T('aiRecHint')) + '</div>';
    sheet(h);
    if ($('mAi')) $('mAi').onclick = function () {
      var btn = $('mAi'), st = $('mAiSt'); btn.disabled = true; st.textContent = T('aiRecRun');
      aiRecommend(p).then(function (t) { p.aiNote = t; return pPut(p); }).then(function () { closeSheet(); renderProduct(p); })
        .catch(function (e) { btn.disabled = false; st.textContent = T('aiFail') + (e.message || e); });
    };
  }
  function aiRecommend(p) {
    // состояния семьи без имён
    var conds = {};
    profiles.forEach(function (pr) {
      Object.keys(pr.cond || {}).forEach(function (c) { if (pr.cond[c]) conds[c] = 1; });
      (pr.allergies || []).forEach(function (a) { conds['allergy: ' + a] = 1; });
      var age = E.ageYears(pr.birth); if (age != null && age < 3) conds['child under 3'] = 1;
    });
    var info = ['Name: ' + (p.name || ''), 'Brand: ' + (p.brand || ''), 'Size: ' + (p.quantity || ''), 'Type: ' + kindOf(p) + ', section: ' + (E.CATMAP[E.categoryOf(p)] || {}).ru,
      'Ingredients: ' + (p.ingredients || 'unknown')];
    var n = p.nutr || {}; if (kindOf(p) === 'food' && n.kcal != null) info.push('Per 100 g: kcal ' + n.kcal + ', fat ' + n.fat + ', sugars ' + n.sugars + ', salt ' + n.salt);
    var lang = S.lang === 'uk' ? 'Ukrainian' : 'Russian';
    var prompt = 'A family in Ukraine has this product at home:\n' + info.join('\n') +
      '\n\nFamily health notes (no names): ' + (Object.keys(conds).join(', ') || 'none') +
      '\n\nWrite short practical recommendations in ' + lang + ', plain text without markdown, 5 short sections with a title line each: what it is; how to use it well; how to store it and shelf life after opening; who should be careful (mention the family notes if relevant); healthier or cheaper alternatives in Ukraine. Up to 120 words total. If the data is too thin, say what is unknown instead of guessing. This is general guidance, not medical advice.';
    return fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-api-key': S.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'anthropic-beta': 'server-side-fallback-2026-07-01'},
      body: JSON.stringify({model: S.model || 'claude-opus-5-5', max_tokens: 1500, fallbacks: 'default', output_config: {effort: 'low'}, messages: [{role: 'user', content: prompt}]})
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status)); return j; }); })
      .then(function (j) {
        if (j.stop_reason === 'refusal') throw new Error('refusal');
        var t = (j.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('').trim();
        if (!t) throw new Error('empty'); return t;
      });
  }
  function ateSheet(p) {
    if (!profiles.length) { toast(T('needPerson')); return; }
    if (!p.nutr || p.nutr.kcal == null) { toast(T('noKcal')); return; }
    var who = calWho || profiles[0].id;
    var qm = /(\d+(?:[.,]\d+)?)\s*(г|g|мл|ml)\b/i.exec(p.quantity || ''), def = qm ? Math.round(parseFloat(qm[1].replace(',', '.'))) : 100;
    if (def > 500) def = 100;
    sheet('<h2 style="margin-top:0">' + esc(T('ate')) + ': ' + esc(p.name || '') + '</h2><label>' + esc(T('who')) + '</label><div class="chips" id="aWho">' +
      profiles.map(function (pr) { return '<button class="chip' + (pr.id === who ? ' sel' : '') + '" data-id="' + pr.id + '">' + esc(pr.name) + '</button>'; }).join('') +
      '</div><label>' + esc(T('grams')) + '</label><input id="aGr" inputmode="decimal" value="' + def + '"><div class="prog" id="aKc"></div><button class="main wide" id="aOk">' + esc(T('add')) + '</button>');
    function upd() { var g = parseFloat(($('aGr').value || '0').replace(',', '.')) || 0; $('aKc').textContent = fmt(E.portion(p.nutr, g).kcal) + ' ккал'; }
    upd(); $('aGr').oninput = upd;
    document.querySelectorAll('#aWho .chip').forEach(function (b) { b.onclick = function () { who = b.dataset.id; document.querySelectorAll('#aWho .chip').forEach(function (x) { x.classList.toggle('sel', x === b); }); }; });
    $('aOk').onclick = function () {
      var g = parseFloat(($('aGr').value || '0').replace(',', '.')) || 0; if (!g) return;
      var po = E.portion(p.nutr, g);
      addDiary(who, todayKey(), {name: p.name || p.code, code: p.code, grams: g, kcal: po.kcal, protein: po.protein, fat: po.fat, carbs: po.carbs});
      calWho = who; closeSheet(); toast(T('ateOk'));
    };
  }

  // ---------- добавление / изменение ----------
  var NF = ['kcal', 'protein', 'fat', 'sat', 'carbs', 'sugars', 'fiber', 'salt'], editP = null;
  function openEdit(p) {
    editP = p;
    $('editTitle').textContent = p.name ? T('editTitle2') : T('addTitle');
    $('eCode').value = p.code || ''; $('eName').value = p.name || ''; $('eBrand').value = p.brand || ''; $('eQty').value = p.quantity || '';
    $('eIngr').value = p.ingredients || '';
    var img = p.photo || p.image; $('eFrontImg').hidden = !img; if (img) $('eFrontImg').src = img;
    renderKind(); var n = p.nutr || {};
    $('eCat').innerHTML = '<option value="">' + esc(T('catAuto')) + '</option>' + E.CATS.map(function (c) { return '<option value="' + c[0] + '">' + esc(catName(c[0])) + '</option>'; }).join('');
    $('eCat').value = p.cat || '';
    $('eNutr').innerHTML = NF.map(function (k) { return '<div><label>' + esc(T(k)) + (k === 'kcal' ? ', ккал' : ', г') + '</label><input inputmode="decimal" id="n_' + k + '" value="' + (n[k] == null ? '' : String(n[k]).replace('.', ',')) + '"></div>'; }).join('');
    ['ocrIngrSt', 'ocrNutrSt', 'aiSt'].forEach(function (i) { $(i).textContent = ''; });
    $('aiBlock').hidden = !S.apiKey;
    show('v-edit');
  }
  function renderKind() {
    $('eKind').innerHTML = [['food', 'kFood'], ['beauty', 'kBeauty'], ['home', 'kHome']].map(function (k) { return '<button class="chip' + ((editP.kind || 'food') === k[0] ? ' sel' : '') + '" data-k="' + k[0] + '">' + esc(T(k[1])) + '</button>'; }).join('');
    document.querySelectorAll('#eKind .chip').forEach(function (b) { b.onclick = function () { editP.kind = b.dataset.k; renderKind(); }; });
    $('nutrBlock').hidden = (editP.kind || 'food') !== 'food';
  }
  function num(v) { v = String(v || '').replace(',', '.').trim(); return v === '' || isNaN(+v) ? null : +v; }
  function shrink(file, max) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = no; img.src = url;
    });
  }
  $('btnFront').onclick = function () { $('fFront').click(); };
  $('fFront').onchange = function () { var f = this.files[0]; this.value = ''; if (!f) return; shrink(f, 600).then(function (d) { editP.photo = d; $('eFrontImg').src = d; $('eFrontImg').hidden = false; }); };
  $('btnSave').onclick = function () {
    var code = $('eCode').value.replace(/\D/g, ''), name = $('eName').value.trim();
    if (!name) { toast(T('needName')); return; }
    if (!code) code = 'own-' + Date.now();
    var p = editP;
    p.code = code; p.name = name; p.brand = $('eBrand').value.trim(); p.quantity = $('eQty').value.trim(); p.ingredients = $('eIngr').value.trim();
    p.kind = p.kind || 'food';
    if ($('eCat').value) { p.cat = $('eCat').value; p.kind = E.CATMAP[p.cat].kind; } else delete p.cat;
    p.nutr = {}; NF.forEach(function (k) { p.nutr[k] = num($('n_' + k).value); });
    if (p.own !== true) p.edited = true;
    if (p.own) { p.src = 'own'; p.nutriscore = null; p.nova = null; }
    p.updated = Date.now();
    pPut(p).then(function () { addHistory(code); toast(T('saved')); stack.pop(); renderProduct(p); show('v-product', false); });
  };

  // ---------- распознавание текста (Tesseract, в телефоне) ----------
  var ocrWorker = null;
  function simd() { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } }
  function getOcr(st) {
    if (ocrWorker) return ocrWorker;
    st.textContent = T('ocrLoad');
    var base = new URL('vendor/tess/', location.href).href;
    ocrWorker = loadScript('vendor/tess/tesseract.min.js').then(function () {
      return window.Tesseract.createWorker(['ukr', 'rus'], 1, {
        workerPath: base + 'worker.min.js', corePath: base + (simd() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'),
        langPath: base, gzip: true, cacheMethod: 'write',
        logger: function (m) { if (m.status === 'recognizing text') st.textContent = T('ocrRun') + Math.round(m.progress * 100) + '%'; }
      });
    });
    ocrWorker.catch(function () { ocrWorker = null; });
    return ocrWorker;
  }
  function ocr(file, st) {
    return shrink(file, 2000).then(function (d) { return getOcr(st).then(function (w) { st.textContent = T('ocrRun'); return w.recognize(d); }); }).then(function (r) { return r.data.text || ''; });
  }
  $('btnOcrIngr').onclick = function () { $('fIngr').click(); };
  $('fIngr').onchange = function () {
    var f = this.files[0], st = $('ocrIngrSt'); this.value = ''; if (!f) return;
    ocr(f, st).then(function (t) {
      t = t.replace(/-\n/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
      var cur = $('eIngr').value.trim(); $('eIngr').value = cur ? cur + ' ' + t : t; st.textContent = T('ocrDone');
    }).catch(function (e) { st.textContent = T('ocrFail') + (e.message || e); });
  };
  $('btnOcrNutr').onclick = function () { $('fNutr').click(); };
  $('fNutr').onchange = function () {
    var f = this.files[0], st = $('ocrNutrSt'); this.value = ''; if (!f) return;
    ocr(f, st).then(function (t) {
      var n = E.parseNutritionText(t), cnt = 0;
      NF.forEach(function (k) { if (n[k] != null) { $('n_' + k).value = String(n[k]).replace('.', ','); cnt++; } });
      st.textContent = T('nutrFound') + cnt + '. ' + T('ocrDone');
    }).catch(function (e) { st.textContent = T('ocrFail') + (e.message || e); });
  };

  // ---------- ИИ (Claude API, ключ пользователя) ----------
  $('btnAi').onclick = function () { $('fAi').click(); };
  $('fAi').onchange = function () {
    var files = Array.prototype.slice.call(this.files, 0, 4), st = $('aiSt'); this.value = ''; if (!files.length) return;
    st.textContent = T('aiRun');
    Promise.all(files.map(function (f) { return shrink(f, 1400); })).then(function (imgs) {
      var schema = {type: 'object', additionalProperties: false, required: ['name', 'brand', 'quantity', 'kind', 'ingredients', 'kcal', 'protein', 'fat', 'sat', 'carbs', 'sugars', 'fiber', 'salt'], properties: {
        name: {type: 'string'}, brand: {type: 'string'}, quantity: {type: 'string'}, kind: {type: 'string', enum: ['food', 'beauty', 'home']}, ingredients: {type: 'string'},
        kcal: {type: ['number', 'null']}, protein: {type: ['number', 'null']}, fat: {type: ['number', 'null']}, sat: {type: ['number', 'null']}, carbs: {type: ['number', 'null']},
        sugars: {type: ['number', 'null']}, fiber: {type: ['number', 'null']}, salt: {type: ['number', 'null']}}};
      var content = imgs.map(function (d) { return {type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: d.split(',')[1]}}; });
      content.push({type: 'text', text: 'These are photos of one product package sold in Ukraine. Read them and fill the fields. name: product name as printed (keep the original language). ingredients: the full ingredient list exactly as printed, in its original language, including E-numbers, percentages and "may contain" notes; empty string if not visible. Nutrition values are per 100 g or 100 ml in grams (kcal for energy); use null for anything not visible. If only sodium is given, salt = sodium × 2.5. kind: food, beauty (cosmetics, hygiene) or home (household goods).'});
      return fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {'content-type': 'application/json', 'x-api-key': S.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'anthropic-beta': 'server-side-fallback-2026-07-01'},
        body: JSON.stringify({model: S.model || 'claude-opus-5-5', max_tokens: 4000, fallbacks: 'default', output_config: {effort: 'low', format: {type: 'json_schema', schema: schema}}, messages: [{role: 'user', content: content}]})
      });
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status)); return j; }); })
      .then(function (j) {
        if (j.stop_reason === 'refusal') throw new Error('refusal');
        var txt = (j.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('');
        var d = JSON.parse(txt);
        if (d.name && !$('eName').value) $('eName').value = d.name;
        if (d.brand && !$('eBrand').value) $('eBrand').value = d.brand;
        if (d.quantity && !$('eQty').value) $('eQty').value = d.quantity;
        if (d.ingredients) $('eIngr').value = d.ingredients;
        if (d.kind) { editP.kind = d.kind; renderKind(); }
        NF.forEach(function (k) { if (d[k] != null) $('n_' + k).value = String(d[k]).replace('.', ','); });
        st.textContent = T('aiDone');
      }).catch(function (e) { st.textContent = T('aiFail') + (e.message || e); });
  };

  // ---------- недавние, история, списки ----------
  function thumbHtml(p) {
    var img = p && (p.photo || p.image);
    return img ? '<img class="thumb" src="' + esc(img) + '" loading="lazy">' : '<div class="thumb">' + (!p || p.missing ? '❔' : E.CATMAP[E.categoryOf(p)].icon) + '</div>';
  }
  function verdictDot(p) {
    if (!p || kindOf(p) !== 'food') return '';
    var an = E.analyze(p, S.lang), v = an.verdict;
    return v ? '<span class="dot ' + (v === 'good' ? 'd0' : v === 'sometimes' ? 'd1' : 'd2') + '"></span>' : '';
  }
  function itemLi(p, code, extra) {
    return '<li class="link" data-code="' + esc(code) + '">' + thumbHtml(p) + '<div class="grow"><div class="ell">' + esc(p ? (p.name || T('unnamed')) : code) + '</div><div class="muted small ell">' + esc(p ? [p.brand, /^own-/.test(code) ? '' : code].filter(Boolean).join(' · ') : '') + '</div></div>' + verdictDot(p) + (marks[code] === 'good' ? '⭐' : marks[code] === 'bad' ? '🚫' : '') + (extra || '') + '</li>';
  }
  function renderRecent() {
    pAll().then(function (all) {
      var by = {}; all.forEach(function (p) { by[p.code] = p; });
      var h = history.slice(0, 8).map(function (x) { return itemLi(by[x.code], x.code); }).join('');
      $('recent').innerHTML = h || '<li class="muted">' + esc(T('noRecent')) + '</li>';
      bindLinks('#recent');
    });
  }
  function bindLinks(sel, fn) { document.querySelectorAll(sel + ' li.link').forEach(function (li) { li.onclick = function () { (fn || openCode)(li.dataset.code, li); }; }); }
  var histFilter = 'all', histSec = '', histSort = 'date', cmpMode = false, cmpFirst = null;
  function renderHist() {
    $('histFilter').innerHTML = [['all', 'fAll'], ['good', 'fGood'], ['bad', 'fBad'], ['own', 'fOwn']].map(function (f) { return '<button class="chip' + (histFilter === f[0] ? ' sel' : '') + '" data-f="' + f[0] + '">' + esc(T(f[1])) + '</button>'; }).join('');
    document.querySelectorAll('#histFilter .chip').forEach(function (b) { b.onclick = function () { histFilter = b.dataset.f; renderHist(); }; });
    $('btnCmpMode').textContent = cmpMode ? T('cmpCancel') : T('cmpMode');
    $('cmpHint').textContent = cmpMode ? T('cmpPick') : '';
    var q = E.norm($('histSearch').value);
    $('histSort').innerHTML = [['date', 'sortDate'], ['name', 'sortName'], ['mark', 'sortMark']].map(function (o) { return '<option value="' + o[0] + '">' + esc(T(o[1])) + '</option>'; }).join('');
    $('histSort').value = histSort;
    pAll().then(function (all) {
      var by = {}; all.forEach(function (p) { by[p.code] = p; });
      var codes = history.map(function (x) { return x.code; });
      all.forEach(function (p) { if ((p.own || p.edited) && codes.indexOf(p.code) < 0) codes.push(p.code); });
      var secOf = {}; codes.forEach(function (c) { secOf[c] = by[c] && !by[c].missing ? E.categoryOf(by[c]) : ''; });
      codes = codes.filter(function (c) {
        var p = by[c];
        if (histFilter === 'good' && marks[c] !== 'good') return false;
        if (histFilter === 'bad' && marks[c] !== 'bad') return false;
        if (histFilter === 'own' && !(p && (p.own || p.edited))) return false;
        if (q && !(p && E.norm([p.name, p.brand, c].join(' ')).indexOf(q) >= 0) && c.indexOf(q) < 0) return false;
        return true;
      });
      // разделы со счётчиками (по текущему фильтру и поиску)
      var cnt = {}; codes.forEach(function (c) { if (secOf[c]) cnt[secOf[c]] = (cnt[secOf[c]] || 0) + 1; });
      if (histSec && !cnt[histSec]) histSec = '';
      $('histSec').innerHTML = '<button class="chip' + (!histSec ? ' sel' : '') + '" data-s="">' + esc(T('secAll')) + ' ' + codes.length + '</button>' +
        E.CATS.filter(function (c) { return cnt[c[0]]; }).map(function (c) { return '<button class="chip' + (histSec === c[0] ? ' sel' : '') + '" data-s="' + c[0] + '">' + esc(catName(c[0])) + ' ' + cnt[c[0]] + '</button>'; }).join('');
      document.querySelectorAll('#histSec .chip').forEach(function (b) { b.onclick = function () { histSec = b.dataset.s; renderHist(); }; });
      if (histSec) codes = codes.filter(function (c) { return secOf[c] === histSec; });
      var rank = {good: 0, undefined: 1, bad: 2};
      function nm(c) { return E.norm(by[c] ? by[c].name || '' : c); }
      if (histSort === 'name') codes.sort(function (a, b) { return nm(a).localeCompare(nm(b), 'uk'); });
      if (histSort === 'mark') codes.sort(function (a, b) { return (rank[marks[a]] - rank[marks[b]]) || nm(a).localeCompare(nm(b), 'uk'); });
      var html = codes.map(function (c) { return itemLi(by[c], c, cmpMode ? (cmpFirst === c ? ' ✔️' : '') : ''); }).join('');
      if (!histSec && histSort === 'name') {
        // по названию — сгруппировать по разделам
        html = '';
        E.CATS.concat([['', '', '❔']]).forEach(function (cat) {
          var part = codes.filter(function (c) { return secOf[c] === cat[0]; });
          if (!part.length) return;
          html += '<li class="muted small" style="font-weight:600">' + esc(cat[0] ? catName(cat[0]) : '❔') + '</li>' + part.map(function (c) { return itemLi(by[c], c, cmpMode ? (cmpFirst === c ? ' ✔️' : '') : ''); }).join('');
        });
      }
      $('histList').innerHTML = html || '<li class="muted">' + esc(T('histEmpty')) + '</li>';
      bindLinks('#histList', function (c) {
        if (!cmpMode) return openCode(c);
        if (!cmpFirst) { cmpFirst = c; renderHist(); return; }
        if (cmpFirst === c) { cmpFirst = null; renderHist(); return; }
        var a = by[cmpFirst], b = by[c]; cmpMode = false; cmpFirst = null;
        renderCmp(a, b); show('v-cmp');
      });
    });
  }
  $('btnCmpMode').onclick = function () { cmpMode = !cmpMode; cmpFirst = null; renderHist(); };
  $('histSearch').oninput = function () { renderHist(); };
  $('histSort').onchange = function () { histSort = this.value; renderHist(); };
  function renderCmp(a, b) {
    if (!a || !b) return;
    var A = E.analyze(a, S.lang), B = E.analyze(b, S.lang);
    function vName(v) { return v === 'good' ? T('vGood') : v === 'sometimes' ? T('vSome') : v === 'avoid' ? T('vAvoid') : '—'; }
    function cnt(an, l) { return an.additives.filter(function (x) { return x.add && x.add.lvl >= l; }).length; }
    var rows = [
      [T('verdict'), vName(A.verdict), vName(B.verdict), A.score, B.score, 1],
      ['Nutri-Score', A.nutriscore && A.nutriscore.grade || '—', B.nutriscore && B.nutriscore.grade || '—', A.nutriscore ? -'ABCDE'.indexOf(A.nutriscore.grade) : null, B.nutriscore ? -'ABCDE'.indexOf(B.nutriscore.grade) : null, 1],
      ['NOVA', A.nova && A.nova.group || '—', B.nova && B.nova.group || '—', A.nova && A.nova.group, B.nova && B.nova.group, -1]
    ];
    [['kcal', -1], ['sugars', -1], ['sat', -1], ['salt', -1], ['protein', 1], ['fiber', 1]].forEach(function (k) {
      var x = (a.nutr || {})[k[0]], y = (b.nutr || {})[k[0]];
      rows.push([T(k[0]) + ', ' + T('per100'), fmt(x), fmt(y), x, y, k[1]]);
    });
    rows.push([T('addCnt'), A.additives.length, B.additives.length, A.additives.length, B.additives.length, -1]);
    rows.push([T('redCnt'), A.items.filter(function (r) { return r.lvl === 2; }).length + cnt(A, 2), B.items.filter(function (r) { return r.lvl === 2; }).length + cnt(B, 2), null, null, -1]);
    rows[rows.length - 1][3] = +rows[rows.length - 1][1]; rows[rows.length - 1][4] = +rows[rows.length - 1][2];
    var h = '<table class="cmp card"><tr><th></th><th>' + esc(a.name || a.code) + '</th><th>' + esc(b.name || b.code) + '</th></tr>';
    rows.forEach(function (r) {
      var ca = '', cb = '';
      if (r[3] != null && r[4] != null && r[3] !== r[4]) { var aBetter = (r[3] - r[4]) * r[5] > 0; ca = aBetter ? 'better' : ''; cb = aBetter ? '' : 'better'; }
      h += '<tr><th>' + esc(r[0]) + '</th><td class="' + ca + '">' + esc(r[1]) + '</td><td class="' + cb + '">' + esc(r[2]) + '</td></tr>';
    });
    h += '</table>';
    $('cmpBox').innerHTML = h;
  }

  // ---------- калории ----------
  var calWho = null, calDay = null;
  function todayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function addDiary(pid, day, e) { diary[pid] = diary[pid] || {}; (diary[pid][day] = diary[pid][day] || []).push(e); saveDiary(); }
  function renderCal() {
    if (!profiles.length) { $('calWho').innerHTML = ''; $('calSum').innerHTML = esc(T('needPerson')); $('calList').innerHTML = ''; return; }
    if (!calWho || !profiles.some(function (p) { return p.id === calWho; })) calWho = profiles[0].id;
    calDay = calDay || todayKey();
    $('calWho').innerHTML = profiles.map(function (pr) { return '<button class="chip' + (pr.id === calWho ? ' sel' : '') + '" data-id="' + pr.id + '">' + esc(pr.name) + '</button>'; }).join('');
    document.querySelectorAll('#calWho .chip').forEach(function (b) { b.onclick = function () { calWho = b.dataset.id; renderCal(); }; });
    $('calDate').textContent = calDay === todayKey() ? T('today') : new Date(calDay + 'T12:00').toLocaleDateString(S.lang === 'uk' ? 'uk-UA' : 'ru-RU', {day: 'numeric', month: 'long', weekday: 'short'});
    var pr = profiles.filter(function (p) { return p.id === calWho; })[0], list = (diary[calWho] || {})[calDay] || [];
    var sum = {kcal: 0, protein: 0, fat: 0, carbs: 0};
    list.forEach(function (e) { Object.keys(sum).forEach(function (k) { sum[k] += +e[k] || 0; }); });
    var nn = E.kcalNorm(pr), h = '<div class="row"><div class="grow"><div class="muted small">' + esc(T('eaten')) + '</div><div class="big">' + Math.round(sum.kcal) + ' <span class="muted small">ккал</span></div></div>';
    if (nn) {
      var left = nn.kcal - sum.kcal;
      h += '<div style="text-align:right"><div class="muted small">' + esc(T('norm')) + ': ' + nn.kcal + '</div><div style="font-weight:700;color:' + (left < 0 ? 'var(--r)' : 'var(--g)') + '">' + esc(left < 0 ? T('over') : T('left')) + ': ' + Math.abs(Math.round(left)) + '</div></div></div>';
      h += '<div class="bar' + (left < 0 ? ' over' : '') + '"><i style="width:' + Math.min(100, sum.kcal / nn.kcal * 100) + '%"></i></div>';
    } else h += '</div><div class="hint">' + esc(T('calNoNorm')) + '</div>';
    h += '<div class="muted small">' + esc(T('protein')) + ' ' + fmt(sum.protein) + ' г · ' + esc(T('fat')) + ' ' + fmt(sum.fat) + ' г · ' + esc(T('carbs')) + ' ' + fmt(sum.carbs) + ' г</div>';
    $('calSum').innerHTML = h;
    $('calList').innerHTML = list.map(function (e, i) { return '<li><div class="grow"><div class="ell">' + esc(e.name) + '</div><div class="muted small">' + fmt(e.grams) + ' г</div></div><b>' + Math.round(e.kcal || 0) + '</b><button class="sm bad" data-i="' + i + '">✕</button></li>'; }).join('') || '<li class="muted">' + esc(T('calEmpty')) + '</li>';
    document.querySelectorAll('#calList button').forEach(function (b) { b.onclick = function () { list.splice(+b.dataset.i, 1); saveDiary(); renderCal(); }; });
  }
  $('calPrev').onclick = function () { var d = new Date(calDay + 'T12:00'); d.setDate(d.getDate() - 1); calDay = todayKey(d); renderCal(); };
  $('calNext').onclick = function () { var d = new Date(calDay + 'T12:00'); d.setDate(d.getDate() + 1); calDay = todayKey(d); renderCal(); };
  $('btnManual').onclick = function () {
    if (!calWho) { toast(T('needPerson')); return; }
    var nm = $('mName').value.trim(), g = num($('mGr').value), k = num($('mKcal').value);
    if (!nm || !g || k == null) return;
    addDiary(calWho, calDay, {name: nm, grams: g, kcal: Math.round(k * g / 100)});
    $('mName').value = $('mGr').value = $('mKcal').value = ''; renderCal();
  };

  // ---------- семья ----------
  var COND = [['diabetes', 'cDiab'], ['pressure', 'cPress'], ['lactose', 'cLact'], ['gluten', 'cGlut'], ['asthma', 'cAsth'], ['pku', 'cPku']];
  var editPer = null;
  function renderFam() {
    $('famList').innerHTML = profiles.map(function (pr) {
      var age = E.ageYears(pr.birth), tags = COND.filter(function (c) { return pr.cond && pr.cond[c[0]]; }).map(function (c) { return T(c[1]); })
        .concat((pr.allergies || []).map(function (a) { return E.ALLERGENS[a] ? (S.lang === 'uk' ? E.ALLERGENS[a][1] : E.ALLERGENS[a][0]) : a; }));
      return '<li class="link" data-code="' + pr.id + '"><div class="thumb">' + (age != null && age < 3 ? '👶' : age != null && age < 16 ? '🧒' : pr.sex === 'f' ? '👩' : '👨') + '</div><div class="grow"><div>' + esc(pr.name) + (age != null ? ' <span class="muted small">' + Math.floor(age) + '</span>' : '') + '</div><div class="muted small ell">' + esc(tags.join(', ')) + '</div></div></li>';
    }).join('') || '<li class="muted">' + esc(T('noProfiles')) + '</li>';
    bindLinks('#famList', function (id) { openPerson(profiles.filter(function (p) { return p.id === id; })[0]); });
  }
  $('btnAddPerson').onclick = function () { openPerson(null); };
  function openPerson(pr) {
    editPer = pr ? JSON.parse(JSON.stringify(pr)) : {id: 'p' + Date.now(), name: '', cond: {}, allergies: [], activity: 2, sex: 'm'};
    $('personTitle').textContent = pr ? pr.name : T('person');
    $('pName').value = editPer.name || ''; $('pBirth').value = editPer.birth || ''; $('pW').value = editPer.weight || ''; $('pH').value = editPer.height || ''; $('pKcal').value = editPer.kcalTarget || '';
    $('pSex').innerHTML = '<option value="m">' + esc(T('male')) + '</option><option value="f">' + esc(T('female')) + '</option>'; $('pSex').value = editPer.sex || 'm';
    $('pAct').innerHTML = [1, 2, 3, 4].map(function (i) { return '<option value="' + i + '">' + esc(T('act' + i)) + '</option>'; }).join(''); $('pAct').value = editPer.activity || 2;
    function chips() {
      $('pCond').innerHTML = COND.map(function (c) { return '<button class="chip' + (editPer.cond[c[0]] ? ' sel' : '') + '" data-c="' + c[0] + '">' + esc(T(c[1])) + '</button>'; }).join('');
      $('pAll').innerHTML = Object.keys(E.ALLERGENS).map(function (a) { return '<button class="chip' + (editPer.allergies.indexOf(a) >= 0 ? ' sel' : '') + '" data-a="' + a + '">' + esc(S.lang === 'uk' ? E.ALLERGENS[a][1] : E.ALLERGENS[a][0]) + '</button>'; }).join('');
      document.querySelectorAll('#pCond .chip').forEach(function (b) { b.onclick = function () { editPer.cond[b.dataset.c] = !editPer.cond[b.dataset.c]; chips(); }; });
      document.querySelectorAll('#pAll .chip').forEach(function (b) { b.onclick = function () { var i = editPer.allergies.indexOf(b.dataset.a); if (i >= 0) editPer.allergies.splice(i, 1); else editPer.allergies.push(b.dataset.a); chips(); }; });
    }
    chips();
    $('btnPDel').hidden = !pr;
    show('v-person');
  }
  $('btnPSave').onclick = function () {
    var nm = $('pName').value.trim(); if (!nm) { toast(T('needName')); return; }
    editPer.name = nm; editPer.birth = $('pBirth').value; editPer.sex = $('pSex').value; editPer.weight = num($('pW').value); editPer.height = num($('pH').value);
    editPer.activity = +$('pAct').value; editPer.kcalTarget = num($('pKcal').value);
    var i = profiles.map(function (p) { return p.id; }).indexOf(editPer.id);
    if (i >= 0) profiles[i] = editPer; else profiles.push(editPer);
    saveProfiles().then(function () { toast(T('saved')); back(); });
  };
  $('btnPDel').onclick = function () {
    if (!confirm(T('confirmDel'))) return;
    profiles = profiles.filter(function (p) { return p.id !== editPer.id; }); saveProfiles().then(back);
  };

  // ---------- настройки, копия ----------
  function renderSet() {
    $('langChips').innerHTML = [['ru', 'Русский'], ['uk', 'Українська']].map(function (l) { return '<button class="chip' + (S.lang === l[0] ? ' sel' : '') + '" data-l="' + l[0] + '">' + l[1] + '</button>'; }).join('');
    document.querySelectorAll('#langChips .chip').forEach(function (b) { b.onclick = function () { S.lang = b.dataset.l; saveSettings(); applyTexts(); renderSet(); }; });
    $('sKey').value = S.apiKey || ''; $('sModel').value = S.model || 'claude-opus-5-5';
  }
  $('btnKeySave').onclick = function () { S.apiKey = $('sKey').value.trim(); S.model = $('sModel').value; saveSettings().then(function () { toast(T('keySaved')); }); };
  $('btnExport').onclick = function () {
    pAll().then(function (all) {
      var data = {app: 'ya-em', v: 1, at: new Date().toISOString(), products: all.filter(function (p) { return p.own || p.edited || p.cat || p.aiNote; }), profiles: profiles, marks: marks, history: history, diary: diary, settings: {lang: S.lang, model: S.model}};
      var name = 'ya-em-' + todayKey() + '.json', file = new File([JSON.stringify(data)], name, {type: 'application/json'});
      if (navigator.canShare && navigator.canShare({files: [file]})) navigator.share({files: [file], title: name}).catch(function () {});
      else { var a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    });
  };
  $('btnImport').onclick = function () { $('fImport').click(); };
  $('fImport').onchange = function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    f.text().then(function (t) {
      var d = JSON.parse(t); if (d.app !== 'ya-em') throw new Error('format');
      var ps = d.products || [];
      return Promise.all(ps.map(pPut)).then(function () {
        (d.profiles || []).forEach(function (p) { var i = profiles.map(function (x) { return x.id; }).indexOf(p.id); if (i >= 0) profiles[i] = p; else profiles.push(p); });
        Object.keys(d.marks || {}).forEach(function (k) { marks[k] = d.marks[k]; });
        var seen = {}; history = history.concat(d.history || []).sort(function (a, b) { return b.t - a.t; }).filter(function (h) { if (seen[h.code]) return false; seen[h.code] = 1; return true; });
        Object.keys(d.diary || {}).forEach(function (pid) { diary[pid] = diary[pid] || {}; Object.keys(d.diary[pid]).forEach(function (day) { if (!diary[pid][day] || !diary[pid][day].length) diary[pid][day] = d.diary[pid][day]; }); });
        return Promise.all([saveProfiles(), saveMarks(), saveHistory(), saveDiary()]).then(function () { toast(T('impDone') + ps.length + ' ' + T('products')); });
      });
    }).catch(function (e) { toast('Ошибка / Помилка: ' + (e.message || e)); });
  };

  // ---------- тексты на экране ----------
  var TABS = [['v-scan', '📷', 'tabScan'], ['v-hist', '🗂', 'tabHist'], ['v-cal', '🍽', 'tabCal'], ['v-fam', '👨‍👩‍👧', 'tabFam'], ['v-set', '⚙️', 'tabSet']];
  function applyTexts() {
    document.documentElement.lang = S.lang === 'uk' ? 'uk' : 'ru';
    var map = {'t-title': 'title', 't-recent': 'recent', 'btnPhotoCode': 'photoCode', 'l-code': 'codeOpt', 'btnNoCode': 'noBarcode', 'l-kind': 'kind', 'l-ecat': 'catL', 'l-name': 'name', 'l-brand': 'brand', 'l-qty': 'qty', 'l-front': 'front', 'btnFront': 'takePhoto',
      'l-ingr': 'ingr', 'btnOcrIngr': 'ocrIngr', 'ocrHint': 'ocrHint', 'l-nutr': 'nutrL', 'btnOcrNutr': 'ocrNutr', 't-ai': 'ai', 't-aihint': 'aiHint', 'btnAi': 'aiBtn', 'btnSave': 'save', 'editHint': 'addHint',
      't-hist': 'hist', 't-cmp': 'cmpT', 't-cal': 'cal', 't-addmanual': 'addManual', 'l-mname': 'mName', 'l-mgr': 'mGr', 'l-mkcal': 'mKcal', 'btnManual': 'add', 'calHint': 'calHint',
      't-fam': 'fam', 'famHint': 'famHint', 'btnAddPerson': 'addPerson', 'l-pname': 'pName', 'l-pbirth': 'pBirth', 'l-psex': 'pSex', 'l-pw': 'pW', 'l-ph': 'pH', 'l-pact': 'pAct', 'l-pkcal': 'pKcal',
      'l-pcond': 'pCond', 'l-pall': 'pAll', 'pHint': 'pHint', 'btnPSave': 'save', 'btnPDel': 'del', 't-set': 'set', 'l-lang': 'lang', 't-aiset': 'aiSet', 't-aisethint': 'aiSetHint', 'l-key': 'key', 'l-model': 'model',
      'btnKeySave': 'keySave', 't-backup': 'backup', 't-backuphint': 'backupHint', 'btnExport': 'exp', 'btnImport': 'imp', 'about': 'about'};
    Object.keys(map).forEach(function (id) { var el = $(id); if (el) el.textContent = T(map[id]); });
    $('codeIn').placeholder = T('codePh'); $('histSearch').placeholder = T('search');
    document.querySelectorAll('[data-back]').forEach(function (b) { b.textContent = T('back'); b.onclick = back; });
    document.title = T('title');
    $('tabs').innerHTML = TABS.map(function (t) { return '<button data-v="' + t[0] + '"' + (cur === t[0] ? ' class="on"' : '') + '><b>' + t[1] + '</b>' + esc(T(t[2])) + '</button>'; }).join('');
    document.querySelectorAll('#tabs button').forEach(function (b) { b.onclick = function () { stack = []; show(b.dataset.v, false); refreshCurrent(); if (b.dataset.v === 'v-set') renderSet(); }; });
    if (!stream) camIdle();
    if (cur === 'v-product' && curP) renderProduct(curP);
    refreshCurrent();
  }

  // ---------- старт ----------
  Promise.all([kvGet('settings', null), kvGet('profiles', []), kvGet('marks', {}), kvGet('history', []), kvGet('diary', {})]).then(function (r) {
    if (r[0]) Object.keys(r[0]).forEach(function (k) { S[k] = r[0][k]; });
    profiles = r[1]; marks = r[2]; history = r[3]; diary = r[4];
    applyTexts();
    var m = /[?&#]code=(\d{8,14})/.exec(location.href); if (m) openCode(m[1]);
  }).catch(function (e) { document.body.insertAdjacentHTML('afterbegin', '<div class="warn w">IndexedDB: ' + esc(e && e.message || e) + '</div>'); });
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js', {scope: './'}).catch(function () {});
})();
