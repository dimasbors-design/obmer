// «Я то что я ЕМ» — интерфейс. Данные лежат только в телефоне (IndexedDB), копия — файлом.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var E = window.EDA;

  // ---------- тексты RU / UK ----------
  var TX = {
    ru: {
      title: 'Я то что я ЕМ', tabScan: 'Скан', tabHist: 'Скан-каталог', tabCal: 'Калории', tabFam: 'Семья', tabSet: 'Настройки', back: '‹ Назад',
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
      priceHint: 'Откроется поиск в браузере.',
      nonFood: 'Это не продукт питания. Разбор 🟢🟡🔴 сделан только для еды, состав показан как есть.',
      lvl0: 'обычный', lvl1: 'стоит знать', lvl2: 'лучше избегать', mayContain: 'Может содержать следы: ',
      addTitle: 'Новый товар', editTitle2: 'Изменить товар', addHint: 'Обязательно только название, остальное по желанию. Сфотографируйте лицевую сторону, состав и таблицу. Текст можно скопировать с фото (на iPhone: нажать на фото и удерживать текст; на Android: Google Lens) и вставить сюда.',
      code: 'Штрихкод', kind: 'Что это', kFood: '🍎 Еда', kBeauty: '🧴 Косметика', kHome: '🧽 Бытовое', name: 'Название', brand: 'Марка', qty: 'Вес / объём', front: 'Фото лицевой стороны', takePhoto: '📸 Сфотографировать',
      ingr: 'Состав (как на упаковке)', ocrIngr: '🔎 Распознать состав с фото', ocrHint: 'Распознавание бесплатное и работает в телефоне; первый раз загрузит около 9 МБ. Проверьте текст после распознавания.',
      nutrL: 'На 100 г (как в таблице)', ocrNutr: '🔎 Распознать таблицу с фото', save: 'Сохранить', saved: 'Сохранено', needName: 'Укажите название',
      ocrLoad: 'Загружаю распознаватель…', ocrRun: 'Распознаю текст… ', ocrDone: 'Готово. Проверьте и поправьте текст.', ocrFail: 'Не получилось распознать: ', nutrFound: 'Нашёл значений: ',
      ai: 'Распознать через ИИ', aiHint: 'Выберите 2–4 фото: лицевая сторона, состав, таблица. Платно: около 2–5 центов за товар с вашего ключа.', aiBtn: '📸 Выбрать фото для ИИ',
      aiRun: 'Отправляю фото ИИ…', aiDone: 'ИИ заполнил поля. Проверьте перед сохранением.', aiFail: 'ИИ не ответил: ',
      hist: 'Скан-каталог', secAll: 'Все разделы', sortDate: 'Сначала новые', sortName: 'По названию', sortMark: 'Сначала ⭐', catL: 'Раздел', catAuto: 'Определить само', catChange: 'изменить', catPick: 'В какой раздел положить', more: '🔎 Подробнее', moreT: 'Подробнее о товаре', mBase: 'Страница товара в открытой базе', mWeb: 'Google: всё о товаре', mRev: 'Google: отзывы', mHow: 'Google: инструкция, как пользоваться', mAlt: 'Google: чем заменить', aiRec: '🤖 Рекомендации ИИ', aiRecHint: 'Что это, как пользоваться и хранить, кому осторожно, чем заменить. Около 1 цента с вашего ключа.', aiRecRun: 'Спрашиваю ИИ…', aiRecT: '🤖 Рекомендации', aiRecNote: 'Общие советы, не медицинская рекомендация.', aiRecDel: 'Убрать', fAll: 'Все', fGood: '⭐ Хорошие', fBad: '🚫 Больше не брать', fOwn: '✍️ Своя база', search: 'Поиск по названию', cmpMode: '⚖️ Сравнить два', cmpPick: 'Выберите два товара', cmpCancel: 'Отмена',
      histEmpty: 'Пока пусто. Отсканируйте товар во вкладке «Скан», и он появится здесь.', nothing: 'Ничего не найдено.', cmpT: 'Сравнение', verdict: 'Вывод', addCnt: 'Добавок E', redCnt: 'Лучше избегать', per100: 'на 100 г',
      cal: '🍽 Калории', today: 'Сегодня', norm: 'Норма', eaten: 'Съедено', left: 'Осталось', over: 'Перебор', calEmpty: 'Записей за день нет. Отсканируйте продукт и нажмите «Съел».',
      addManual: 'Добавить вручную', mName: 'Что съели', mGr: 'Граммы', mKcal: 'Ккал на 100 г', add: 'Добавить', who: 'Кто съел', grams: 'Сколько граммов', calNoNorm: 'Укажите в профиле дату рождения, вес и рост, чтобы посчитать норму.',
      calHint: 'Норма — ориентир по формуле Миффлина — Сан Жеора с учётом активности. Детям — по возрастным нормам.',
      noKcal: 'У товара нет калорийности. Дополните таблицу: «Изменить».', needPerson: 'Сначала добавьте человека во вкладке «Семья».',
      bkNever: '💾 Копия данных ещё не сохранялась. Сохраните её в «Файлы» или себе в Telegram, чтобы ничего не потерять.', bkOld: '💾 Копию данных не сохраняли больше недели.', bkNow: '📤 Сохранить копию', bkLater: 'Позже', bkLast: 'Последняя копия: ', bkNo: 'ещё не было', 
      segList: '🛒 Список', segCat: '📋 Справочник', catQ: 'Найти или добавить товар', catByDep: 'По отделам', catAbc: 'А–Я', catFav: '⭐ Частые', catHint: 'Нажмите на товар, чтобы поставить ✓ и добавить в список', catAddNew: '+ Добавить', catNew: 'Новый товар', catEdit: 'Товар в справочнике', catAddList: 'Добавить в справочник и в список', catFavNone: 'Здесь появятся товары, которые вы добавляете чаще всего.', dep: 'Отдел', fromList: 'Убрать из списка', shopAllDone: 'Всё куплено 👍', 
      tabShop: 'Покупки', tabRec: 'Рецепты', shop: 'Покупки', defList: 'Покупки', shopIn: 'Что купить (можно через запятую)', shopDone: 'Куплено', shopEmpty: 'Список пуст. Впишите, что купить.', shopItem: 'Позиция',
      shopClear: '🧹 Убрать купленное', shopUndo: '↩ Вернуть', shopSend: '📤 Отправить', shopPaste: '📋 Вставить список', shopPasteHint: 'Вставьте список из сообщения: каждая позиция с новой строки или через запятую.', copied: 'Скопировано',
      listNew: '➕ Новый список', listRen: '✏️ Переименовать', tplSave: '📋 Сохранить как шаблон (праздник, шашлыки…)', tplUse: '📋 Новый список из шаблона', listDel: '🗑 Удалить список', listName: 'Название списка', tplName: 'Название шаблона', tplSaved: 'Шаблон сохранён', tplNone: 'Шаблонов пока нет. Откройте список и сохраните его как шаблон.',
      toList: '🛒 В список', addedToList: 'Добавлено в список: ',
      rec: 'Рецепты', segCook: '🍳 Что приготовить', segBook: '📖 Моя книга', cookHint: 'Впишите продукты, которые есть дома, или выберите из каталога.', cookIn: 'Например: картошка, яйца, лук', cookFromCat: '🗂 Из каталога', cookClear: 'Очистить', cookGo: '🔎 Подобрать рецепты', done: 'Готово',
      cookMiss: 'Не хватает: ', cookAll: 'Всё есть', cookOwn: 'Из моей книги', cookOwnNone: 'В книге подходящих рецептов нет.', cookBase: 'Домашние рецепты', cookBaseNone: 'Подходящих не нашлось.', loading: 'Загружаю…', needNet: 'Нужен интернет: база рецептов подгружается из сети.',
      cookAi: 'Предложит ИИ', cookAiBtn: '🤖 Придумать рецепты из этих продуктов', cookAiHint: 'Учитывает семью без имён. Около 1–2 центов с вашего ключа.', cookWeb: 'Поиск в интернете',
      min: 'мин', srcBase: 'домашние рецепты', srcAi: 'от ИИ', srcBook: 'моя книга', ringr: 'Ингредиенты', rsteps: 'Приготовление', toBook: '📖 В мою книгу', missToList: '🛒 Недостающее в список', allToList: '🛒 Всё в список',
      bookSearch: 'Поиск по названию или продукту', bookEmpty: 'Книга пуста. Добавьте рецепт или сохраните из подбора.', recNew: '+ Новый рецепт', rNewT: 'Новый рецепт', rEditT: 'Изменить рецепт', rname: 'Название', rsec: 'Раздел', rtime: 'Время, мин', rserv: 'Порций', rphoto: 'Фото блюда',
      rIngrL: 'Ингредиенты (каждый с новой строки)', rStepsL: 'Приготовление', rnote: 'Заметки', rOcr: '🔎 Распознать текст с фото', rAi: '🤖 Разобрать фото ИИ', rOcrHint: 'Сфотографируйте страницу из книги или записку. Бесплатное распознавание вставит текст в поле, дальше поправьте. ИИ разложит сам (платно).', people: '👨‍👩‍👧 Профили',
      fam: 'Семья', famHint: 'У каждого свой профиль. Предупреждения в карточке товара показываются для всех сразу.', addPerson: '+ Добавить человека', person: 'Профиль',
      pName: 'Имя', pBirth: 'Месяц и год рождения', pSex: 'Пол', male: 'мужской', female: 'женский', pW: 'Вес, кг', pH: 'Рост, см', pAct: 'Активность',
      act1: 'сидячий образ жизни', act2: 'немного движения', act3: 'спорт 3–5 раз в неделю', act4: 'много физической работы', pKcal: 'Своя норма ккал (если знаете)',
      pCond: 'Состояния здоровья', pAll: 'Аллергии', cDiab: 'Диабет', cPress: 'Давление', cLact: 'Лактоза', cGlut: 'Глютен (целиакия)', cAsth: 'Астма (сульфиты)', cPku: 'Фенилкетонурия',
      pHint: 'Дети до 3 лет определяются по дате рождения автоматически. Подсказки общие, решение за вами и врачом.', del: 'Удалить', confirmDel: 'Удалить?',
      set: 'Настройки', lang: 'Язык', aiSet: 'ИИ для распознавания фото (необязательно)', aiSetHint: 'Без ключа всё работает бесплатно. Ключ берётся на console.anthropic.com, хранится только в этом телефоне. Поставьте там месячный лимит трат.',
      key: 'Ключ Claude API', model: 'Модель', keySave: 'Сохранить ключ', keySaved: 'Ключ сохранён', backup: 'Копия и перенос', backupHint: 'Файл с вашей базой, семьёй, списками и дневником. Откройте его на другом телефоне кнопкой «Загрузить». Ключ ИИ в файл не попадает.',
      exp: '📤 Сохранить копию', imp: '📥 Загрузить копию', impDone: 'Загружено: ', products: 'товаров',
      about: 'Данные о товарах: Open Food Facts, Open Beauty Facts, Open Products Facts (открытые базы, лицензия ODbL). С домашним сервером ещё Сільпо, АТБ, Аврора и zakaz.ua. Оценки Nutri-Score и NOVA из базы или посчитаны приложением. Справочник добавок по позициям EFSA и ВОЗ. Приложение — подсказчик, не врач.',
      kindFood: 'еда', kindBeauty: 'косметика', kindHome: 'бытовое', noBarcode: '✍️ Добавить товар без штрихкода', noCode: 'без штрихкода', unHist: '🗑 Убрать из истории', unHistOk: 'Убрано из истории', codeOpt: 'Штрихкод (если нет — оставьте пустым)', gPrice: 'Google: поиск по штрихкоду', gShop: 'Google Покупки', ateOk: 'Записано в дневник', unnamed: 'Без названия'
    },
    uk: {
      title: 'Я то що я ЇМ', tabScan: 'Скан', tabHist: 'Скан-каталог', tabCal: 'Калорії', tabFam: 'Сім\'я', tabSet: 'Налаштування', back: '‹ Назад',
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
      priceHint: 'Відкриється пошук у браузері.',
      nonFood: 'Це не продукт харчування. Розбір 🟢🟡🔴 зроблено лише для їжі, склад показано як є.',
      lvl0: 'звичайний', lvl1: 'варто знати', lvl2: 'краще уникати', mayContain: 'Може містити сліди: ',
      addTitle: 'Новий товар', editTitle2: 'Змінити товар', addHint: 'Обов\'язкова лише назва, решта за бажанням. Сфотографуйте лицьовий бік, склад і таблицю. Текст можна скопіювати з фото (на iPhone: натиснути на фото й утримувати текст; на Android: Google Lens) і вставити сюди.',
      code: 'Штрихкод', kind: 'Що це', kFood: '🍎 Їжа', kBeauty: '🧴 Косметика', kHome: '🧽 Побутове', name: 'Назва', brand: 'Марка', qty: 'Вага / об\'єм', front: 'Фото лицьового боку', takePhoto: '📸 Сфотографувати',
      ingr: 'Склад (як на упаковці)', ocrIngr: '🔎 Розпізнати склад з фото', ocrHint: 'Розпізнавання безкоштовне і працює в телефоні; перший раз завантажить близько 9 МБ. Перевірте текст після розпізнавання.',
      nutrL: 'На 100 г (як у таблиці)', ocrNutr: '🔎 Розпізнати таблицю з фото', save: 'Зберегти', saved: 'Збережено', needName: 'Вкажіть назву',
      ocrLoad: 'Завантажую розпізнавач…', ocrRun: 'Розпізнаю текст… ', ocrDone: 'Готово. Перевірте й виправте текст.', ocrFail: 'Не вдалося розпізнати: ', nutrFound: 'Знайшов значень: ',
      ai: 'Розпізнати через ШІ', aiHint: 'Виберіть 2–4 фото: лицьовий бік, склад, таблиця. Платно: близько 2–5 центів за товар з вашого ключа.', aiBtn: '📸 Вибрати фото для ШІ',
      aiRun: 'Надсилаю фото ШІ…', aiDone: 'ШІ заповнив поля. Перевірте перед збереженням.', aiFail: 'ШІ не відповів: ',
      hist: 'Скан-каталог', secAll: 'Усі розділи', sortDate: 'Спочатку нові', sortName: 'За назвою', sortMark: 'Спочатку ⭐', catL: 'Розділ', catAuto: 'Визначити самостійно', catChange: 'змінити', catPick: 'У який розділ покласти', more: '🔎 Детальніше', moreT: 'Детальніше про товар', mBase: 'Сторінка товару у відкритій базі', mWeb: 'Google: усе про товар', mRev: 'Google: відгуки', mHow: 'Google: інструкція, як користуватися', mAlt: 'Google: чим замінити', aiRec: '🤖 Поради ШІ', aiRecHint: 'Що це, як користуватися і зберігати, кому обережно, чим замінити. Близько 1 цента з вашого ключа.', aiRecRun: 'Питаю ШІ…', aiRecT: '🤖 Поради', aiRecNote: 'Загальні поради, не медична рекомендація.', aiRecDel: 'Прибрати', fAll: 'Усі', fGood: '⭐ Добрі', fBad: '🚫 Більше не брати', fOwn: '✍️ Своя база', search: 'Пошук за назвою', cmpMode: '⚖️ Порівняти два', cmpPick: 'Виберіть два товари', cmpCancel: 'Скасувати',
      histEmpty: 'Поки порожньо. Відскануйте товар у вкладці «Скан», і він з\'явиться тут.', nothing: 'Нічого не знайдено.', cmpT: 'Порівняння', verdict: 'Висновок', addCnt: 'Добавок E', redCnt: 'Краще уникати', per100: 'на 100 г',
      cal: '🍽 Калорії', today: 'Сьогодні', norm: 'Норма', eaten: 'З\'їдено', left: 'Залишилось', over: 'Перебір', calEmpty: 'Записів за день немає. Відскануйте продукт і натисніть «З\'їв».',
      addManual: 'Додати вручну', mName: 'Що з\'їли', mGr: 'Грами', mKcal: 'Ккал на 100 г', add: 'Додати', who: 'Хто з\'їв', grams: 'Скільки грамів', calNoNorm: 'Вкажіть у профілі дату народження, вагу і зріст, щоб порахувати норму.',
      calHint: 'Норма — орієнтир за формулою Міффліна — Сан Жеора з урахуванням активності. Дітям — за віковими нормами.',
      noKcal: 'У товару немає калорійності. Доповніть таблицю: «Змінити».', needPerson: 'Спочатку додайте людину у вкладці «Сім\'я».',
      bkNever: '💾 Копію даних ще не зберігали. Збережіть її у «Файли» або собі в Telegram, щоб нічого не втратити.', bkOld: '💾 Копію даних не зберігали понад тиждень.', bkNow: '📤 Зберегти копію', bkLater: 'Пізніше', bkLast: 'Остання копія: ', bkNo: 'ще не було', 
      segList: '🛒 Список', segCat: '📋 Довідник', catQ: 'Знайти або додати товар', catByDep: 'За відділами', catAbc: 'А–Я', catFav: '⭐ Часті', catHint: 'Натисніть на товар, щоб поставити ✓ і додати до списку', catAddNew: '+ Додати', catNew: 'Новий товар', catEdit: 'Товар у довіднику', catAddList: 'Додати в довідник і в список', catFavNone: 'Тут з\'являться товари, які ви додаєте найчастіше.', dep: 'Відділ', fromList: 'Прибрати зі списку', shopAllDone: 'Усе куплено 👍', 
      tabShop: 'Покупки', tabRec: 'Рецепти', shop: 'Покупки', defList: 'Покупки', shopIn: 'Що купити (можна через кому)', shopDone: 'Куплено', shopEmpty: 'Список порожній. Впишіть, що купити.', shopItem: 'Позиція',
      shopClear: '🧹 Прибрати куплене', shopUndo: '↩ Повернути', shopSend: '📤 Надіслати', shopPaste: '📋 Вставити список', shopPasteHint: 'Вставте список із повідомлення: кожна позиція з нового рядка або через кому.', copied: 'Скопійовано',
      listNew: '➕ Новий список', listRen: '✏️ Перейменувати', tplSave: '📋 Зберегти як шаблон (свято, шашлики…)', tplUse: '📋 Новий список із шаблону', listDel: '🗑 Видалити список', listName: 'Назва списку', tplName: 'Назва шаблону', tplSaved: 'Шаблон збережено', tplNone: 'Шаблонів поки немає. Відкрийте список і збережіть його як шаблон.',
      toList: '🛒 У список', addedToList: 'Додано до списку: ',
      rec: 'Рецепти', segCook: '🍳 Що приготувати', segBook: '📖 Моя книга', cookHint: 'Впишіть продукти, які є вдома, або виберіть із каталогу.', cookIn: 'Наприклад: картопля, яйця, цибуля', cookFromCat: '🗂 З каталогу', cookClear: 'Очистити', cookGo: '🔎 Підібрати рецепти', done: 'Готово',
      cookMiss: 'Бракує: ', cookAll: 'Усе є', cookOwn: 'З моєї книги', cookOwnNone: 'У книзі відповідних рецептів немає.', cookBase: 'Домашні рецепти', cookBaseNone: 'Відповідних не знайшлося.', loading: 'Завантажую…', needNet: 'Потрібен інтернет: база рецептів підвантажується з мережі.',
      cookAi: 'Запропонує ШІ', cookAiBtn: '🤖 Придумати рецепти з цих продуктів', cookAiHint: 'Враховує сім\'ю без імен. Близько 1–2 центів з вашого ключа.', cookWeb: 'Пошук в інтернеті',
      min: 'хв', srcBase: 'домашні рецепти', srcAi: 'від ШІ', srcBook: 'моя книга', ringr: 'Інгредієнти', rsteps: 'Приготування', toBook: '📖 У мою книгу', missToList: '🛒 Відсутнє у список', allToList: '🛒 Усе у список',
      bookSearch: 'Пошук за назвою або продуктом', bookEmpty: 'Книга порожня. Додайте рецепт або збережіть із підбору.', recNew: '+ Новий рецепт', rNewT: 'Новий рецепт', rEditT: 'Змінити рецепт', rname: 'Назва', rsec: 'Розділ', rtime: 'Час, хв', rserv: 'Порцій', rphoto: 'Фото страви',
      rIngrL: 'Інгредієнти (кожен з нового рядка)', rStepsL: 'Приготування', rnote: 'Нотатки', rOcr: '🔎 Розпізнати текст з фото', rAi: '🤖 Розібрати фото ШІ', rOcrHint: 'Сфотографуйте сторінку з книги або записку. Безкоштовне розпізнавання вставить текст у поле, далі виправте. ШІ розкладе сам (платно).', people: '👨‍👩‍👧 Профілі',
      fam: 'Сім\'я', famHint: 'У кожного свій профіль. Попередження в картці товару показуються для всіх одразу.', addPerson: '+ Додати людину', person: 'Профіль',
      pName: 'Ім\'я', pBirth: 'Місяць і рік народження', pSex: 'Стать', male: 'чоловіча', female: 'жіноча', pW: 'Вага, кг', pH: 'Зріст, см', pAct: 'Активність',
      act1: 'сидячий спосіб життя', act2: 'трохи руху', act3: 'спорт 3–5 разів на тиждень', act4: 'багато фізичної роботи', pKcal: 'Своя норма ккал (якщо знаєте)',
      pCond: 'Стан здоров\'я', pAll: 'Алергії', cDiab: 'Діабет', cPress: 'Тиск', cLact: 'Лактоза', cGlut: 'Глютен (целіакія)', cAsth: 'Астма (сульфіти)', cPku: 'Фенілкетонурія',
      pHint: 'Діти до 3 років визначаються за датою народження автоматично. Підказки загальні, рішення за вами і лікарем.', del: 'Видалити', confirmDel: 'Видалити?',
      set: 'Налаштування', lang: 'Мова', aiSet: 'ШІ для розпізнавання фото (необов\'язково)', aiSetHint: 'Без ключа все працює безкоштовно. Ключ береться на console.anthropic.com, зберігається лише в цьому телефоні. Поставте там місячний ліміт витрат.',
      key: 'Ключ Claude API', model: 'Модель', keySave: 'Зберегти ключ', keySaved: 'Ключ збережено', backup: 'Копія і перенесення', backupHint: 'Файл з вашою базою, родиною, списками і щоденником. Відкрийте його на іншому телефоні кнопкою «Завантажити». Ключ ШІ у файл не потрапляє.',
      exp: '📤 Зберегти копію', imp: '📥 Завантажити копію', impDone: 'Завантажено: ', products: 'товарів',
      about: 'Дані про товари: Open Food Facts, Open Beauty Facts, Open Products Facts (відкриті бази, ліцензія ODbL). З домашнім сервером ще Сільпо, АТБ, Аврора і zakaz.ua. Оцінки Nutri-Score і NOVA з бази або пораховані застосунком. Довідник добавок за позиціями EFSA і ВООЗ. Застосунок — підказувач, не лікар.',
      kindFood: 'їжа', kindBeauty: 'косметика', kindHome: 'побутове', noBarcode: '✍️ Додати товар без штрихкоду', noCode: 'без штрихкоду', unHist: '🗑 Прибрати з історії', unHistOk: 'Прибрано з історії', codeOpt: 'Штрихкод (якщо немає — залиште порожнім)', gPrice: 'Google: пошук за штрихкодом', gShop: 'Google Покупки', ateOk: 'Записано в щоденник', unnamed: 'Без назви'
    }
  };
  var S = {lang: 'ru', apiKey: '', model: 'claude-opus-5-5'};
  Object.assign(TX.ru, {srvT: 'Общий список семьи (домашний сервер)', srvHint: 'Список «🏠 Общий» хранится на вашем сервере. Его видят все, кто подключён, туда же попадает то, что надиктовано Siri.',
    srvUrl: 'Адрес сервера', srvKey: 'Ключ списка', srvConnect: 'Подключить', srvInvite: 'Пригласить семью', srvOff: 'Отключить', srvList: '🏠 Общий', srvOk: 'Связь с сервером: ', srvErr: 'Нет связи с сервером', srvKeyErr: 'Неверный ключ списка', srvNoNet: 'Нет интернета', srvPend: 'не отправлено: ', srvLast: 'последняя связь ', saveErr: 'Не удалось сохранить: память телефона заполнена', netSlow: 'Нет ответа: слабая связь, попробуйте ещё раз', aiCut: 'Ответ не поместился, попробуйте ещё раз',
    srvJoin: 'Подключить общий список семьи с этого сервера?', srvDone: 'Общий список подключён', srvInviteTx: 'Откройте ссылку, чтобы подключить общий список покупок в «Я ЕМ»:'});
  Object.assign(TX.uk, {srvT: 'Спільний список родини (домашній сервер)', srvHint: 'Список «🏠 Спільний» зберігається на вашому сервері. Його бачать усі, хто підключений, туди ж потрапляє те, що надиктовано Siri.',
    srvUrl: 'Адреса сервера', srvKey: 'Ключ списку', srvConnect: 'Підключити', srvInvite: 'Запросити родину', srvOff: 'Відключити', srvList: '🏠 Спільний', srvOk: 'Зв’язок із сервером: ', srvErr: 'Немає зв’язку з сервером', srvKeyErr: 'Неправильний ключ списку', srvNoNet: 'Немає інтернету', srvPend: 'не надіслано: ', srvLast: 'останній зв’язок ', saveErr: 'Не вдалося зберегти: пам’ять телефона заповнена', netSlow: 'Немає відповіді: слабкий зв’язок, спробуйте ще раз', aiCut: 'Відповідь не вмістилася, спробуйте ще раз',
    srvJoin: 'Підключити спільний список родини з цього сервера?', srvDone: 'Спільний список підключено', srvInviteTx: 'Відкрийте посилання, щоб підключити спільний список покупок у «Я ЇМ»:'});
  Object.assign(TX.ru, {recStart: '📚 Готовые рецепты', startT: 'Готовые рецепты', startHint: 'Выберите разделы. Рецепты добавятся в вашу книгу, их можно менять и удалять.', startAdd: 'Добавить: ', startNone: 'Все готовые рецепты уже в книге', startDone: 'Добавлено рецептов: ', startErr: 'Не загрузилось: нужен интернет',
    srvPair: 'Подключить часы', pairT: 'Код для часов', pairHint: 'На часах нажмите «Купить» и введите этот код. Он действует 5 минут и один раз.', pairErr: 'Не получилось: нет связи с сервером',
    srvBk: 'Копия данных на домашний сервер раз в день', srvBkNow: 'Сохранить сейчас', srvBkGet: 'Восстановить с сервера', srvBkOk: 'Копия на сервере: ', srvBkNever: 'Копии на сервере ещё нет', srvBkErr: 'Копия не сохранилась: нет связи с сервером', srvBkList: 'Копии на сервере', srvBkEmpty: 'На сервере копий нет', srvBkThis: 'это устройство', srvBkOther: 'другое устройство', srvBkAsk: 'Загрузить эту копию? Данные добавятся к тем, что уже есть на телефоне. Более новые записи на телефоне останутся.', devName: 'Телефон'});
  Object.assign(TX.uk, {recStart: '📚 Готові рецепти', startT: 'Готові рецепти', startHint: 'Виберіть розділи. Рецепти додадуться до вашої книги, їх можна змінювати й видаляти.', startAdd: 'Додати: ', startNone: 'Усі готові рецепти вже в книзі', startDone: 'Додано рецептів: ', startErr: 'Не завантажилося: потрібен інтернет',
    srvPair: 'Підключити годинник', pairT: 'Код для годинника', pairHint: 'На годиннику натисніть «Купить» і введіть цей код. Він діє 5 хвилин і один раз.', pairErr: 'Не вдалося: немає зв’язку з сервером',
    srvBk: 'Копія даних на домашній сервер раз на день', srvBkNow: 'Зберегти зараз', srvBkGet: 'Відновити з сервера', srvBkOk: 'Копія на сервері: ', srvBkNever: 'Копії на сервері ще немає', srvBkErr: 'Копія не збереглася: немає зв’язку з сервером', srvBkList: 'Копії на сервері', srvBkEmpty: 'На сервері копій немає', srvBkThis: 'цей пристрій', srvBkOther: 'інший пристрій', srvBkAsk: 'Завантажити цю копію? Дані додадуться до тих, що вже є на телефоні. Новіші записи на телефоні залишаться.', devName: 'Телефон'});
  Object.assign(TX.ru, {toIpad: '📺 На iPad', ipadSent: 'Рецепт на iPad: нажмите на часах «📖»', ipadErr: 'Не отправилось на iPad: нет связи с сервером', ingrHead: 'Продукты'});
  Object.assign(TX.uk, {toIpad: '📺 На iPad', ipadSent: 'Рецепт на iPad: натисніть на годиннику «📖»', ipadErr: 'Не надіслалося на iPad: немає зв’язку з сервером', ingrHead: 'Продукти'});
  Object.assign(TX.ru, {baseRetry: 'База не отвечает, пробую ещё раз…', baseFail: 'Одна из баз товаров не ответила, поэтому товар мог не найтись. Попробуйте ещё раз.', retry: '🔄 Повторить поиск',
    storeMiss: 'Это внутренний код магазина (начинается на 2 или 04). В общих базах таких товаров обычно нет. Назовите товар сами.',
    storeWarn: '⚠ Это внутренний код магазина. У разных магазинов такие коды совпадают, поэтому в базе под ним может быть чужой товар.', notMine: 'Это не мой товар',
    mNameL: 'Название товара (можно надиктовать: микрофон на клавиатуре)', mNamePh: 'Например: горчица', mSave: '💾 Сохранить в свою базу', mPhotoHint: 'Состав и таблицу можно добавить по фото:',
    mFront: '📸 Фото упаковки', mIngr: '🔎 Состав с фото', mNutr: '🔎 Таблица с фото', mAi: '🤖 Фото для ИИ', mFull: '✏️ Заполнить подробно',
    nutrBad: 'Проверьте выделенные числа: на 100 г так быть не может.', nutrChk: 'Часть чисел прочиталась неуверенно: жёлтые сверьте с этикеткой, пустые впишите сами.', nutrTip: 'Снимайте только таблицу: крупно, ровно, без бликов.'});
  Object.assign(TX.uk, {baseRetry: 'База не відповідає, пробую ще раз…', baseFail: 'Одна з баз товарів не відповіла, тому товар міг не знайтися. Спробуйте ще раз.', retry: '🔄 Повторити пошук',
    storeMiss: 'Це внутрішній код магазину (починається на 2 або 04). У загальних базах таких товарів зазвичай немає. Назвіть товар самі.',
    storeWarn: '⚠ Це внутрішній код магазину. У різних магазинів такі коди збігаються, тому в базі під ним може бути чужий товар.', notMine: 'Це не мій товар',
    mNameL: 'Назва товару (можна надиктувати: мікрофон на клавіатурі)', mNamePh: 'Наприклад: гірчиця', mSave: '💾 Зберегти у свою базу', mPhotoHint: 'Склад і таблицю можна додати з фото:',
    mFront: '📸 Фото упаковки', mIngr: '🔎 Склад з фото', mNutr: '🔎 Таблиця з фото', mAi: '🤖 Фото для ШІ', mFull: '✏️ Заповнити докладно',
    nutrBad: 'Перевірте виділені числа: на 100 г так бути не може.', nutrChk: 'Частина чисел прочиталася невпевнено: жовті звірте з етикеткою, порожні впишіть самі.', nutrTip: 'Знімайте тільки таблицю: крупно, рівно, без відблисків.'});
  Object.assign(TX.ru, {mFind: '🔎 Найти по названию в магазинах', mFindOff: 'Поиск по названию в Сільпо, АТБ, Авроре и zakaz.ua работает, когда в настройках подключён домашний сервер.',
    mFinding: 'Ищу в Сільпо, АТБ, Авроре и zakaz.ua…', mFindPick: 'Выберите свой товар. Если его нет, впишите название в поле выше и сохраните.', mFindNone: 'В магазинах ничего не нашлось. Уточните название или заполните карточку сами.',
    mFindFail: 'Не ответили: ', mFindErr: 'Нет связи с домашним сервером, попробуйте ещё раз', mFindCheck: 'Данные из магазина: сверьте с упаковкой и сохраните'});
  Object.assign(TX.uk, {mFind: '🔎 Знайти за назвою в магазинах', mFindOff: 'Пошук за назвою в Сільпо, АТБ, Аврорі та zakaz.ua працює, коли в налаштуваннях підключено домашній сервер.',
    mFinding: 'Шукаю в Сільпо, АТБ, Аврорі та zakaz.ua…', mFindPick: 'Виберіть свій товар. Якщо його немає, впишіть назву в поле вище і збережіть.', mFindNone: 'У магазинах нічого не знайшлося. Уточніть назву або заповніть картку самі.',
    mFindFail: 'Не відповіли: ', mFindErr: 'Немає зв’язку з домашнім сервером, спробуйте ще раз', mFindCheck: 'Дані з магазину: звірте з упаковкою і збережіть'});
  Object.assign(TX.ru, {gapNone: 'Состав неизвестен, поэтому проверить товар для семьи нельзя. Посмотрите состав на упаковке.',
    gapBad: 'Состав не удалось прочитать (другой язык или нечёткое фото), поэтому проверить товар для семьи нельзя. Посмотрите состав на упаковке.',
    gapPart: 'проверена только часть состава. Программа не знает: ', gapMore: ' и ещё ', gapPart2: '. Посмотрите сами, подходит ли это.', gapNutr: 'нет данных о соли или сахаре, посмотрите таблицу на упаковке.',
    fillIn: 'Заполните: ', impKept: '. Оставлено более новых записей: ', help: 'Подсказка'});
  Object.assign(TX.uk, {gapNone: 'Склад невідомий, тому перевірити товар для родини не можна. Подивіться склад на упаковці.',
    gapBad: 'Склад не вдалося прочитати (інша мова або нечітке фото), тому перевірити товар для родини не можна. Подивіться склад на упаковці.',
    gapPart: 'перевірено тільки частину складу. Програма не знає: ', gapMore: ' і ще ', gapPart2: '. Подивіться самі, чи це підходить.', gapNutr: 'немає даних про сіль або цукор, подивіться таблицю на упаковці.',
    fillIn: 'Заповніть: ', impKept: '. Залишено новіших записів: ', help: 'Підказка'});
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
  function tx(store, mode, fn) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction(store, mode), s = t.objectStore(store), res = fn(s); t.oncomplete = function () { ok(res && typeof res === 'object' && 'readyState' in res ? res.result : res); }; t.onerror = function () { no(t.error); }; t.onabort = function () { if (mode === 'readwrite') toast(T('saveErr')); no(t.error || new Error('abort')); }; }); }); }
  function kvGet(k, def) { return tx('kv', 'readonly', function (s) { return s.get(k); }).then(function (v) { return v === undefined ? def : v; }); }
  function kvSet(k, v) { return tx('kv', 'readwrite', function (s) { s.put(v, k); }); }
  function kvDel(k) { return tx('kv', 'readwrite', function (s) { s.delete(k); }); }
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
    $('btnGear').hidden = ['v-scan', 'v-hist', 'v-shop', 'v-rec', 'v-fam'].indexOf(id) < 0;
    $('btnHelp').classList.toggle('solo', $('btnGear').hidden);
    if (S.lang) renderBkBar();
  }
  function back() { show(stack.pop() || 'v-scan', false); refreshCurrent(); }
  function refreshCurrent() { if (cur === 'v-scan') { renderIntro(); renderRecent(); } if (cur === 'v-hist') renderHist(); if (cur === 'v-fam') { renderCal(); renderFam(); } if (cur === 'v-shop' && shop) { renderShop(); srvSync(); } if (cur === 'v-rec') renderRec(); if (cur === 'v-recipe' && curR) renderRecipe(); }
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
  // запрос с ограничением по времени: при слабой связи не висит бесконечно
  function fetchT(url, opt, ms) {
    if (!window.AbortController) return fetch(url, opt);
    var c = new AbortController(), tm = setTimeout(function () { c.abort(); }, ms || 8000);
    return fetch(url, Object.assign({}, opt || {}, {signal: c.signal})).then(function (r) { clearTimeout(tm); return r; }, function (e) { clearTimeout(tm); throw (e && e.name === 'AbortError') ? new Error(T('netSlow')) : e; });
  }
  function fetchJSON(url, ms) { return fetchT(url, {headers: {'Accept': 'application/json'}}, ms).then(function (r) { if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status); return r.json(); }); }
  // Возвращает {p: товар или null, failed: база не ответила}. На весь поиск одна повторная попытка с запасом времени:
  // база могла не ответить случайно, а без повтора товар выглядел бы как «не найден».
  // Каталоги магазинов ходят через домашний сервер: сайты магазинов не отвечают телефону напрямую
  function srvOn() { return !!(S.srvUrl && S.srvKey); }
  function shopProduct(it, code) {
    var p = {code: code, name: it.name || '', brand: it.brand || '', quantity: it.quantity || '', ingredients: it.ingredients || '', image: it.image || '', nutr: Object.assign({}, it.nutr || {}),
      src: it.src, nutriscore: null, nova: null, allergens: [], traces: [], additives: [], fetched: Date.now()};
    p.kind = E.CATMAP[E.categoryOf(p)].kind;
    return p;
  }
  // zakaz.ua (Metro, Auchan, Novus, Таврия В и др.) по точному штрихкоду; внутренние коды магазинов туда не отправляем
  function lookupZakaz(code) {
    if (!srvOn() || E.storeCode(code)) return Promise.resolve({p: null});
    return srvFetch('/api/shop/code?ean=' + encodeURIComponent(code)).then(function (d) { return {p: d && d.item ? shopProduct(d.item, code) : null}; }, function () { return {p: null, failed: true}; });
  }
  function lookupOnline(code, quiet) {
    var i = 0, retry = 1, failed = false, nameless = null;
    function ask(b, ms) { return fetchJSON(b[1] + '/api/v2/product/' + code + '.json?fields=' + FIELDS, ms); }
    function next() {
      if (i >= BASES.length) return lookupZakaz(code).then(function (z) {
        if (z.p && nameless) {   // у открытой базы был товар без названия: название из zakaz.ua, пустое добираем из базы
          ['ingredients', 'image', 'brand', 'quantity'].forEach(function (k) { z.p[k] = z.p[k] || nameless[k]; });
          if (!Object.keys(z.p.nutr).length) z.p.nutr = nameless.nutr;
        }
        return {p: z.p || nameless, failed: !z.p && !nameless && (failed || z.failed)};
      });
      var b = BASES[i++];
      return ask(b).catch(function (e) {
        if (!navigator.onLine || retry-- <= 0) throw e;
        if (!quiet) $('scanStatus').textContent = T('baseRetry');
        return ask(b, 15000);
      }).then(function (j) {
        if (j && j.status === 1 && j.product) {
          var p = E.fromOFF(j.product, b[0], S.lang); p.code = code;
          if (p.name) return {p: p};
          nameless = nameless || p;
        }
        return next();
      }, function (e) {
        if (!navigator.onLine) throw e;
        failed = true; return next();
      });
    }
    return next();
  }
  // раздел, выбранный вручную, и совет ИИ не из базы: при повторном поиске переносим их на свежие данные
  function keepMine(fresh, old) {
    if (old.cat && E.CATMAP[old.cat]) { fresh.cat = old.cat; fresh.kind = E.CATMAP[old.cat].kind; }
    if (old.aiNote) fresh.aiNote = old.aiNote;
    return fresh;
  }
  function baseData(p) { return JSON.stringify(['name', 'brand', 'quantity', 'ingredients', 'image', 'nutr', 'nutriscore', 'nova', 'allergens', 'traces', 'additives', 'categories', 'src'].map(function (k) { return p[k]; })); }
  // сохранённый товар уже на экране: свежие данные базы подтягиваем в фоне, карточку перерисовываем, только если они изменились
  function refreshSaved(code) {
    lookupOnline(code, true).then(function (r) {
      return r.p && pGet(code).then(function (now) {
        if (!now || now.own || now.edited) return;   // пока ждали ответа, товар удалили или исправили
        var p = keepMine(r.p, now); p.cached = true;
        return pPut(p).then(function () {
          if (cur !== 'v-product' || !curP || curP.code !== code || baseData(p) === baseData(now)) return;
          var y = window.scrollY; renderProduct(p); window.scrollTo(0, y);
        });
      });
    }).catch(function () {});
  }
  function openCode(code) {
    $('codeIn').value = '';
    $('scanStatus').textContent = T('looking');
    pGet(code).then(function (local) {
      if (local) {
        if (!local.own && !local.edited && navigator.onLine) refreshSaved(code);
        return local;
      }
      return lookupOnline(code).then(function (r) {
        if (r.p) { r.p.cached = true; return pPut(r.p).then(function () { return r.p; }); }
        return r.failed ? {code: code, missing: true, failed: true} : null;
      }).catch(function () {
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
  // Поиск по названию в Сільпо, АТБ, Авроре и zakaz.ua. Выбирает человек; выбранное открывается в форме для проверки.
  function shopFind(code, q) {
    if (q.length < 2) { toast(T('needName')); return; }
    var box = $('mFound'), my = {}; box.dataset.q = q; box.innerHTML = '<div class="hint">' + esc(T('mFinding')) + '</div>';
    var mine = function () { return $('mFound') === box && box.dataset.q === q; };   // пока шёл ответ, могли начать новый поиск
    srvFetch('/api/shop/find?q=' + encodeURIComponent(q)).then(function (d) {
      if (!mine()) return;
      var items = d.items || [], h = '';
      if (!items.length) h += '<div class="card">' + esc(T('mFindNone')) + '</div>';
      else h += '<div class="hint">' + esc(T('mFindPick')) + '</div><ul class="list">' + items.map(function (it, i) {
        return '<li class="link" data-i="' + i + '">' + (it.image ? '<img class="thumb" src="' + esc(it.image) + '" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : '<div class="thumb">🛒</div>') +
          '<div class="grow"><div>' + esc(it.name) + '</div><div class="muted small">' + esc([SHOPS[it.src] || it.src, it.quantity].filter(Boolean).join(' · ')) + '</div></div></li>';
      }).join('') + '</ul>';
      if ((d.failed || []).length) h += '<div class="hint">' + esc(T('mFindFail') + d.failed.map(function (f) { return SHOPS[f] || f; }).join(', ')) + '</div>';
      box.innerHTML = h;
      box.querySelectorAll('li[data-i]').forEach(function (li) {
        li.onclick = function () {
          var it = items[+li.dataset.i];
          if (my.busy) return; my.busy = true; li.style.opacity = '.5';
          srvFetch('/api/shop/item?src=' + encodeURIComponent(it.src) + '&id=' + encodeURIComponent(it.id)).then(function (r) {
            my.busy = false; li.style.opacity = '';
            if (!r.item) { toast(T('mFindErr')); return; }
            var np = shopProduct(r.item, code); np.own = true;
            openEdit(np); toast(T('mFindCheck'));
          }, function () { my.busy = false; li.style.opacity = ''; toast(T('mFindErr')); });
        };
      });
    }, function () { if (mine()) box.innerHTML = '<div class="card">' + esc(T('mFindErr')) + '</div>'; });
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
  var SHOPS = {zakaz: 'zakaz.ua', silpo: 'Сільпо', atb: 'АТБ', avrora: 'Аврора'};
  function srcName(p) { return p.own ? T('srcOwn') : SHOPS[p.src] || (p.src === 'obf' ? T('srcObf') : p.src === 'opf' ? T('srcOpf') : T('srcOff')); }
  function dotCls(l) { return l === 0 ? 'd0' : l === 1 ? 'd1' : l === 2 ? 'd2' : 'dn'; }
  function renderProduct(p) {
    curP = p;
    var own = /^own-/.test(p.code), h = '', c = own ? null : E.gs1Country(p.code, S.lang);
    if (p.missing) {
      var store = E.storeCode(p.code), mKind = '';
      h += '<h1>' + esc(p.code) + '</h1>';
      if (c) h += '<div class="muted">' + esc(T('codeReg') + c.name) + ' ' + esc(T('codeRegNote')) + '</div>';
      h += '<div class="card">' + esc(p.offline ? T('offline') : p.failed ? T('baseFail') : store ? T('storeMiss') : T('notFound')) + '</div>';
      if (p.offline || p.failed) h += '<button class="wide" id="pRetry">' + esc(T('retry')) + '</button>';
      // сразу можно назвать товар и сохранить: для бумаги, корма и подобного больше ничего и не нужно
      h += '<label>' + esc(T('mNameL')) + '</label><input id="mName" autocomplete="off" placeholder="' + esc(T('mNamePh')) + '">';
      h += srvOn() ? '<button class="wide" id="mFind">' + esc(T('mFind')) + '</button><div id="mFound"></div>' : '<div class="hint">' + esc(T('mFindOff')) + '</div>';
      h += '<div class="chips" id="mKind">' + [['food', 'kFood'], ['beauty', 'kBeauty'], ['home', 'kHome']].map(function (k) { return '<button class="chip" data-k="' + k[0] + '">' + esc(T(k[1])) + '</button>'; }).join('') + '</div>';
      h += '<button class="main wide" id="mSave">' + esc(T('mSave')) + '</button>';
      h += '<div class="hint" style="margin-top:14px">' + esc(T('mPhotoHint')) + '</div><div class="row wrap">';
      h += '<button class="sm" id="mFront">' + esc(T('mFront')) + '</button><button class="sm" id="mIngr">' + esc(T('mIngr')) + '</button><button class="sm" id="mNutr">' + esc(T('mNutr')) + '</button>';
      if (S.apiKey) h += '<button class="sm" id="mAi">' + esc(T('mAi')) + '</button>';
      h += '</div>';
      h += '<button class="wide" style="margin-top:14px" id="pAdd">' + esc(T('mFull')) + '</button>';
      h += '<button class="wide" style="margin-top:10px" id="pUnHist">' + esc(T('unHist')) + '</button>';
      $('product').innerHTML = h;
      var kindNow = function () { return mKind || E.CATMAP[E.categoryOf({name: $('mName').value})].kind; };   // если раздел не выбран, он определяется по названию
      var form = function (file) { var nm = $('mName').value.trim(); openEdit({code: p.code, kind: mKind || 'food', own: true}); $('eName').value = nm; if (file) $(file).click(); };
      document.querySelectorAll('#mKind .chip').forEach(function (b) { b.onclick = function () { mKind = mKind === b.dataset.k ? '' : b.dataset.k; document.querySelectorAll('#mKind .chip').forEach(function (x) { x.classList.toggle('sel', x.dataset.k === mKind); }); }; });
      $('mSave').onclick = function () {
        var nm = $('mName').value.trim();
        if (!nm) { toast(T('needName')); return; }
        var q = {code: p.code, name: nm, brand: '', quantity: '', ingredients: '', kind: kindNow(), nutr: {}, own: true, src: 'own', nutriscore: null, nova: null, updated: Date.now()};
        pPut(q).then(function () { toast(T('saved')); renderProduct(q); window.scrollTo(0, 0); });
      };
      $('mName').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('mSave').click(); });
      if ($('mFind')) $('mFind').onclick = function () { shopFind(p.code, $('mName').value.trim()); };
      $('mFront').onclick = function () { form('fFront'); };
      $('mIngr').onclick = function () { form('fIngr'); };
      $('mNutr').onclick = function () { form('fNutr'); };
      if ($('mAi')) $('mAi').onclick = function () { form('fAi'); };
      $('pAdd').onclick = function () { form(); };
      if ($('pRetry')) $('pRetry').onclick = function () { openCode(p.code); };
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
    // внутренний код магазина: в открытой базе под ним мог оказаться товар другого магазина
    var alien = !p.own && !p.edited && E.storeCode(p.code);
    if (alien) h += '<div class="warn n">' + esc(T('storeWarn')) + '<div style="margin-top:8px"><button class="sm" id="pNotMine">' + esc(T('notMine')) + '</button></div></div>';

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
        // зелёное «предупреждений нет» только тогда, когда было что проверять
        var gaps = {}, strict = profiles.some(E.isStrict);
        profiles.forEach(function (pr) { var g = E.checkGap(pr, p, an); if (g) (gaps[g] = gaps[g] || []).push(pr.name); });
        if (gaps.none || gaps.bad) h += '<div class="warn ' + (strict ? 'n' : 'q') + '" id="famGap">' + esc(T(gaps.none ? 'gapNone' : 'gapBad')) + '</div>';
        if (gaps.part) {
          var unk = an.items.filter(function (r) { return !r.trace && r.lvl == null && !r.unknownE; }).map(function (r) { return '«' + r.raw + '»'; });
          h += '<div class="warn n" id="famGap"><b>' + esc(gaps.part.join(', ')) + ':</b> ' + esc(T('gapPart') + unk.slice(0, 4).join(', ') + (unk.length > 4 ? T('gapMore') + (unk.length - 4) : '') + T('gapPart2')) + '</div>';
        }
        if (gaps.nutr) h += '<div class="warn n"><b>' + esc(gaps.nutr.join(', ')) + ':</b> ' + esc(T('gapNutr')) + '</div>';
        if (!any && !Object.keys(gaps).length) h += '<div class="warn" style="background:var(--gbg);color:var(--g)">' + esc(T('allOk')) + '</div>';
        h += '<div class="hint">' + esc(T('notMedical')) + '</div>';
      }
      // оценки
      h += '<div class="badges">';
      if (an.nutriscore && an.nutriscore.grade) h += '<span class="badge ns-' + an.nutriscore.grade + '" data-ex="ns">Nutri-Score ' + an.nutriscore.grade + (an.nutriscore.src === 'calc' ? '*' : '') + '</span>';
      if (an.nova && an.nova.group) h += '<span class="badge nv-' + an.nova.group + '" data-ex="nova">NOVA ' + an.nova.group + (an.nova.src === 'calc' ? '*' : '') + ' · ' + esc(T('nova' + an.nova.group)) + '</span>';
      h += '</div>';
      if ((an.nutriscore && an.nutriscore.src === 'calc') || (an.nova && an.nova.src === 'calc')) h += '<div class="hint" data-ex="star">* ' + esc(T('nsCalc')) + '</div>';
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
    h += '<button class="sm" id="pList">' + esc(T('toList')) + '</button>';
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
    document.querySelectorAll('#product [data-ex]').forEach(function (el) { el.onclick = function () { var x = HELP()[el.dataset.ex]; sheet('<h2 style="margin-top:0">' + esc(x[0]) + '</h2>' + x.slice(1).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('')); }; });
    $('mGood').onclick = function () { setMark(p.code, 'good'); };
    $('mBad').onclick = function () { setMark(p.code, 'bad'); };
    if ($('pAte')) $('pAte').onclick = function () { ateSheet(p); };
    $('pCmp').onclick = function () { cmpFirst = p.code; show('v-hist'); cmpMode = true; renderHist(); };
    $('pPrice').onclick = function () { priceSheet(p); };
    $('pEdit').onclick = function () { openEdit(JSON.parse(JSON.stringify(p))); };
    $('pMore').onclick = function () { moreSheet(p); };
    $('pList').onclick = function () { var t = shortName(p) || p.name; addToList([t], null, CAT2DEP[E.categoryOf(p)]).then(function () { toast(T('addedToList') + t); }); };
    $('pCat').onclick = function (e) { e.preventDefault(); catSheet(p); };
    if ($('pNotMine')) $('pNotMine').onclick = function () { delete marks[p.code]; Promise.all([saveMarks(), pDel(p.code)]).then(function () { renderProduct({code: p.code, missing: true}); window.scrollTo(0, 0); }); };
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
      p.updated = Date.now();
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
    return askClaude(prompt, null, 1500);
  }
  function ateSheet(p) {
    if (!profiles.length) { toast(T('needPerson')); return; }
    if (!p.nutr || p.nutr.kcal == null) { toast(T('noKcal')); return; }
    var who = calWho || profiles[0].id;
    var qm = /(\d+(?:[.,]\d+)?)\s*(г|g|мл|ml)\b/i.exec(p.quantity || ''), def = qm ? Math.round(parseFloat(qm[1].replace(',', '.'))) : 100;
    if (def > 500) def = 100;
    sheet('<h2 style="margin-top:0">' + esc(T('ate')) + ': ' + esc(p.name || '') + '</h2><label>' + esc(T('who')) + '</label><div class="chips" id="aWho">' +
      profiles.map(function (pr) { return '<button class="chip' + (pr.id === who ? ' sel' : '') + '" data-id="' + esc(pr.id) + '">' + esc(pr.name) + '</button>'; }).join('') +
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
    // невозможные числа (например 612917 г жира на 100 г) не сохраняем, а подсвечиваем
    var nutr = {}; NF.forEach(function (k) { nutr[k] = num($('n_' + k).value); });
    var bad = $('nutrBlock').hidden ? [] : E.nutrBad(nutr);
    NF.forEach(function (k) { $('n_' + k).classList.remove('chk'); $('n_' + k).classList.toggle('bad', bad.indexOf(k) >= 0); });
    if (bad.length) { toast(T('nutrBad')); $('n_' + bad[0]).scrollIntoView({block: 'center'}); return; }
    if (!code) code = 'own-' + Date.now();
    var p = editP;
    p.code = code; p.name = name; p.brand = $('eBrand').value.trim(); p.quantity = $('eQty').value.trim(); p.ingredients = $('eIngr').value.trim();
    p.kind = p.kind || 'food';
    if ($('eCat').value) { p.cat = $('eCat').value; p.kind = E.CATMAP[p.cat].kind; } else delete p.cat;
    p.nutr = nutr;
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
  // Подготовка фото таблицы: серая картинка, а с bin чёрно-белая с порогом по соседним точкам (для цветной упаковки с бликами).
  // box (необязательно): вырезать эту часть и увеличить.
  function prep(dataUrl, bin, box) {
    return new Promise(function (ok, no) {
      var img = new Image();
      img.onload = function () {
        var b = box || {x: 0, y: 0, w: img.width, h: img.height}, k = box ? Math.min(2.5, 1600 / Math.max(b.w, b.h)) : 1;
        var W = Math.round(b.w * k), H = Math.round(b.h * k), c = document.createElement('canvas'); c.width = W; c.height = H;
        var g = c.getContext('2d'); g.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, W, H);
        var d = g.getImageData(0, 0, W, H), a = d.data, n = W * H, gr = new Uint8Array(n), x, y, i, j;
        for (i = 0; i < n; i++) gr[i] = Math.min(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]);   // минимум по цветам: и чёрный, и синий текст выходят тёмными
        if (bin) {
          var I = new Float64Array((W + 1) * (H + 1)), r = Math.round(Math.max(W, H) / 40);
          for (y = 0; y < H; y++) { var row = 0; for (x = 0; x < W; x++) { row += gr[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
          var bw = new Uint8Array(n);
          for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
            var x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
            var mean = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
            bw[y * W + x] = gr[y * W + x] < mean * 0.82 ? 0 : 255;
          }
          gr = bw;
        }
        for (i = 0; i < n; i++) { j = i * 4; a[j] = a[j + 1] = a[j + 2] = gr[i]; }
        g.putImageData(d, 0, 0); ok({url: c.toDataURL('image/png'), W: W, H: H});
      };
      img.onerror = no; img.src = dataUrl;
    });
  }
  // psm: режим чтения распознавателя (3 обычный текст, 4 столбец строк, 6 один блок строк). boxes: вернуть ещё и места слов на картинке.
  function ocrImg(dataUrl, st, psm, boxes) {
    return getOcr(st).then(function (w) {
      st.textContent = T('ocrRun');
      return w.setParameters({tessedit_pageseg_mode: psm || '3'}).then(function () { return w.recognize(dataUrl, {}, boxes ? {text: true, blocks: true} : {text: true}); });
    }).then(function (r) { return boxes ? r.data : (r.data.text || ''); });
  }
  function ocr(file, st) { return shrink(file, 2000).then(function (d) { return ocrImg(d, st); }); }
  // Где на фото таблица: ищем строку заголовка («Поживна цінність…») в первом чтении. Таблица лежит под ней.
  function tableBox(data, W, H) {
    var box = null;
    (data.blocks || []).forEach(function (bl) { (bl.paragraphs || []).forEach(function (pa) { (pa.lines || []).forEach(function (l) {
      var ws = l.words || [], i = -1;
      ws.forEach(function (w, j) { if (i < 0 && /поживн|харчов|пищев|nutrition/i.test(w.text)) i = j; });
      if (box || i < 0) return;
      var x0 = ws[i].bbox.x0, w = ws[ws.length - 1].bbox.x1 - x0;
      if (w < W * 0.15) return;
      var x = Math.max(0, x0 - w * 0.06), y = Math.max(0, ws[i].bbox.y0 - w * 0.05);
      box = {x: x, y: y, w: Math.min(w * 1.16, W - x), h: Math.min(w * 1.5, H - y)};
    }); }); });
    return box;
  }
  // Таблицу БЖУ читаем двумя способами: ровную таблицу берёт первый; для фото банки с бликами второй вырезает таблицу и делает её чёрно-белой.
  function ocrTable(file, st) {
    var none = {check: [], dropped: []};
    return shrink(file, 2000).then(function (d) {
      return prep(d, false).then(function (g) {
        return ocrImg(g.url, st, '4', true).then(function (data) {
          var i1 = {}, n1 = E.parseNutritionText(data.text || '', i1), r1 = E.mergeNutr(n1, i1, {}, none);
          if (NF.filter(function (k) { return n1[k] != null; }).length >= 6 && !r1.check.length && !r1.dropped.length) return r1;
          return prep(d, true, tableBox(data, g.W, g.H)).then(function (b) { return ocrImg(b.url, st, '6'); }).then(function (t2) {
            var i2 = {}, n2 = E.parseNutritionText(t2, i2);
            return E.mergeNutr(n1, i1, n2, i2);
          });
        });
      });
    });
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
    ocrTable(f, st).then(function (r) {
      var cnt = 0;
      NF.forEach(function (k) {
        var el = $('n_' + k); el.classList.remove('bad'); el.classList.toggle('chk', r.check.indexOf(k) >= 0);   // жёлтые числа надо сверить с этикеткой
        if (r.n[k] != null) { el.value = String(r.n[k]).replace('.', ','); cnt++; }
      });
      st.textContent = T('nutrFound') + cnt + '. ' + (r.check.length || r.dropped.length ? T('nutrChk') : T('ocrDone'));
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
      return askClaude(content, schema, 4000);
    }).then(function (d) {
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
      $('histList').innerHTML = html || '<li class="muted">' + esc(T(q || histFilter !== 'all' ? 'nothing' : 'histEmpty')) + '</li>';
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
  var calWho = null, calDay = null;   // calDay null — сегодня: если программа открыта с вечера, день сменится сам
  function todayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function addDiary(pid, day, e) { diary[pid] = diary[pid] || {}; (diary[pid][day] = diary[pid][day] || []).push(e); saveDiary(); }
  function renderCal() {
    if (!profiles.length) { $('calWho').innerHTML = ''; $('calSum').innerHTML = esc(T('needPerson')); $('calList').innerHTML = ''; return; }
    if (!calWho || !profiles.some(function (p) { return p.id === calWho; })) calWho = profiles[0].id;
    var day = calDay || todayKey();
    $('calWho').innerHTML = profiles.map(function (pr) { return '<button class="chip' + (pr.id === calWho ? ' sel' : '') + '" data-id="' + esc(pr.id) + '">' + esc(pr.name) + '</button>'; }).join('');
    document.querySelectorAll('#calWho .chip').forEach(function (b) { b.onclick = function () { calWho = b.dataset.id; renderCal(); }; });
    $('calDate').textContent = !calDay ? T('today') : new Date(day + 'T12:00').toLocaleDateString(S.lang === 'uk' ? 'uk-UA' : 'ru-RU', {day: 'numeric', month: 'long', weekday: 'short'});
    var pr = profiles.filter(function (p) { return p.id === calWho; })[0], list = (diary[calWho] || {})[day] || [];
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
  function calShift(n) {
    if (!profiles.length) return;
    var d = new Date((calDay || todayKey()) + 'T12:00'); d.setDate(d.getDate() + n);
    calDay = todayKey(d) === todayKey() ? null : todayKey(d); renderCal();
  }
  $('calPrev').onclick = function () { calShift(-1); };
  $('calNext').onclick = function () { calShift(1); };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && cur === 'v-fam') renderCal(); });
  $('btnManual').onclick = function () {
    if (!calWho) { toast(T('needPerson')); return; }
    var nm = $('cName').value.trim(), g = num($('mGr').value), k = num($('mKcal').value);
    var miss = [!nm && 'mName', !(g > 0) && 'mGr', !(k >= 0 && k != null) && 'mKcal'].filter(Boolean).map(T);
    if (miss.length) { toast(T('fillIn') + miss.join(', ')); return; }
    addDiary(calWho, calDay || todayKey(), {name: nm, grams: g, kcal: Math.round(k * g / 100)});
    $('cName').value = $('mGr').value = $('mKcal').value = ''; renderCal();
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
    editPer.updated = Date.now(); editPer.activity = +$('pAct').value; editPer.kcalTarget = num($('pKcal').value);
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
    $('lastBk').textContent = T('bkLast') + (S.lastBackup ? new Date(S.lastBackup).toLocaleDateString(S.lang === 'uk' ? 'uk-UA' : 'ru-RU', {day: 'numeric', month: 'long', year: 'numeric'}) : T('bkNo'));
    $('sKey').value = S.apiKey || ''; $('sModel').value = S.model || 'claude-opus-5-5';
    $('sSrvUrl').value = S.srvUrl || ''; $('sSrvKey').value = S.srvKey || '';
    $('btnSrvInvite').hidden = $('btnSrvOff').hidden = $('btnSrvPair').hidden = $('srvBkBox').hidden = !S.srvUrl;
    $('sSrvBk').checked = !!S.srvBk; $('srvBkSt').textContent = S.srvBkAt ? T('srvBkOk') + new Date(S.srvBkAt).toLocaleString(S.lang === 'uk' ? 'uk' : 'ru', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}) : T('srvBkNever');
  }
  $('btnSrvOk').onclick = function () { if (!$('sSrvUrl').value.trim()) return; srvConnect($('sSrvUrl').value, $('sSrvKey').value).then(renderSet); };
  $('btnSrvOff').onclick = function () { S.srvUrl = ''; S.srvKey = ''; saveSettings(); renderSet(); };
  $('btnSrvInvite').onclick = function () {
    var u = location.href.split('#')[0] + '#join=' + encodeURIComponent(S.srvUrl) + '&k=' + encodeURIComponent(S.srvKey || ''), t = T('srvInviteTx') + '\n' + u;
    if (navigator.share) navigator.share({text: t}).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast(T('copied')); });
  };
  $('btnKeySave').onclick = function () { S.apiKey = $('sKey').value.trim(); S.model = $('sModel').value; saveSettings().then(function () { toast(T('keySaved')); }); };
  function backupDone() { S.lastBackup = Date.now(); delete S.bkSnooze; saveSettings(); renderBkBar(); if (cur === 'v-set') renderSet(); }
  function renderBkBar() {
    var now = Date.now(), hasData = history.length || recipes.length || (shop && shop.lists.some(function (l) { return l.items.length; })) || profiles.length;
    var due = hasData && (!S.lastBackup || now - S.lastBackup > 7 * 864e5) && (!S.bkSnooze || now > S.bkSnooze);
    $('bkBar').hidden = !due || ['v-scan', 'v-hist', 'v-shop', 'v-rec', 'v-fam'].indexOf(cur) < 0;
    $('bkText').textContent = S.lastBackup ? T('bkOld') : T('bkNever');
  }
  $('bkNow').onclick = function () { $('btnExport').click(); };
  $('bkLater').onclick = function () { S.bkSnooze = Date.now() + 3 * 864e5; saveSettings(); renderBkBar(); };
  function buildBackup() {
    return pAll().then(function (all) {
      return {app: 'ya-em', v: 1, at: new Date().toISOString(), products: all.filter(function (p) { return !p.missing; }), profiles: profiles, marks: marks, history: history, diary: diary, shop: shop, shopCat: shopCat, recipes: recipes, settings: {lang: S.lang, model: S.model}};
    });
  }
  // ---------- часы: код вместо ключа; копия данных на домашний сервер ----------
  function srvFetch(path, opt) {
    opt = opt || {}; opt.cache = 'no-store'; opt.headers = Object.assign({'X-Key': S.srvKey || ''}, opt.headers || {});
    return fetchT(S.srvUrl.replace(/\/+$/, '') + path, opt, 30000).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  $('btnSrvPair').onclick = function () {
    srvFetch('/api/pair', {method: 'POST'}).then(function (d) {
      sheet('<h2 style="margin-top:0">' + esc(T('pairT')) + '</h2><div style="font-size:54px;font-weight:700;letter-spacing:6px;text-align:center;margin:14px 0">' + esc(d.code) + '</div><div class="hint">' + esc(T('pairHint')) + '</div>');
    }).catch(function () { toast(T('pairErr')); });
  };
  function devId() { if (!S.dev) { S.dev = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); saveSettings(); } return S.dev; }
  function srvBackup(quiet) {
    return buildBackup().then(function (data) {
      return srvFetch('/api/backup?dev=' + encodeURIComponent(devId()), {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
    }).then(function () { S.srvBkAt = Date.now(); saveSettings(); if (cur === 'v-set') renderSet(); if (!quiet) toast(T('srvBkOk') + '✓'); })
      .catch(function () { if (!quiet) toast(T('srvBkErr')); });
  }
  $('sSrvBk').onchange = function () { S.srvBk = this.checked; saveSettings(); if (S.srvBk) srvBackup(); };
  $('btnSrvBkNow').onclick = function () { srvBackup(); };
  $('btnSrvBkGet').onclick = function () {
    srvFetch('/api/backups').then(function (d) {
      var l = d.list || [];
      sheet('<h2 style="margin-top:0">' + esc(T('srvBkList')) + '</h2>' + (l.length ? '<ul class="list card" id="bkL">' + l.map(function (b, i) {
        return '<li class="link" data-code="' + i + '"><div class="grow"><div>' + esc(new Date(b.at).toLocaleString(S.lang === 'uk' ? 'uk' : 'ru')) + '</div><div class="muted small">' + esc(b.dev === S.dev ? T('srvBkThis') : T('srvBkOther')) + ' · ' + Math.max(1, Math.round(b.size / 1024)) + ' КБ</div></div></li>';
      }).join('') + '</ul>' : '<div class="hint">' + esc(T('srvBkEmpty')) + '</div>'));
      bindLinks('#bkL', function (i) {
        if (!confirm(T('srvBkAsk'))) return;
        srvFetch('/api/backup?dev=' + encodeURIComponent(l[+i].dev)).then(function (data) { closeSheet(); return importData(data); }).catch(function (e) { toast('Ошибка / Помилка: ' + (e.message || e)); });
      });
    }).catch(function () { toast(T('srvErr')); });
  };
  $('btnExport').onclick = function () {
    buildBackup().then(function (data) {
      var name = 'ya-em-' + todayKey() + '.json', file = new File([JSON.stringify(data)], name, {type: 'application/json'});
      if (navigator.canShare && navigator.canShare({files: [file]})) navigator.share({files: [file], title: name}).then(backupDone).catch(function () {});
      else { var a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove(); backupDone(); }
    });
  };
  $('btnImport').onclick = function () { $('fImport').click(); };
  $('fImport').onchange = function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    f.text().then(function (t) { return importData(JSON.parse(t)); }).catch(function (e) { toast('Ошибка / Помилка: ' + (e.message || e)); });
  };
  function importData(d) {
    return Promise.resolve().then(function () {
      if (!d || d.app !== 'ya-em') throw new Error('format');
      // если запись есть и там и тут, остаётся более новая; без отметки времени — та, что в телефоне
      var ps = d.products || [], kept = 0;
      function ptime(p) { return p.own || p.edited ? 1e15 + (p.updated || 0) : p.fetched || 0; }
      function mergeById(mine, theirs, newer, both) {
        (theirs || []).forEach(function (x) {
          var i = mine.map(function (y) { return y.id; }).indexOf(x.id);
          if (i < 0) { mine.push(x); return; }
          var nw = newer(x, mine[i]); if (both) both(mine[i], x);
          if (nw) mine[i] = x; else if (JSON.stringify(x) !== JSON.stringify(mine[i])) kept++;
        });
      }
      function byTime(x, y) { return (x.updated || 0) > (y.updated || 0); }
      return pAll().then(function (all) {
        var my = {}; all.forEach(function (p) { my[p.code] = p; });
        return Promise.all(ps.map(function (p) {
          var m = my[p.code];
          if (!m) return pPut(p);
          if (ptime(p) > ptime(m)) return pPut(m.cat && !p.cat ? keepMine(p, m) : p);
          if ((m.own || m.edited) && baseData(m) !== baseData(p)) kept++;
        }));
      }).then(function () {
        mergeById(profiles, d.profiles, byTime);
        Object.keys(d.marks || {}).forEach(function (k) { if (!marks[k]) marks[k] = d.marks[k]; });
        var seen = {}; history = history.concat(d.history || []).sort(function (a, b) { return b.t - a.t; }).filter(function (h) { if (seen[h.code]) return false; seen[h.code] = 1; return true; });
        Object.keys(d.diary || {}).forEach(function (pid) { diary[pid] = diary[pid] || {}; Object.keys(d.diary[pid]).forEach(function (day) { if (!diary[pid][day] || !diary[pid][day].length) diary[pid][day] = d.diary[pid][day]; }); });
        mergeById(recipes, d.recipes, byTime);
        if (d.shop && d.shop.lists) {
          d.shop.lists.forEach(function (l) { if (!shop.lists.some(function (x) { return x.id === l.id; })) shop.lists.push(l); });
          (d.shop.tpls || []).forEach(function (t) { shop.tpls = shop.tpls || []; if (!shop.tpls.some(function (x) { return x.id === t.id; })) shop.tpls.push(t); });
        }
        // справочник покупок: у каждого товара есть счётчик, сколько раз его брали; он только растёт
        var k0 = kept;
        mergeById(shopCat.items, d.shopCat && d.shopCat.items, function (x, y) { return (x.updated || 0) !== (y.updated || 0) ? byTime(x, y) : (x.n || 0) > (y.n || 0); }, function (y, x) { x.n = y.n = Math.max(x.n || 0, y.n || 0); });
        kept = k0;
        return Promise.all([saveProfiles(), saveMarks(), saveHistory(), saveDiary(), saveRecipes(), saveShop(), saveCat()]).then(function () { toast(T('impDone') + ps.length + ' ' + T('products') + (kept ? T('impKept') + kept : '')); refreshCurrent(); });
      });
    });
  }


  // ---------- общий вызов Claude (ключ пользователя) ----------
  function askClaude(content, schema, maxTokens) {
    var oc = {effort: 'low'}; if (schema) oc.format = {type: 'json_schema', schema: schema};
    return fetchT('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-api-key': S.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'anthropic-beta': 'server-side-fallback-2026-07-01'},
      body: JSON.stringify({model: S.model || 'claude-opus-5-5', max_tokens: maxTokens || 4000, fallbacks: 'default', output_config: oc, messages: [{role: 'user', content: content}]})
    }, 90000).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status)); return j; }); })
      .then(function (j) {
        if (j.stop_reason === 'refusal') throw new Error('refusal');
        if (j.stop_reason === 'max_tokens') throw new Error(T('aiCut'));
        var t = (j.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('').trim();
        if (!t) throw new Error('empty');
        return schema ? JSON.parse(t) : t;
      });
  }
  function familyNotes() {
    var conds = {};
    profiles.forEach(function (pr) {
      Object.keys(pr.cond || {}).forEach(function (c) { if (pr.cond[c]) conds[c] = 1; });
      (pr.allergies || []).forEach(function (a) { conds['allergy: ' + a] = 1; });
      var age = E.ageYears(pr.birth); if (age != null && age < 3) conds['child under 3'] = 1;
    });
    return Object.keys(conds).join(', ') || 'none';
  }

  // ---------- покупки: справочник + списки ----------
  var shop = null, shopCat = null, shopUndo = null, shopTab = 'list', catViewMode = 'dep';
  var DEPS = SHOPCAT.DEPS, DEPMAP = {}; DEPS.forEach(function (d, i) { DEPMAP[d[0]] = {key: d[0], icon: d[1], color: d[2], ru: d[3], uk: d[4], i: i}; });
  var CAT2DEP = {dairy: 'dairy', meat: 'meat', bread: 'bread', grain: 'grain', veg: 'veg', sweet: 'sweet', drink: 'drink', sauce: 'groc', canned: 'groc', baby: 'baby', food_other: 'other', beauty: 'hyg', chem: 'chem', things: 'house'};
  function depName(k) { var d = DEPMAP[k] || DEPMAP.other; return d.icon + ' ' + (S.lang === 'uk' ? d.uk : d.ru); }
  function depColor(k) { return (DEPMAP[k] || DEPMAP.other).color; }
  function saveShop() { srvSoon(); return kvSet('shop', shop); }
  function saveCat() { return kvSet('shopCat', shopCat); }
  function curList() { return shop.lists.filter(function (l) { return l.id === shop.cur; })[0] || shop.lists[0]; }
  function ciName(c) { return c.nm || (S.lang === 'uk' ? c.uk : c.ru) || c.ru || c.uk || ''; }
  function seedCat(oldDict) {
    var items = [];
    DEPS.forEach(function (d) { (SHOPCAT.SEED[d[0]] || '').split(';').forEach(function (x, i) { var p = x.split('|'); if (p[0]) items.push({id: 's-' + d[0] + '-' + i, ru: p[0], uk: p[1] || p[0], dep: d[0], n: 0}); }); });
    shopCat = {v: 1, items: items};
    Object.keys(oldDict || {}).forEach(function (k) { var c = ensureCat(k); c.n += oldDict[k]; });
  }
  function findCat(t) {
    var k = E.norm(t).trim();
    return shopCat.items.filter(function (c) { return E.norm(c.nm || '') === k || E.norm(c.ru || '') === k || E.norm(c.uk || '') === k; })[0];
  }
  function guessDep(t) {
    var c = findCat(t); if (c) return c.dep;
    var g = E.guessCategory({name: t});
    if (g === 'food_other') { var h = E.guessCategory({name: t, kind: 'home'}); if (h === 'chem') g = 'chem'; }
    return CAT2DEP[g] || 'other';
  }
  function ensureCat(t, dep) {
    var c = findCat(t);
    if (!c) { c = {id: 'c' + Date.now() + Math.random().toString(36).slice(2, 6), nm: String(t).trim(), dep: dep || guessDep(t), n: 0}; shopCat.items.push(c); }
    return c;
  }
  function openItemOf(L, c) { return L.items.filter(function (x) { return !x.done && (x.ref === c.id || E.norm(x.t) === E.norm(ciName(c))); })[0]; }
  function addToList(texts, list, dep) {
    list = list || curList();
    texts.forEach(function (t) {
      t = String(t || '').trim(); if (!t) return;
      var c = ensureCat(t, dep); c.n = (c.n || 0) + 1;
      if (openItemOf(list, c)) return;
      var old = list.items.filter(function (x) { return x.done && (x.ref === c.id || E.norm(x.t) === E.norm(t)); })[0];
      if (old) { old.done = false; delete old.dt; return; }
      list.items.push({id: 'i' + Date.now() + Math.random().toString(36).slice(2, 6), t: ciName(c), cat: c.dep, ref: c.id});
    });
    shopUndo = null;
    return Promise.all([saveShop(), saveCat()]);
  }
  function parseList(text) {
    return String(text || '').split(/[\n,;]+/).map(function (l) { return l.replace(/^[\s•\-–*☐☑✓✔️✅▫️·]+|^\d+[.)]\s*/g, '').trim(); })
      .filter(function (l) { return l && l.indexOf('🛒') !== 0; });
  }
  function itemDep(x) { return DEPMAP[x.cat] ? x.cat : (CAT2DEP[x.cat] || guessDep(x.t)); }
  function renderShop() {
    var L = curList();
    $('segList').classList.toggle('on', shopTab === 'list'); $('segCat').classList.toggle('on', shopTab === 'cat');
    var openN = L.items.filter(function (x) { return !x.done; }).length;
    $('segList').textContent = T('segList') + ' (' + openN + ')'; $('segCat').textContent = T('segCat');
    $('shopListBox').hidden = shopTab !== 'list'; $('shopCatBox').hidden = shopTab !== 'cat';
    $('shopSel').innerHTML = shop.lists.map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.name) + ' (' + l.items.filter(function (x) { return !x.done; }).length + ')</option>'; }).join('');
    $('shopSel').value = L.id;
    $('srvSt').hidden = !L.srv; $('srvSt').textContent = srvState;
    if (shopTab === 'cat') { renderCatalog(); return; }
    var open = L.items.filter(function (x) { return !x.done; }).map(function (x, i) { return [x, i]; })
      .sort(function (a, b) { return ((DEPMAP[itemDep(a[0])] || DEPMAP.other).i - (DEPMAP[itemDep(b[0])] || DEPMAP.other).i) || (a[1] - b[1]); }).map(function (a) { return a[0]; });
    var done = L.items.filter(function (x) { return x.done; }).sort(function (a, b) { return (a.dt || 0) - (b.dt || 0); });
    $('shopList').innerHTML = open.map(function (x) { return '<li class="it" data-id="' + esc(x.id) + '" style="border-left-color:' + depColor(itemDep(x)) + '"><span class="ck"></span><span class="grow tx">' + esc(x.t) + '</span><button class="sm" data-ed="1">✎</button></li>'; }).join('') ||
      '<li class="muted">' + esc(done.length ? T('shopAllDone') : T('shopEmpty')) + '</li>';
    $('shopDoneList').innerHTML = done.map(function (x) { return '<li data-id="' + esc(x.id) + '"><span class="grow">' + esc(x.t) + '</span></li>'; }).join('');
    document.querySelectorAll('#shopList li[data-id], #shopDoneList li[data-id]').forEach(function (li) {
      li.onclick = function (e) {
        var x = L.items.filter(function (i) { return i.id === li.dataset.id; })[0]; if (!x) return;
        if (e.target.dataset.ed) { itemSheet(L, x); return; }
        x.done = !x.done; if (x.done) x.dt = Date.now(); else delete x.dt;
        shopUndo = null; saveShop(); renderShop();
      };
    });
    $('btnShopUndo').hidden = !shopUndo;
    $('btnShopClear').hidden = !done.length;
    var seen = {}, opts = shopCat.items.slice().sort(function (a, b) { return (b.n || 0) - (a.n || 0); }).map(ciName);
    $('shopDl').innerHTML = opts.filter(function (o) { var k = o.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; }).map(function (o) { return '<option value="' + esc(o) + '">'; }).join('');
  }
  function renderCatalog() {
    var L = curList(), q = E.norm($('catQ').value).trim();
    $('catView').innerHTML = [['dep', 'catByDep'], ['abc', 'catAbc'], ['fav', 'catFav']].map(function (v) { return '<button class="chip' + (catViewMode === v[0] ? ' sel' : '') + '" data-v="' + v[0] + '">' + esc(T(v[1])) + '</button>'; }).join('');
    document.querySelectorAll('#catView .chip').forEach(function (b) { b.onclick = function () { catViewMode = b.dataset.v; renderCatalog(); }; });
    $('catHint').textContent = T('catHint') + ' «' + L.name + '».';
    var letters = null, items = shopCat.items.filter(function (c) { return !q || E.norm(ciName(c)).indexOf(q) >= 0; });
    function row(c) {
      var on = !!openItemOf(L, c);
      return '<li class="link' + (on ? ' on' : '') + '" data-code="' + c.id + '"><span class="sq" style="background:' + depColor(c.dep) + '"></span><span class="grow tx">' + esc(ciName(c)) + '</span><span class="mk">' + (on ? '✓' : '') + '</span><button class="sm" data-ed="' + c.id + '">✎</button></li>';
    }
    function byName(a, b) { return E.norm(ciName(a)).localeCompare(E.norm(ciName(b)), S.lang === 'uk' ? 'uk' : 'ru'); }
    var h = '';
    if (q && !items.some(function (c) { return E.norm(ciName(c)) === q; })) h += '<li class="link" data-code="+new"><span class="sq" style="background:var(--acc)"></span><b class="grow">' + esc(T('catAddNew')) + ' «' + esc($('catQ').value.trim()) + '»</b></li>';
    if (catViewMode === 'dep') {
      DEPS.forEach(function (d) {
        var part = items.filter(function (c) { return (DEPMAP[c.dep] ? c.dep : 'other') === d[0]; }).sort(byName);
        if (!part.length) return;
        var cnt = part.filter(function (c) { return openItemOf(L, c); }).length;
        h += '<li class="grp" style="color:' + d[2] + '">' + esc(depName(d[0])) + (cnt ? ' · ✓ ' + cnt : '') + '</li>' + part.map(row).join('');
      });
    } else if (catViewMode === 'abc') {
      var letter = '';
      letters = [];
      items.sort(byName).forEach(function (c) { var l = ciName(c).charAt(0).toUpperCase(); if (l !== letter) { letter = l; letters.push(l); h += '<li class="grp" id="az-' + letters.length + '">' + esc(l) + '</li>'; } h += row(c); });
    } else {
      var fav = items.filter(function (c) { return c.n > 0; }).sort(function (a, b) { return (b.n - a.n) || byName(a, b); });
      h += fav.map(row).join('') || '<li class="muted">' + esc(T('catFavNone')) + '</li>';
    }
    $('catList').innerHTML = h || '<li class="muted">' + esc(T('nothing')) + '</li>';
    $('catList').style.marginRight = catViewMode === 'abc' ? '18px' : '';
    $('catAz').innerHTML = catViewMode === 'abc' && letters ? letters.map(function (l, i) { return '<a href="#" data-i="' + (i + 1) + '">' + esc(l) + '</a>'; }).join('') : '';
    document.querySelectorAll('#catAz a').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var el = $('az-' + a.dataset.i); if (el) el.scrollIntoView({block: 'start'}); }; });
    document.querySelectorAll('#catList li.link').forEach(function (li) {
      li.onclick = function (e) {
        var id = li.dataset.code;
        if (e.target.dataset.ed) { catItemSheet(shopCat.items.filter(function (c) { return c.id === e.target.dataset.ed; })[0]); return; }
        if (id === '+new') { catItemSheet(null, $('catQ').value.trim()); return; }
        var c = shopCat.items.filter(function (x) { return x.id === id; })[0]; if (!c) return;
        var it = openItemOf(L, c);
        if (it) { L.items = L.items.filter(function (x) { return x !== it; }); saveShop(); renderShop(); }
        else addToList([ciName(c)]).then(renderShop);
      };
    });
  }
  function depChips(id, sel) {
    return '<div class="chips" id="' + id + '">' + DEPS.map(function (d) { return '<button class="chip' + (sel === d[0] ? ' sel' : '') + '" data-c="' + d[0] + '"><span class="sq" style="display:inline-block;width:12px;height:12px;vertical-align:-1px;background:' + d[2] + '"></span> ' + esc(depName(d[0])) + '</button>'; }).join('') + '</div>';
  }
  function bindDepChips(id, fn) { document.querySelectorAll('#' + id + ' .chip').forEach(function (b) { b.onclick = function () { fn(b.dataset.c); document.querySelectorAll('#' + id + ' .chip').forEach(function (z) { z.classList.toggle('sel', z === b); }); }; }); }
  function catItemSheet(c, newName) {
    var dep = c ? c.dep : guessDep(newName || '');
    sheet('<h2 style="margin-top:0">' + esc(c ? T('catEdit') : T('catNew')) + '</h2><input id="ciT" value="' + esc(c ? ciName(c) : newName || '') + '"><label>' + esc(T('dep')) + '</label>' + depChips('ciDep', dep) +
      '<div class="row" style="margin-top:10px"><button class="main grow" id="ciOk">' + esc(c ? T('save') : T('catAddList')) + '</button>' + (c ? '<button class="bad" id="ciDel">' + esc(T('del')) + '</button>' : '') + '</div>');
    bindDepChips('ciDep', function (k) { dep = k; });
    $('ciOk').onclick = function () {
      var t = $('ciT').value.trim(); if (!t) return;
      if (c) {
        if (t !== ciName(c)) c.nm = t; c.dep = dep; c.updated = Date.now();
        shop.lists.forEach(function (l) { l.items.forEach(function (x) { if (x.ref === c.id) { x.t = ciName(c); x.cat = c.dep; } }); });
        Promise.all([saveCat(), saveShop()]).then(function () { closeSheet(); renderShop(); });
      } else { $('catQ').value = ''; addToList([t], null, dep).then(function () { closeSheet(); renderShop(); }); }
    };
    if ($('ciDel')) $('ciDel').onclick = function () { if (!confirm(T('confirmDel'))) return; shopCat.items = shopCat.items.filter(function (x) { return x !== c; }); saveCat().then(function () { closeSheet(); renderShop(); }); };
  }
  function itemSheet(L, x) {
    var dep = itemDep(x);
    sheet('<h2 style="margin-top:0">' + esc(T('shopItem')) + '</h2><input id="siT" value="' + esc(x.t) + '"><label>' + esc(T('dep')) + '</label>' + depChips('siDep', dep) +
      '<div class="row" style="margin-top:10px"><button class="main grow" id="siOk">' + esc(T('save')) + '</button><button class="bad" id="siDel">' + esc(T('fromList')) + '</button></div>');
    bindDepChips('siDep', function (k) { dep = k; });
    $('siOk').onclick = function () {
      var t = $('siT').value.trim(); if (t) x.t = t; x.cat = dep;
      var c = x.ref && shopCat.items.filter(function (i) { return i.id === x.ref; })[0];
      if (c) { if (c.dep !== dep || (t && t !== ciName(c))) c.updated = Date.now(); c.dep = dep; if (t && t !== ciName(c)) c.nm = t; }
      Promise.all([saveShop(), saveCat()]).then(function () { closeSheet(); renderShop(); });
    };
    $('siDel').onclick = function () { L.items = L.items.filter(function (i) { return i !== x; }); saveShop(); closeSheet(); renderShop(); };
  }
  // ---------- общий список на домашнем сервере ----------
  var SRVF = ['t', 'cat', 'done', 'dt'], srvBusy = false, srvAgain = false, srvTimer = 0, srvState = '', srvBad = false, srvOkAt = '';
  function srvList() { return shop && shop.lists.filter(function (l) { return l.srv; })[0]; }
  function srvSoon() { if (!srvList() || !S.srvUrl) return; clearTimeout(srvTimer); srvTimer = setTimeout(srvSync, 400); }
  function srvPick(x) { var o = {id: x.id}; SRVF.forEach(function (k) { if (x[k] !== undefined && x[k] !== null && x[k] !== false) o[k] = x[k]; }); return o; }
  function srvOps(L) {
    var base = L.base || {}, ops = [], seen = {};
    L.items.forEach(function (x) {
      seen[x.id] = 1; var b = base[x.id], o = srvPick(x);
      if (!b) { ops.push({op: 'add', item: o}); return; }
      var ch = {id: x.id}, any = false;
      SRVF.forEach(function (k) { if (JSON.stringify(o[k]) !== JSON.stringify(b[k])) { ch[k] = k === 'done' ? !!o[k] : (o[k] === undefined ? null : o[k]); any = true; } });
      if (any) ops.push({op: 'upd', item: ch});
    });
    Object.keys(base).forEach(function (id) { if (!seen[id]) ops.push({op: 'del', item: {id: id}}); });
    return ops;
  }
  function srvSync() {
    var L = srvList(); if (!L || !S.srvUrl) return Promise.resolve();
    if (srvBusy) { srvAgain = true; return Promise.resolve(); }
    srvBusy = true; srvAgain = false;
    var ops = srvOps(L), before = JSON.stringify(L.items);
    return fetchT(S.srvUrl.replace(/\/+$/, '') + '/api/sync', {method: 'POST', cache: 'no-store', headers: {'Content-Type': 'application/json', 'X-Key': S.srvKey || ''}, body: JSON.stringify({ops: ops})})
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (db) {
        srvOkAt = new Date().toLocaleTimeString(S.lang === 'uk' ? 'uk' : 'ru', {hour: '2-digit', minute: '2-digit'});
        srvBad = false; srvState = T('srvOk') + srvOkAt;
        if (srvAgain || JSON.stringify(L.items) !== before) {
          // ответ не применяем (список правили во время запроса), но запоминаем, что сервер уже получил отправленное
          var got = {}; (db.items || []).forEach(function (it) { got[it.id] = it; }); L.base = L.base || {};
          ops.forEach(function (o) { var id = o.item.id; if (o.op === 'del') delete L.base[id]; else if (got[id]) L.base[id] = srvPick(got[id]); });
          srvAgain = true; return;
        }
        var old = {}; L.items.forEach(function (x) { old[x.id] = x; });
        L.base = {}; L.items = (db.items || []).map(function (it) {
          var b = srvPick(it); L.base[it.id] = b;
          var x = old[it.id] || {id: it.id};
          SRVF.forEach(function (k) { if (b[k] === undefined || b[k] === null) delete x[k]; else x[k] = b[k]; });
          if (!x.ref) { var c = findCat(x.t); if (c) x.ref = c.id; }
          return x;
        });
        if (srvSplitNew(L, old)) srvAgain = true;
        kvSet('shop', shop);
        if (cur === 'v-shop' && JSON.stringify(L.items) !== before) renderShop();
      })
      .catch(function (e) {
        // что именно не так, сколько правок ждёт отправки и когда связь была в последний раз
        var n = srvOps(L).length;
        srvBad = true;
        srvState = (/HTTP 401/.test(e && e.message) ? T('srvKeyErr') : navigator.onLine === false ? T('srvNoNet') : T('srvErr')) +
          (n ? ' · ' + T('srvPend') + n : '') + (srvOkAt ? ' · ' + T('srvLast') + srvOkAt : '');
      })
      .then(function () { srvBusy = false; if ($('srvSt')) { $('srvSt').textContent = srvState; } if (srvAgain) srvSoon(); });
  }
  // «молоко хлеб» без запятых (диктовка) -> отдельные пункты по словам справочника.
  // Незнакомые слова подряд остаются одним пунктом («стегно»), прилагательное прилипает к следующему слову («красный перец»).
  var QTY = /^(\d+([.,]\d+)?|пол|один|одна|одно|два|две|три|четыре|пять|десят.*|дюжин.*|кг|кило.*|грам.*|г|л|литр.*|пач.*|шт.*|штук.*|бутыл.*|банк.*|упаков.*|пакет.*)$/;
  function splitByCat(t) {
    var w = E.norm(t).replace(/[.,!?]/g, ' ').split(' ').filter(Boolean); if (w.length < 2) return null;
    var first = {}, bag = {};
    shopCat.items.forEach(function (c) { [c.nm, c.ru, c.uk].forEach(function (n) { n = E.norm(n || ''); if (!n) return; var p = n.split(' '); if (p[0].length >= 3) first[p[0]] = 1; if (p.length > 1) bag[p.slice().sort().join(' ')] = c; }); });
    function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
    function isAdj(x) { return /(ый|ий|ой|ая|яя|ое|ее|ые|ие|ні|на|не)$/.test(x) && x.length > 4; }
    function gen(x, adj) {
      x = E.norm(x);
      if (adj) return /(ый|ий|ой)$/.test(x) ? 'm' : /(ая|яя|на)$/.test(x) ? 'f' : /(ое|ее|не)$/.test(x) ? 'n' : 'p';
      return /[ая]$/.test(x) ? 'f' : /[оеё]$/.test(x) ? 'n' : /[ыи]$/.test(x) ? 'p' : /ь$/.test(x) ? '' : 'm';
    }
    function sameGender(noun, adj) { return gen(noun, false) === gen(adj, true); }
    var out = [], run = [], known = 0, i = 0, lastSoft = false;
    function flush() {
      if (!run.length) return;
      if (lastSoft && out.length && run.every(isAdj)) out[out.length - 1] += ' ' + run.join(' ');   // «сок апельсиновый»
      else out.push(cap(run.join(' ')));
      run = []; lastSoft = false;
    }
    while (i < w.length) {
      var hit = null;
      for (var n = Math.min(3, w.length - i); n >= 1 && !hit; n--) {
        var ph = w.slice(i, i + n), c = findCat(ph.join(' ')) || (n > 1 && bag[ph.slice().sort().join(' ')]);
        if (c) hit = [n, ciName(c), true]; else if (n === 1 && first[ph[0]]) hit = [1, cap(ph[0]), false];
      }
      if (QTY.test(w[i]) && (run.length || out.length)) { if (run.length) run.push(w[i]); else out[out.length - 1] += ' ' + w[i]; i++; continue; }   // «молоко 2», «яйца два десятка»
      if (!hit) { run.push(w[i]); i++; continue; }
      known++;
      // «сок яблочный хлеб»: прилагательное сразу после известного продукта и того же рода остаётся с ним, а не уходит к следующему слову
      if (run.length === 1 && lastSoft && out.length && isAdj(run[0]) && !hit[2] && sameGender(out[out.length - 1], run[0])) { out[out.length - 1] += ' ' + run[0]; run = []; lastSoft = false; }
      if (run.length && isAdj(run[run.length - 1]) && !hit[2]) { lastSoft = false; run.push(w[i]); flush(); }
      else { flush(); out.push(hit[1]); lastSoft = hit[0] === 1; }
      i += hit[0];
    }
    flush();
    return known && out.length > 1 ? out : null;
  }
  // «хлеб раз торт два сметана три» / «хлеб 1 торт 2»: счёт по порядку 1, 2, 3… отделяет покупки
  var NUMW = [['раз', 'один', 'одна', 'одно', '1'], ['два', 'две', '2'], ['три', '3'], ['четыре', 'чотири', '4'], ['пять', 'п\'ять', '5'], ['шесть', 'шість', '6'], ['семь', 'сім', '7'], ['восемь', 'вісім', '8'], ['девять', 'дев\'ять', '9'], ['десять', '10'],
    ['одиннадцать', 'одинадцять', '11'], ['двенадцать', 'дванадцять', '12'], ['тринадцать', 'тринадцять', '13'], ['четырнадцать', 'чотирнадцять', '14'], ['пятнадцать', 'п\'ятнадцять', '15']];
  function splitByCount(t) {
    var w = E.norm(t).replace(/[.,!?]/g, ' ').split(' ').filter(Boolean), next = 0, out = [], cur = [];
    w.forEach(function (x) {
      if (next < NUMW.length && NUMW[next].indexOf(x) >= 0 && cur.length) { out.push(cur.join(' ')); cur = []; next++; }
      else cur.push(x);
    });
    if (next < 2) return null;   // нужен счёт хотя бы до двух, иначе это может быть количество («молоко 1»)
    if (cur.length) out.push(cur.join(' '));
    return out.map(function (x) { var c = findCat(x); return c ? ciName(c) : x.charAt(0).toUpperCase() + x.slice(1); });
  }
  function srvSplitNew(L, old) {
    var did = false;
    L.items.slice().forEach(function (x) {
      if (old[x.id] || x.done) return; var parts = splitByCount(x.t) || splitByCat(x.t); if (!parts) return;
      var at = L.items.indexOf(x); did = true;
      L.items.splice.apply(L.items, [at, 1].concat(parts.map(function (t, k) { var c = findCat(t); return {id: 'i' + Date.now() + k + Math.random().toString(36).slice(2, 6), t: t, cat: c ? c.dep : guessDep(t), ref: c && c.id}; })));
    });
    return did;
  }
  function srvConnect(url, key) {
    S.srvUrl = String(url || '').trim().replace(/\/+$/, ''); S.srvKey = String(key || '').trim(); saveSettings();
    var L = srvList();
    if (!L) { L = {id: 'srv', name: T('srvList'), srv: true, items: [], base: {}}; shop.lists.unshift(L); }
    shop.cur = L.id; kvSet('shop', shop);
    return srvSync().then(function () { toast(srvBad ? srvState : T('srvDone')); });
  }
  setInterval(function () { if (cur === 'v-shop' && !document.hidden) srvSync(); }, 15000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && cur === 'v-shop') srvSync(); });
  $('segList').onclick = function () { shopTab = 'list'; renderShop(); };
  $('segCat').onclick = function () { shopTab = 'cat'; renderShop(); };
  $('catQ').oninput = function () { renderCatalog(); };
  $('shopSel').onchange = function () { shop.cur = this.value; saveShop(); renderShop(); };
  function splitSpoken(list) { var out = []; list.forEach(function (t) { out = out.concat(splitByCount(t) || splitByCat(t) || [t]); }); return out; }
  function shopAddInput() { var v = $('shopIn').value; if (!v.trim()) return; addToList(splitSpoken(parseList(v))).then(function () { $('shopIn').value = ''; renderShop(); }); }
  $('btnShopAdd').onclick = shopAddInput;
  $('shopIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') shopAddInput(); });
  $('btnShopClear').onclick = function () {
    var L = curList(); shopUndo = {id: L.id, items: L.items.filter(function (x) { return x.done; })};
    L.items = L.items.filter(function (x) { return !x.done; }); saveShop(); renderShop(); $('btnShopUndo').hidden = false;
  };
  $('btnShopUndo').onclick = function () {
    if (!shopUndo) return; var L = shop.lists.filter(function (l) { return l.id === shopUndo.id; })[0];
    if (L) L.items = L.items.concat(shopUndo.items); shopUndo = null; saveShop(); renderShop();
  };
  function listText(L) { return '🛒 ' + L.name + '\n' + L.items.filter(function (x) { return !x.done; }).map(function (x) { return '• ' + x.t; }).join('\n'); }
  $('btnShopSend').onclick = function () {
    var t = listText(curList());
    if (navigator.share) navigator.share({text: t}).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast(T('copied')); });
  };
  $('btnShopPaste').onclick = function () {
    sheet('<h2 style="margin-top:0">' + esc(T('shopPaste')) + '</h2><div class="hint">' + esc(T('shopPasteHint')) + '</div><textarea id="spT"></textarea><button class="main wide" style="margin-top:10px" id="spOk">' + esc(T('add')) + '</button>');
    $('spOk').onclick = function () { addToList(parseList($('spT').value)).then(function () { closeSheet(); renderShop(); }); };
  };
  $('btnShopMenu').onclick = function () {
    var L = curList(), acts = [['new', T('listNew')], ['ren', T('listRen')], ['tpl', T('tplSave')], ['fromTpl', T('tplUse')]];
    if (shop.lists.length > 1) acts.push(['del', T('listDel')]);
    sheet('<h2 style="margin-top:0">' + esc(L.name) + '</h2><ul class="list card" id="smList">' + acts.map(function (a) { return '<li class="link" data-code="' + a[0] + '"><span class="grow">' + esc(a[1]) + '</span></li>'; }).join('') + '</ul>');
    bindLinks('#smList', function (a) {
      if (a === 'new') { var n = prompt(T('listName'), ''); if (!n) return; var nl = {id: 'l' + Date.now(), name: n.trim(), items: []}; shop.lists.push(nl); shop.cur = nl.id; }
      if (a === 'ren') { var r = prompt(T('listName'), L.name); if (!r) return; L.name = r.trim(); }
      if (a === 'tpl') {
        var tn = prompt(T('tplName'), L.name); if (!tn) return;
        shop.tpls = (shop.tpls || []).filter(function (t) { return t.name !== tn.trim(); });
        shop.tpls.push({id: 't' + Date.now(), name: tn.trim(), items: L.items.map(function (x) { return {t: x.t, cat: x.cat, ref: x.ref}; })});
        toast(T('tplSaved'));
      }
      if (a === 'fromTpl') { tplSheet(); return; }
      if (a === 'del') { if (!confirm(T('confirmDel'))) return; shop.lists = shop.lists.filter(function (l) { return l !== L; }); shop.cur = shop.lists[0].id; }
      saveShop(); closeSheet(); renderShop();
    });
  };
  function tplSheet() {
    var tp = shop.tpls || [];
    sheet('<h2 style="margin-top:0">' + esc(T('tplUse')) + '</h2>' + (tp.length ? '<ul class="list card" id="tpList">' + tp.map(function (t) { return '<li class="link" data-code="' + t.id + '"><div class="grow"><div>' + esc(t.name) + '</div><div class="muted small ell">' + esc(t.items.map(function (x) { return x.t; }).join(', ')) + '</div></div><button class="sm bad" data-del="' + t.id + '">✕</button></li>'; }).join('') + '</ul>' : '<div class="hint">' + esc(T('tplNone')) + '</div>'));
    document.querySelectorAll('#tpList button[data-del]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); if (!confirm(T('confirmDel'))) return; shop.tpls = tp.filter(function (t) { return t.id !== b.dataset.del; }); saveShop().then(tplSheet); }; });
    bindLinks('#tpList', function (id) {
      var t = tp.filter(function (x) { return x.id === id; })[0]; if (!t) return;
      var nl = {id: 'l' + Date.now(), name: t.name, items: t.items.map(function (x, i) { return {id: 'i' + Date.now() + i, t: x.t, cat: x.cat || guessDep(x.t), ref: x.ref}; })};
      shop.lists.push(nl); shop.cur = nl.id; shopTab = 'list'; saveShop(); closeSheet(); renderShop();
    });
  }

  // ---------- рецепты ----------
  var RSEC = [['breakfast', '🍳', 'Завтраки', 'Сніданки'], ['soup', '🍲', 'Супы', 'Супи'], ['main', '🍖', 'Вторые блюда', 'Другі страви'], ['side', '🥔', 'Гарниры', 'Гарніри'], ['salad', '🥗', 'Салаты', 'Салати'],
    ['bake', '🥧', 'Выпечка', 'Випічка'], ['dessert', '🍰', 'Десерты', 'Десерти'], ['sauce', '🥫', 'Соусы', 'Соуси'], ['drink', '🍹', 'Напитки', 'Напої'], ['preserve', '🫙', 'Заготовки', 'Заготовки'], ['kids', '🍼', 'Детское', 'Дитяче'], ['other', '📝', 'Другое', 'Інше']];
  function secName(k) { var s = RSEC.filter(function (x) { return x[0] === k; })[0] || RSEC[RSEC.length - 1]; return s[1] + ' ' + (S.lang === 'uk' ? s[3] : s[2]); }
  var recipes = [], cookHave = [], recTab = 'cook', baseRec = null, cookResult = null, bookSec = '', bookSort = 'new', curR = null;
  // фото рецептов лежат отдельными записями (rph:<id>), чтобы правка книги не переписывала все фото
  var rphSaved = {};
  function saveRecipes() {
    var jobs = [], alive = {};
    var slim = recipes.map(function (r) {
      if (!r.photo) return r;
      alive[r.id] = 1;
      if (rphSaved[r.id] !== r.photo) { rphSaved[r.id] = r.photo; jobs.push(kvSet('rph:' + r.id, r.photo)); }
      var c = {}; Object.keys(r).forEach(function (k) { if (k !== 'photo') c[k] = r[k]; }); c.ph = 1; return c;
    });
    Object.keys(rphSaved).forEach(function (id) { if (!alive[id]) { delete rphSaved[id]; jobs.push(kvDel('rph:' + id)); } });
    return Promise.all(jobs).then(function () { return kvSet('recipes', slim); });
  }
  function loadRecipePhotos() {
    var old = recipes.some(function (r) { return r.photo; });   // прежний формат: фото внутри списка
    return Promise.all(recipes.filter(function (r) { return r.ph && !r.photo; }).map(function (r) {
      return kvGet('rph:' + r.id, null).then(function (p) { if (p) { r.photo = p; rphSaved[r.id] = p; } });
    })).then(function () { if (old) return saveRecipes(); }).then(function () { if (cur === 'v-rec') refreshCurrent(); });
  }
  function loadBase() {
    if (baseRec) return Promise.resolve(baseRec);
    return fetchT('recipes.json', {cache: 'no-store'}, 15000).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (a) { baseRec = a; return a; });
  }
  function baseToRecipe(b, i) {
    var u = S.lang === 'uk' ? 1 : 0;
    return {id: 'base-' + i, src: 'base', name: b.n[u], sec: b.s, time: b.t, serv: b.p, ingr: b.i[u], ingrAlt: b.i[1 - u], steps: b.st[u]};
  }
  function recLines(r) { return r.ingrAlt ? r.ingr.map(function (x, i) { return [x, r.ingrAlt[i] || '']; }) : r.ingr; }
  function renderRec() {
    $('segCook').classList.toggle('on', recTab === 'cook'); $('segBook').classList.toggle('on', recTab === 'book');
    $('recCook').hidden = recTab !== 'cook'; $('recBook').hidden = recTab !== 'book';
    if (recTab === 'cook') renderCook(); else renderBook();
  }
  $('segCook').onclick = function () { recTab = 'cook'; renderRec(); };
  $('segBook').onclick = function () { recTab = 'book'; renderRec(); };
  function renderCook() {
    $('cookChips').innerHTML = cookHave.map(function (h, i) { return '<button class="chip sel" data-i="' + i + '">' + esc(h) + ' ✕</button>'; }).join('');
    document.querySelectorAll('#cookChips .chip').forEach(function (b) { b.onclick = function () { cookHave.splice(+b.dataset.i, 1); kvSet('cookHave', cookHave); cookResult = null; renderCook(); }; });
    $('btnCookClear').hidden = !cookHave.length;
    $('btnCookGo').disabled = !cookHave.length;
    $('cookRes').innerHTML = cookResult || '';
    bindCookRes();
  }
  function cookAdd() { var v = parseList($('cookIn').value); if (!v.length) return; v.forEach(function (x) { if (cookHave.indexOf(x) < 0) cookHave.push(x); }); $('cookIn').value = ''; kvSet('cookHave', cookHave); cookResult = null; renderCook(); }
  $('btnCookAdd').onclick = cookAdd;
  $('cookIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') cookAdd(); });
  $('btnCookClear').onclick = function () { cookHave = []; kvSet('cookHave', cookHave); cookResult = null; renderCook(); };
  $('btnCookCat').onclick = function () {
    pAll().then(function (all) {
      var food = all.filter(function (p) { return !p.missing && kindOf(p) === 'food' && p.name; });
      var names = food.map(function (p) { return E.decodeEnt(p.name).replace(/\s+\d+([.,]\d+)?\s*(%|г|кг|мл|л|g|kg|ml|l)\b.*$/i, '').trim(); });
      sheet('<h2 style="margin-top:0">' + esc(T('cookFromCat')) + '</h2>' + (food.length ? '<div class="chips" id="ccChips">' + names.map(function (n, i) { return '<button class="chip' + (cookHave.indexOf(n) >= 0 ? ' sel' : '') + '" data-i="' + i + '">' + esc(n) + '</button>'; }).join('') + '</div><button class="main wide" id="ccOk">' + esc(T('done')) + '</button>' : '<div class="hint">' + esc(T('histEmpty')) + '</div>'));
      document.querySelectorAll('#ccChips .chip').forEach(function (b) { b.onclick = function () { b.classList.toggle('sel'); }; });
      if ($('ccOk')) $('ccOk').onclick = function () {
        document.querySelectorAll('#ccChips .chip').forEach(function (b) { var n = names[+b.dataset.i], i = cookHave.indexOf(n); if (b.classList.contains('sel') && i < 0) cookHave.push(n); if (!b.classList.contains('sel') && i >= 0) cookHave.splice(i, 1); });
        kvSet('cookHave', cookHave); cookResult = null; closeSheet(); renderCook();
      };
    });
  };
  var cookFound = [];
  function scoreList(list) {
    return list.map(function (r) { var m = E.matchRecipe(recLines(r), cookHave); return {r: r, m: m}; })
      .filter(function (x) { return x.m.have.length; })
      .sort(function (a, b) { return (a.m.miss.length - b.m.miss.length) || (b.m.have.length - a.m.have.length); });
  }
  function resRow(x, idx) {
    var miss = x.m.miss.map(function (i) { return E.ingrName(x.r.ingr[i]); });
    return '<li class="link" data-code="' + idx + '"><div class="thumb">' + (x.r.photo ? '<img class="thumb" src="' + esc(x.r.photo) + '">' : secName(x.r.sec).split(' ')[0]) + '</div><div class="grow"><div>' + esc(x.r.name) + '</div><div class="small ' + (miss.length ? 'miss' : 'have') + '">' +
      esc(miss.length ? T('cookMiss') + miss.join(', ') : T('cookAll')) + '</div></div></li>';
  }
  $('btnCookGo').onclick = function () {
    cookFound = [];
    var h = '', own = scoreList(recipes).slice(0, 10);
    h += '<h3>📖 ' + esc(T('cookOwn')) + '</h3>';
    h += own.length ? '<ul class="list card" id="crOwn">' + own.map(function (x) { cookFound.push(x); return resRow(x, cookFound.length - 1); }).join('') + '</ul>' : '<div class="hint">' + esc(T('cookOwnNone')) + '</div>';
    h += '<h3>🏠 ' + esc(T('cookBase')) + '</h3><div id="crBase"><div class="prog">' + esc(T('loading')) + '</div></div>';
    if (S.apiKey) h += '<h3>🤖 ' + esc(T('cookAi')) + '</h3><div id="crAi"><button class="wide" id="btnCookAi">' + esc(T('cookAiBtn')) + '</button><div class="hint">' + esc(T('cookAiHint')) + '</div></div>';
    var q = encodeURIComponent((S.lang === 'uk' ? 'рецепт з ' : 'рецепт из ') + cookHave.join(', '));
    h += '<h3>🔎 ' + esc(T('cookWeb')) + '</h3><ul class="list card"><li><a class="grow" target="_blank" rel="noopener" href="https://www.google.com/search?q=' + q + '">Google</a><span>↗</span></li><li><a class="grow" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=' + q + '">YouTube</a><span>↗</span></li></ul>';
    cookResult = h; renderCook();
    loadBase().then(function (a) {
      var found = scoreList(a.map(baseToRecipe)).slice(0, 12);
      var el = $('crBase'); if (!el) return;
      el.innerHTML = found.length ? '<ul class="list card" id="crB">' + found.map(function (x) { cookFound.push(x); return resRow(x, cookFound.length - 1); }).join('') + '</ul>' : '<div class="hint">' + esc(T('cookBaseNone')) + '</div>';
      cookResult = $('cookRes').innerHTML; bindCookRes();
    }).catch(function () { var el = $('crBase'); if (el) el.innerHTML = '<div class="hint">' + esc(T('needNet')) + '</div>'; cookResult = $('cookRes').innerHTML; bindCookRes(); });
  };
  function bindCookRes() {
    bindLinks('#cookRes', function (i) { var x = cookFound[+i]; if (x) openRecipe(x.r); });
    if ($('btnCookAi')) $('btnCookAi').onclick = cookAi;
  }
  var REC_SCHEMA = {type: 'object', additionalProperties: false, required: ['name', 'sec', 'time', 'serv', 'ingr', 'steps', 'note'], properties: {
    name: {type: 'string'}, sec: {type: 'string', enum: RSEC.map(function (s) { return s[0]; })}, time: {type: ['integer', 'null']}, serv: {type: ['integer', 'null']},
    ingr: {type: 'array', items: {type: 'string'}}, steps: {type: 'string'}, note: {type: 'string'}}};
  function cookAi() {
    var box = $('crAi'); box.innerHTML = '<div class="prog">' + esc(T('aiRecRun')) + '</div>';
    var lang = S.lang === 'uk' ? 'Ukrainian' : 'Russian';
    var prompt = 'Products available at home: ' + cookHave.join(', ') + '.\nFamily health notes (no names): ' + familyNotes() +
      '.\nSuggest 3 to 5 home recipes for a family in Ukraine that mostly use these products; basic pantry items (salt, oil, spices, flour, sugar) may be assumed. Write everything in ' + lang + '. ' +
      'ingr: one ingredient per item in the form "Name — amount". steps: numbered steps, one per line. note: one short line on why it fits, plus a caution if a family note matters; mention kcal per serving if you can estimate it. sec: the section key. Plain text, no markdown.';
    askClaude(prompt, {type: 'object', additionalProperties: false, required: ['recipes'], properties: {recipes: {type: 'array', items: REC_SCHEMA}}}, 6000).then(function (d) {
      var list = (d.recipes || []).map(function (r, i) { r.id = 'ai-' + Date.now() + '-' + i; r.src = 'ai'; return r; });
      var el = $('crAi'); if (!el) return;
      el.innerHTML = list.length ? '<ul class="list card">' + list.map(function (r) { cookFound.push({r: r, m: E.matchRecipe(r.ingr, cookHave)}); return resRow(cookFound[cookFound.length - 1], cookFound.length - 1); }).join('') + '</ul><div class="hint">' + esc(T('aiRecNote')) + '</div>' : '<div class="hint">—</div>';
      cookResult = $('cookRes').innerHTML; bindCookRes();
    }).catch(function (e) { var el = $('crAi'); if (el) el.innerHTML = '<div class="hint">' + esc(T('aiFail') + (e.message || e)) + '</div>'; });
  }
  function openRecipe(r) {
    curR = r; show('v-recipe'); renderRecipe();
  }
  function renderRecipe() {
    var r = curR, own = r.src !== 'base' && r.src !== 'ai', m = cookHave.length ? E.matchRecipe(recLines(r), cookHave) : null;
    var h = '<h1 style="margin-bottom:4px">' + esc(r.name) + (r.star ? ' ⭐' : '') + '</h1><div>' + '<span class="tag">' + esc(secName(r.sec)) + '</span>' +
      (r.time ? '<span class="tag">⏱ ' + r.time + ' ' + esc(T('min')) + '</span>' : '') + (r.serv ? '<span class="tag">🍽 ' + r.serv + '</span>' : '') +
      '<span class="tag">' + esc(r.src === 'base' ? T('srcBase') : r.src === 'ai' ? T('srcAi') : T('srcBook')) + '</span></div>';
    if (r.photo) h += '<img class="photo" src="' + esc(r.photo) + '">';
    h += '<h3>' + esc(T('ringr')) + '</h3><ul class="list card">' + (r.ingr || []).map(function (x, i) {
      var cls = !m ? '' : m.have.indexOf(i) >= 0 ? 'have' : m.miss.indexOf(i) >= 0 ? 'miss' : '';
      return '<li class="' + cls + '">' + (m ? (cls === 'have' ? '✓ ' : cls === 'miss' ? '✗ ' : '· ') : '') + esc(x) + '</li>';
    }).join('') + '</ul>';
    h += '<h3>' + esc(T('rsteps')) + '</h3><div class="card" style="white-space:pre-wrap">' + esc(r.steps || '') + '</div>';
    if (r.note) h += '<div class="hint" style="white-space:pre-wrap">' + esc(r.note) + '</div>';
    h += '<div class="row wrap" style="margin:12px 0">';
    if (own) h += '<button class="sm' + (r.star ? ' main' : '') + '" id="rStar">⭐</button><button class="sm" id="rEdit">' + esc(T('edit')) + '</button>';
    else h += '<button class="sm main" id="rSave">' + esc(T('toBook')) + '</button>';
    h += '<button class="sm" id="rShop">' + esc(m && m.miss.length ? T('missToList') : T('allToList')) + '</button>';
    if (S.srvUrl) h += '<button class="sm" id="rIpad">' + esc(T('toIpad')) + '</button>';
    if (own) h += '<button class="sm bad" id="rDel">' + esc(T('del')) + '</button>';
    h += '</div>';
    $('recipeBox').innerHTML = h;
    if ($('rStar')) $('rStar').onclick = function () { r.star = !r.star; r.updated = Date.now(); saveRecipes(); renderRecipe(); };
    if ($('rEdit')) $('rEdit').onclick = function () { openREdit(r); };
    if ($('rSave')) $('rSave').onclick = function () {
      var c = {id: 'r' + Date.now(), src: 'book', from: r.src, name: r.name, sec: r.sec || 'other', time: r.time, serv: r.serv, ingr: (r.ingr || []).slice(), steps: r.steps || '', note: r.note || '', at: Date.now()};
      recipes.push(c); saveRecipes().then(function () { toast(T('saved')); curR = c; renderRecipe(); });
    };
    $('rShop').onclick = function () {
      var idx = m && m.miss.length ? m.miss : (r.ingr || []).map(function (x, i) { return i; }).filter(function (i) { return !E.isStaple(r.ingr[i]); });
      var items = idx.map(function (i) { return E.ingrName(r.ingr[i]); });
      addToList(items).then(function () { toast(T('addedToList') + items.length); });
    };
    if ($('rIpad')) $('rIpad').onclick = function () { sendIpad(r); };
    if ($('rDel')) $('rDel').onclick = function () { if (!confirm(T('confirmDel'))) return; recipes = recipes.filter(function (x) { return x !== r; }); saveRecipes().then(back); };
  }
  // Кухонный режим: рецепт по шагам уходит на домашний сервер, часы на iPad его показывают
  function ipadSteps(r) {
    var st = (r.ingr || []).length ? [{t: T('ingrHead') + ':\n' + r.ingr.join('\n'), min: null, ing: r.ingr.map(function (x) { return {t: x, n: E.ingrName(x)}; })}] : [];
    String(r.steps || '').split(/\n+/).forEach(function (x) {
      x = x.replace(/^\s*\d+\s*[.)]\s*/, '').trim(); if (!x) return;
      var m = x.match(/(\d+)(?:\s*[-–]\s*(\d+))?\s*(мин|хв)/i), hh = x.match(/(\d+)\s*(час|годин)/i);
      st.push({t: x, min: m ? +(m[2] || m[1]) : hh ? +hh[1] * 60 : null});
    });
    return st;
  }
  function sendIpad(r) {
    fetchT(S.srvUrl.replace(/\/+$/, '') + '/api/kitchen', {method: 'POST', cache: 'no-store', headers: {'Content-Type': 'application/json', 'X-Key': S.srvKey || ''}, body: JSON.stringify({name: r.name, steps: ipadSteps(r)})})
      .then(function (x) { if (!x.ok) throw new Error(x.status); toast(T('ipadSent')); }).catch(function () { toast(T('ipadErr')); });
  }
  function renderBook() {
    var q = E.norm($('bookSearch').value);
    $('bookSort').innerHTML = [['new', 'sortDate'], ['name', 'sortName'], ['star', 'sortMark']].map(function (o) { return '<option value="' + o[0] + '">' + esc(T(o[1])) + '</option>'; }).join('');
    $('bookSort').value = bookSort;
    var list = recipes.filter(function (r) { return !q || E.norm([r.name, (r.ingr || []).join(' '), r.note].join(' ')).indexOf(q) >= 0; });
    var cnt = {}; list.forEach(function (r) { cnt[r.sec || 'other'] = (cnt[r.sec || 'other'] || 0) + 1; });
    if (bookSec && !cnt[bookSec]) bookSec = '';
    $('bookSec').innerHTML = '<button class="chip' + (!bookSec ? ' sel' : '') + '" data-s="">' + esc(T('secAll')) + ' ' + list.length + '</button>' +
      RSEC.filter(function (s) { return cnt[s[0]]; }).map(function (s) { return '<button class="chip' + (bookSec === s[0] ? ' sel' : '') + '" data-s="' + s[0] + '">' + esc(secName(s[0])) + ' ' + cnt[s[0]] + '</button>'; }).join('');
    document.querySelectorAll('#bookSec .chip').forEach(function (b) { b.onclick = function () { bookSec = b.dataset.s; renderBook(); }; });
    if (bookSec) list = list.filter(function (r) { return (r.sec || 'other') === bookSec; });
    if (bookSort === 'new') list.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    else list.sort(function (a, b) { return (bookSort === 'star' ? (b.star ? 1 : 0) - (a.star ? 1 : 0) : 0) || E.norm(a.name).localeCompare(E.norm(b.name), 'uk'); });
    $('bookList').innerHTML = list.map(function (r) {
      return '<li class="link" data-code="' + r.id + '">' + (r.photo ? '<img class="thumb" src="' + esc(r.photo) + '">' : '<div class="thumb">' + secName(r.sec).split(' ')[0] + '</div>') + '<div class="grow"><div class="ell">' + esc(r.name) + '</div><div class="muted small ell">' + esc([secName(r.sec), r.time ? r.time + ' ' + T('min') : ''].filter(Boolean).join(' · ')) + '</div></div>' + (r.star ? '⭐' : '') + '</li>';
    }).join('') || '<li class="muted">' + esc(T('bookEmpty')) + '</li>';
    bindLinks('#bookList', function (id) { openRecipe(recipes.filter(function (r) { return r.id === id; })[0]); });
  }
  $('bookSearch').oninput = function () { renderBook(); };
  $('bookSort').onchange = function () { bookSort = this.value; renderBook(); };
  $('btnRecNew').onclick = function () { openREdit(null); };
  // Готовые рецепты: starter.json с сайта, выбранные разделы копируются в книгу
  $('btnRecStart').onclick = function () {
    fetch('starter.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (all) {
      var have = {}; recipes.forEach(function (r) { have[r.id] = 1; });
      var fresh = all.filter(function (r) { return r && r.id && !have[r.id]; });
      if (!fresh.length) { toast(T('startNone')); return; }
      var cnt = {}, sel = {}; fresh.forEach(function (r) { cnt[r.sec] = (cnt[r.sec] || 0) + 1; sel[r.sec] = 1; });
      function draw() {
        var n = fresh.filter(function (r) { return sel[r.sec]; }).length;
        sheet('<h2 style="margin-top:0">' + esc(T('startT')) + '</h2><div class="hint">' + esc(T('startHint')) + '</div><div class="chips" id="stSec">' +
          RSEC.filter(function (s) { return cnt[s[0]]; }).map(function (s) { return '<button class="chip' + (sel[s[0]] ? ' sel' : '') + '" data-s="' + s[0] + '">' + esc(secName(s[0])) + ' ' + cnt[s[0]] + '</button>'; }).join('') +
          '</div><button class="main wide" id="stOk"' + (n ? '' : ' disabled') + '>' + esc(T('startAdd')) + n + '</button>');
        document.querySelectorAll('#stSec .chip').forEach(function (b) { b.onclick = function () { sel[b.dataset.s] = !sel[b.dataset.s]; draw(); }; });
        $('stOk').onclick = function () {
          var add = fresh.filter(function (r) { return sel[r.sec]; }), now = Date.now();
          add.forEach(function (r, i) { r.src = 'book'; r.at = now - i; recipes.push(r); });
          saveRecipes().then(function () { closeSheet(); toast(T('startDone') + add.length); renderBook(); });
        };
      }
      draw();
    }).catch(function () { toast(T('startErr')); });
  };
  var editR = null;
  function openREdit(r) {
    editR = r ? JSON.parse(JSON.stringify(r)) : {id: 'r' + Date.now(), src: 'book', sec: 'main', ingr: [], at: Date.now()};
    $('reditTitle').textContent = r ? T('rEditT') : T('rNewT');
    $('rName').value = editR.name || ''; $('rTime').value = editR.time || ''; $('rServ').value = editR.serv || '';
    $('rSec').innerHTML = RSEC.map(function (s) { return '<option value="' + s[0] + '">' + esc(secName(s[0])) + '</option>'; }).join(''); $('rSec').value = editR.sec || 'other';
    $('rIngr').value = (editR.ingr || []).join('\n'); $('rSteps').value = editR.steps || ''; $('rNote').value = editR.note || '';
    $('rPhotoImg').hidden = !editR.photo; if (editR.photo) $('rPhotoImg').src = editR.photo;
    $('btnRAi').hidden = !S.apiKey; $('rOcrSt').textContent = '';
    show('v-redit');
  }
  $('btnRPhoto').onclick = function () { $('fRPhoto').click(); };
  $('fRPhoto').onchange = function () { var f = this.files[0]; this.value = ''; if (!f) return; shrink(f, 700).then(function (d) { editR.photo = d; $('rPhotoImg').src = d; $('rPhotoImg').hidden = false; }); };
  $('btnROcr').onclick = function () { $('fROcr').click(); };
  $('fROcr').onchange = function () {
    var f = this.files[0], st = $('rOcrSt'); this.value = ''; if (!f) return;
    ocr(f, st).then(function (t) {
      t = t.trim(); var el = $('rIngr').value.trim() ? $('rSteps') : $('rIngr');
      el.value = (el.value ? el.value + '\n' : '') + t; st.textContent = T('ocrDone');
    }).catch(function (e) { st.textContent = T('ocrFail') + (e.message || e); });
  };
  $('btnRAi').onclick = function () { $('fRAi').click(); };
  $('fRAi').onchange = function () {
    var files = Array.prototype.slice.call(this.files, 0, 4), st = $('rOcrSt'); this.value = ''; if (!files.length) return;
    st.textContent = T('aiRun');
    Promise.all(files.map(function (f) { return shrink(f, 1400); })).then(function (imgs) {
      var content = imgs.map(function (d) { return {type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: d.split(',')[1]}}; });
      content.push({type: 'text', text: 'These are photos of a recipe (cookbook page, handwritten note or screenshot). Extract it. Keep the original language. ingr: one ingredient per item as "Name — amount". steps: numbered steps, one per line. sec: the best section key. note: empty unless there are tips on the page. Use null for time (minutes) or servings if not given.'});
      return askClaude(content, REC_SCHEMA, 4000);
    }).then(function (d) {
      if (d.name && !$('rName').value) $('rName').value = d.name;
      if (d.sec) $('rSec').value = d.sec; if (d.time) $('rTime').value = d.time; if (d.serv) $('rServ').value = d.serv;
      if (d.ingr && d.ingr.length) $('rIngr').value = d.ingr.join('\n'); if (d.steps) $('rSteps').value = d.steps; if (d.note && !$('rNote').value) $('rNote').value = d.note;
      st.textContent = T('aiDone');
    }).catch(function (e) { st.textContent = T('aiFail') + (e.message || e); });
  };
  $('btnRSave').onclick = function () {
    var nm = $('rName').value.trim(); if (!nm) { toast(T('needName')); return; }
    editR.updated = Date.now(); editR.name = nm; editR.sec = $('rSec').value; editR.time = num($('rTime').value); editR.serv = num($('rServ').value);
    editR.ingr = $('rIngr').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); editR.steps = $('rSteps').value.trim(); editR.note = $('rNote').value.trim();
    var i = recipes.map(function (r) { return r.id; }).indexOf(editR.id);
    if (i >= 0) recipes[i] = editR; else recipes.push(editR);
    saveRecipes().then(function () { toast(T('saved')); if (stack[stack.length - 1] === 'v-recipe') stack.pop(); curR = editR; renderRecipe(); show('v-recipe', false); });
  };

  // ---------- тексты на экране ----------
  var TABS = [['v-scan', '📷', 'tabScan'], ['v-hist', '🗂', 'tabHist'], ['v-shop', '🛒', 'tabShop'], ['v-rec', '📖', 'tabRec'], ['v-fam', '👨‍👩‍👧', 'tabFam']];
  $('btnGear').onclick = function () { show('v-set'); renderSet(); };
  function HELP() { return window.EDAHELP[S.lang] || window.EDAHELP.ru; }
  $('btnHelp').onclick = function () {
    var H = HELP(), v = $(cur).querySelector('h1');
    sheet('<h2 style="margin-top:0">❓ ' + esc(cur === 'v-product' ? T('help') : (v && v.textContent) || T('help')) + '</h2><ul class="helpl">' + H[cur === 'v-product' && curP && curP.missing ? 'v-miss' : cur].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul><button class="main wide" id="helpOk">' + esc(H.introOk) + '</button>');
    $('helpOk').onclick = closeSheet;
  };
  // первый запуск: карточка из трёх шагов, закрывается навсегда
  function renderIntro() {
    var on = !S.introDone && !profiles.length && !history.length, H = HELP();
    $('intro').hidden = !on; if (!on) return;
    $('intro').innerHTML = '<b>' + esc(H.introT) + '</b><ol>' + H.intro.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol><div class="muted small">' + esc(H.introFoot) + '</div><button class="sm main" style="margin-top:8px" id="introOk">' + esc(H.introOk) + '</button>';
    $('introOk').onclick = function () { S.introDone = 1; saveSettings(); renderIntro(); };
  }
  function applyTexts() {
    document.documentElement.lang = S.lang === 'uk' ? 'uk' : 'ru';
    var map = {'t-title': 'title', 't-recent': 'recent', 'btnPhotoCode': 'photoCode', 'l-code': 'codeOpt', 'btnNoCode': 'noBarcode', 'l-kind': 'kind', 'l-ecat': 'catL', 'l-name': 'name', 'l-brand': 'brand', 'l-qty': 'qty', 'l-front': 'front', 'btnFront': 'takePhoto',
      'l-ingr': 'ingr', 'btnOcrIngr': 'ocrIngr', 'ocrHint': 'ocrHint', 'l-nutr': 'nutrL', 'btnOcrNutr': 'ocrNutr', 'nutrTip': 'nutrTip', 't-ai': 'ai', 't-aihint': 'aiHint', 'btnAi': 'aiBtn', 'btnSave': 'save', 'editHint': 'addHint',
      't-hist': 'hist', 't-cmp': 'cmpT', 't-cal': 'cal', 't-addmanual': 'addManual', 'l-mname': 'mName', 'l-mgr': 'mGr', 'l-mkcal': 'mKcal', 'btnManual': 'add', 'calHint': 'calHint',
      't-fam': 'fam', 'famHint': 'famHint', 'btnAddPerson': 'addPerson', 'l-pname': 'pName', 'l-pbirth': 'pBirth', 'l-psex': 'pSex', 'l-pw': 'pW', 'l-ph': 'pH', 'l-pact': 'pAct', 'l-pkcal': 'pKcal',
      'l-pcond': 'pCond', 'l-pall': 'pAll', 'pHint': 'pHint', 'btnPSave': 'save', 'btnPDel': 'del', 't-set': 'set', 'l-lang': 'lang', 't-aiset': 'aiSet', 't-aisethint': 'aiSetHint', 'l-key': 'key', 'l-model': 'model',
      'btnKeySave': 'keySave', 't-shop': 'shop', 'btnShopClear': 'shopClear', 'bkNow': 'bkNow', 'bkLater': 'bkLater', 'btnShopUndo': 'shopUndo', 'btnShopSend': 'shopSend', 'btnShopPaste': 'shopPaste', 't-rec': 'rec', 'segCook': 'segCook', 'segBook': 'segBook', 'cookHint': 'cookHint',
      'btnCookCat': 'cookFromCat', 'btnCookClear': 'cookClear', 'btnCookGo': 'cookGo', 'btnRecNew': 'recNew', 'l-rname': 'rname', 'l-rsec': 'rsec', 'l-rtime': 'rtime', 'l-rserv': 'rserv', 'l-rphoto': 'rphoto', 'btnRPhoto': 'takePhoto',
      'l-ringr': 'rIngrL', 'l-rsteps': 'rStepsL', 'l-rnote': 'rnote', 'btnROcr': 'rOcr', 'btnRAi': 'rAi', 'rOcrHint': 'rOcrHint', 'btnRSave': 'save', 't-people': 'people', 't-backup': 'backup', 't-srv': 'srvT', 't-srvhint': 'srvHint', 'l-srvurl': 'srvUrl', 'l-srvkey': 'srvKey', 'btnSrvOk': 'srvConnect', 'btnSrvInvite': 'srvInvite', 'btnSrvPair': 'srvPair', 'l-srvbk': 'srvBk', 'btnSrvBkNow': 'srvBkNow', 'btnSrvBkGet': 'srvBkGet', 'btnRecStart': 'recStart', 'btnSrvOff': 'srvOff', 't-backuphint': 'backupHint', 'btnExport': 'exp', 'btnImport': 'imp', 'about': 'about'};
    Object.keys(map).forEach(function (id) { var el = $(id); if (el) el.textContent = T(map[id]); });
    $('btnHelp').setAttribute('aria-label', T('help'));
    $('codeIn').placeholder = T('codePh'); $('histSearch').placeholder = T('search'); $('shopIn').placeholder = T('shopIn'); $('cookIn').placeholder = T('cookIn'); $('bookSearch').placeholder = T('bookSearch'); $('catQ').placeholder = T('catQ');
    document.querySelectorAll('[data-back]').forEach(function (b) { b.textContent = T('back'); b.onclick = back; });
    document.title = T('title');
    $('tabs').innerHTML = TABS.map(function (t) { return '<button data-v="' + t[0] + '"' + (cur === t[0] ? ' class="on"' : '') + '><b>' + t[1] + '</b>' + esc(T(t[2])) + '</button>'; }).join('');
    document.querySelectorAll('#tabs button').forEach(function (b) { b.onclick = function () { stack = []; show(b.dataset.v, false); refreshCurrent(); }; });
    if (!stream) camIdle();
    if (cur === 'v-product' && curP) renderProduct(curP);
    refreshCurrent();
  }

  // ---------- старт ----------
  Promise.all([kvGet('settings', null), kvGet('profiles', []), kvGet('marks', {}), kvGet('history', []), kvGet('diary', {}), kvGet('shop', null), kvGet('shopDict', {}), kvGet('recipes', []), kvGet('cookHave', []), kvGet('shopCat', null)]).then(function (r) {
    if (r[0]) Object.keys(r[0]).forEach(function (k) { S[k] = r[0][k]; });
    profiles = r[1]; marks = r[2]; history = r[3]; diary = r[4]; recipes = r[7]; cookHave = r[8];
    shop = r[5] && r[5].lists && r[5].lists.length ? r[5] : {cur: 'l1', lists: [{id: 'l1', name: T('defList'), items: []}], tpls: []};
    if (r[9] && r[9].items) shopCat = r[9]; else { seedCat(r[6]); saveCat(); }
    applyTexts();
    renderBkBar();
    loadRecipePhotos();
    if (S.srvUrl && S.srvBk && (!S.srvBkAt || Date.now() - S.srvBkAt > 864e5)) setTimeout(function () { srvBackup(true); }, 5000);   // копия на домашний сервер раз в день
    if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(function (p) { if (!p) return navigator.storage.persist(); }).catch(function () {});
    var m = /[?&#]code=(\d{8,14})/.exec(location.href); if (m) openCode(m[1]);
    var j = /#join=([^&]+)&k=([^&]*)/.exec(location.href);
    if (j) { window.history.replaceState(null, '', location.pathname); if (confirm(T('srvJoin') + '\n' + decodeURIComponent(j[1]))) srvConnect(decodeURIComponent(j[1]), decodeURIComponent(j[2])).then(function () { stack = []; show('v-shop', false); refreshCurrent(); }); }
  }).catch(function (e) { document.body.insertAdjacentHTML('afterbegin', '<div class="warn w">IndexedDB: ' + esc(e && e.message || e) + '</div>'); });
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js', {scope: './'}).catch(function () {});
})();
