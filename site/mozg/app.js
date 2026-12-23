// «Мегамозг»: экран. Вкладки: Сегодня, Книги (читалка), Внимание, Счёт, Память, Глаза.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var LESSONS = MZL.LESSONS;

  // ---------- тексты интерфейса ----------
  var TX = {ru: {
    tToday: 'Сегодня', tRead: 'Книги', tAtt: 'Внимание', tMath: 'Счёт', tMem: 'Память', tEye: 'Глаза',
    hello: 'Привет', streak: 'дней подряд', stars: 'звёзд', plan: 'План на сегодня', planHint: 'Около 15 минут. День засчитывается, когда сделано 3 дела из 5.',
    pEye: 'Зарядка для глаз', pEyeD: '3 минуты, снимает усталость', pAtt: 'Таблица Шульте', pAttD: 'Разминка внимания', pMath: 'Счёт в уме', pRead: 'Чтение 3 минуты', pReadD: 'Любая книга, любой режим', pMem: 'Тренировка памяти',
    review: 'Повторение пройденного', progress: 'Мои успехи', rSpeed: 'Скорость чтения', rComp: 'понимание', lessonsDone: 'Уроков пройдено', bestSchulte: 'Шульте 5×5', bestSpan: 'Цифр в памяти', noData: 'пока нет', wpm: 'слов/мин',
    newProf: 'Кто будет заниматься?', name: 'Имя', namePh: 'Например, Дима', kid: 'Ребёнок', adult: 'Взрослый', kidHint: 'Для ребёнка: крупнее, звёздочки, уроки открываются по порядку, без гонки на время.', create: 'Начать', emoji: 'Значок',
    settings: 'Настройки', profiles: 'Кто занимается', addProf: '+ Добавить', del: 'Удалить', delQ: 'Удалить профиль «%» со всеми успехами?', lang: 'Язык', sound: 'Звук', on: 'вкл', off: 'выкл',
    backup: 'Копия успехов', backupD: 'Сохраняет успехи всех профилей и карточки в файл (книги не входят). Пригодится при смене телефона.', save: '💾 Сохранить копию', load: '📥 Загрузить копию', loaded: 'Копия загружена. Лучшие результаты сохранены', badFile: 'Это не копия «Мегамозга»',
    remind: 'Напоминать о перерыве для глаз при чтении (каждые 20 минут)', about: 'Всё хранится только в этом телефоне или компьютере. Интернет нужен только для первой загрузки.',
    // книги
    speedTest: '⏱ Замерить скорость чтения', speedTestD: 'Прочитайте текст в обычном темпе и ответьте на 3 вопроса.', addFile: '📂 Открыть файл', addFileD: 'TXT, PDF, EPUB, FB2, DOCX', paste: '📋 Вставить текст', library: 'Библиотека', samples: 'Для пробы', words: 'слов', delBook: 'Удалить книгу «%»?',
    loading: 'Открываю файл…', fileErr: 'Не получилось прочитать файл. Подходят TXT, PDF, EPUB, FB2, DOCX.', pdfEmpty: 'В этом PDF нет текста (это сканы страниц). Такие файлы программа прочитать не может.', pasteT: 'Вставьте текст', titlePh: 'Название (можно не писать)', add: 'Добавить', pasted: 'Мой текст',
    mRsvp: '⚡ По слову', mPtr: '👉 Указка', mText: '📄 Текст', perFlash: 'Слов за раз', phrase: 'Слов в указке', fontSz: 'Шрифт', ofBook: 'прочитано', tapToStart: 'Нажмите ▶ или на слово', endBook: 'Книга дочитана! 🎉', next: 'Дальше ▶', prev: '◀ Назад',
    eyeBreak: '👁 20 минут чтения. Посмотрите вдаль 20 секунд, глазам станет легче.', doIt: 'Сделать', later: 'Потом',
    stRead: 'Читайте в обычном темпе, не торопитесь. Когда дочитаете, нажмите «Прочитал».', start: 'Начать', readDone: '✅ Прочитал', yourSpeed: 'Ваша скорость', comp: 'Понимание', compLow: 'Понимание ниже 70 %: в следующий раз читайте чуть медленнее.', compOk: 'Хорошее понимание. Можно пробовать читать быстрее с указкой.', again: 'Ещё раз', done: 'Готово', avgAdult: 'Обычный взрослый читает 200–300 слов в минуту.',
    // внимание
    schulte: 'Таблица Шульте', schulteD: 'Найди числа по порядку как можно быстрее. Смотри в центр таблицы и старайся видеть её целиком, не водя глазами.', gorbov: 'Таблица Горбова', gorbovD: 'Чёрные и красные числа по очереди: 1 чёрное, 1 красное, 2 чёрное, 2 красное… Тренирует переключение внимания.', gVideo: 'Как в видео', gClassic: 'Классика (красные с 24 вниз)',
    shuffle: 'Перемешивать после каждого нажатия', find: 'Найди', blackN: 'чёрное', redN: 'красное', time: 'Время', errs: 'Ошибок', best: 'Рекорд', newBest: 'Новый рекорд! 🏆',
    flashT: 'Вспышка: поле зрения', flashD: 'Смотри на крестик в центре. Слева и справа на миг появятся цифры. Запомни обе. С каждым уровнем они дальше от центра, поле зрения расширяется.', left: 'Слева', right: 'Справа', level: 'Уровень', check: 'Проверить', right2: 'Верно!', wrong: 'Неверно',
    // счёт
    course: 'Курс счёта в уме', courseD: 'Каждый урок: объяснение, пример по шагам, вместе и зачёт из 10 задач. 8 верных — урок пройден.', trainers: 'Тренажёры', flashSum: 'Флеш-счёт', flashSumD: 'Числа мелькают по одному, в конце назови сумму. Как ментальная арифметика.', mtable: 'Таблица умножения', mtableD: '20 примеров на таблицу', free: 'Свободная тренировка', freeD: 'Выбери действие и размер чисел',
    stepEx: 'Пример по шагам', nextStep: 'Следующий шаг', tryIt: 'Попробовать самому', hintB: 'Подсказка', exam: 'Зачёт: 10 задач', yourAns: 'Ответ', ok: 'Ответить', yes: 'Верно', no: 'Неверно', passed: 'Урок пройден!', notPassed: 'Нужно 8 верных из 10. Попробуйте ещё раз, перечитав объяснение.', of: 'из', toList: 'К урокам', learnAgain: 'Объяснение', locked: 'Сначала пройдите предыдущий урок', correctWas: 'Правильно', task: 'Задача',
    digitsN: 'Цифр в числе', countN: 'Сколько чисел', speedS: 'Скорость (сек)', ready: 'Приготовьтесь…', sumQ: 'Сумма?', op: 'Действие',
    // память
    cards: 'Карточки', cardsD: 'Интервальное повторение: что знаете, повторяется всё реже, что не знаете — чаще. Самый надёжный способ запомнить надолго.', due: 'на сегодня', repeat: 'Повторить', newDeck: '+ Новая колода', deckName: 'Название колоды', deckLines: 'Каждая строка: вопрос — ответ', deckEn: '+ Английские слова (30)', deckMul: '+ Таблица умножения', showAns: 'Показать ответ', knew: '✓ Знал', didnt: '✗ Не знал', allDone: 'На сегодня всё повторено! 🎉', cardsN: 'карточек', delDeck: 'Удалить колоду «%»?',
    span: 'Запомни цифры', spanD: 'Цифры появляются по одной. Повтори их по порядку. С каждой удачей ряд длиннее.', spanIn: 'Введите цифры по порядку',
    corsi: 'Клетки', corsiD: 'Клетки загораются по очереди. Повтори, нажимая в том же порядке.', watch: 'Смотрите…', repeatT: 'Повторите',
    nback: 'N-назад', nbackD: 'Клетка загорается одна за другой. Нажми «Совпало», если она та же, что была N шагов назад. Тренирует рабочую память.', match: 'Совпало!', hits: 'Попаданий', misses: 'Пропусков', falseA: 'Лишних',
    wordsT: 'Запомни слова', wordsD: 'Совет: свяжи слова в смешную историю или «разложи» их по комнатам своего дома (метод мест). Так запоминается в разы больше.', memorize: 'Запоминайте', recall: 'Напишите слова, которые запомнили (через пробел или запятую)', got: 'Запомнили', missed: 'Забыли',
    tips: 'Как запоминать: 2 главных приёма', tip1: 'История. Свяжи слова в сюжет: «Кошка села в трамвай, а в трамвае лимон играл на гитаре». Чем нелепее, тем лучше помнится.', tip2: 'Метод мест. Мысленно пройди по своей квартире и положи каждый предмет в своё место: зонт в прихожей, лимон на диване… Потом пройди заново и собери.',
    // глаза
    eyeNote: 'Эти упражнения снимают усталость глаз от экрана и книги. Зрение они не исправляют: если стали хуже видеть, нужен окулист.', eyeAll: '▶ Вся зарядка (~3 минуты)', eyeSec: 'сек', eyeDone: 'Зарядка окончена. Глаза отдохнули! 👍', palmOpen: 'Можно открыть глаза', palmClose: 'Закройте глаза ладонями…',
    min: 'мин', sec: 'с', close: 'Закрыть', cancel: 'Отмена'
  }, uk: {
    tToday: 'Сьогодні', tRead: 'Книжки', tAtt: 'Увага', tMath: 'Лічба', tMem: 'Пам\'ять', tEye: 'Очі',
    hello: 'Привіт', streak: 'днів поспіль', stars: 'зірок', plan: 'План на сьогодні', planHint: 'Близько 15 хвилин. День зараховується, коли зроблено 3 справи з 5.',
    pEye: 'Зарядка для очей', pEyeD: '3 хвилини, знімає втому', pAtt: 'Таблиця Шульте', pAttD: 'Розминка уваги', pMath: 'Лічба в умі', pRead: 'Читання 3 хвилини', pReadD: 'Будь-яка книжка, будь-який режим', pMem: 'Тренування пам\'яті',
    review: 'Повторення пройденого', progress: 'Мої успіхи', rSpeed: 'Швидкість читання', rComp: 'розуміння', lessonsDone: 'Уроків пройдено', bestSchulte: 'Шульте 5×5', bestSpan: 'Цифр у пам\'яті', noData: 'поки немає', wpm: 'слів/хв',
    newProf: 'Хто буде займатися?', name: 'Ім\'я', namePh: 'Наприклад, Діма', kid: 'Дитина', adult: 'Дорослий', kidHint: 'Для дитини: більший шрифт, зірочки, уроки відкриваються по черзі, без гонитви на час.', create: 'Почати', emoji: 'Значок',
    settings: 'Налаштування', profiles: 'Хто займається', addProf: '+ Додати', del: 'Видалити', delQ: 'Видалити профіль «%» з усіма успіхами?', lang: 'Мова', sound: 'Звук', on: 'увімк', off: 'вимк',
    backup: 'Копія успіхів', backupD: 'Зберігає успіхи всіх профілів і картки у файл (книжки не входять). Знадобиться при зміні телефона.', save: '💾 Зберегти копію', load: '📥 Завантажити копію', loaded: 'Копію завантажено. Найкращі результати збережено', badFile: 'Це не копія «Мегамозку»',
    remind: 'Нагадувати про перерву для очей під час читання (кожні 20 хвилин)', about: 'Усе зберігається лише в цьому телефоні чи комп\'ютері. Інтернет потрібен лише для першого завантаження.',
    speedTest: '⏱ Заміряти швидкість читання', speedTestD: 'Прочитайте текст у звичному темпі й дайте відповідь на 3 запитання.', addFile: '📂 Відкрити файл', addFileD: 'TXT, PDF, EPUB, FB2, DOCX', paste: '📋 Вставити текст', library: 'Бібліотека', samples: 'Для проби', words: 'слів', delBook: 'Видалити книжку «%»?',
    loading: 'Відкриваю файл…', fileErr: 'Не вдалося прочитати файл. Підходять TXT, PDF, EPUB, FB2, DOCX.', pdfEmpty: 'У цьому PDF немає тексту (це скани сторінок). Такі файли програма прочитати не може.', pasteT: 'Вставте текст', titlePh: 'Назва (можна не писати)', add: 'Додати', pasted: 'Мій текст',
    mRsvp: '⚡ По слову', mPtr: '👉 Указка', mText: '📄 Текст', perFlash: 'Слів за раз', phrase: 'Слів в указці', fontSz: 'Шрифт', ofBook: 'прочитано', tapToStart: 'Натисніть ▶ або на слово', endBook: 'Книжку дочитано! 🎉', next: 'Далі ▶', prev: '◀ Назад',
    eyeBreak: '👁 20 хвилин читання. Подивіться вдалину 20 секунд, очам стане легше.', doIt: 'Зробити', later: 'Потім',
    stRead: 'Читайте у звичному темпі, не поспішайте. Коли дочитаєте, натисніть «Прочитав».', start: 'Почати', readDone: '✅ Прочитав', yourSpeed: 'Ваша швидкість', comp: 'Розуміння', compLow: 'Розуміння нижче 70 %: наступного разу читайте трохи повільніше.', compOk: 'Добре розуміння. Можна пробувати читати швидше з указкою.', again: 'Ще раз', done: 'Готово', avgAdult: 'Звичайний дорослий читає 200–300 слів за хвилину.',
    schulte: 'Таблиця Шульте', schulteD: 'Знайди числа по черзі якнайшвидше. Дивись у центр таблиці й намагайся бачити її цілком, не водячи очима.', gorbov: 'Таблиця Горбова', gorbovD: 'Чорні й червоні числа по черзі: 1 чорне, 1 червоне, 2 чорне, 2 червоне… Тренує перемикання уваги.', gVideo: 'Як у відео', gClassic: 'Класика (червоні з 24 униз)',
    shuffle: 'Перемішувати після кожного натискання', find: 'Знайди', blackN: 'чорне', redN: 'червоне', time: 'Час', errs: 'Помилок', best: 'Рекорд', newBest: 'Новий рекорд! 🏆',
    flashT: 'Спалах: поле зору', flashD: 'Дивись на хрестик у центрі. Ліворуч і праворуч на мить з\'являться цифри. Запам\'ятай обидві. З кожним рівнем вони далі від центру, поле зору ширшає.', left: 'Ліворуч', right: 'Праворуч', level: 'Рівень', check: 'Перевірити', right2: 'Правильно!', wrong: 'Неправильно',
    course: 'Курс лічби в умі', courseD: 'Кожен урок: пояснення, приклад по кроках, разом і залік із 10 задач. 8 правильних — урок пройдено.', trainers: 'Тренажери', flashSum: 'Флеш-лічба', flashSumD: 'Числа миготять по одному, наприкінці назви суму. Як ментальна арифметика.', mtable: 'Таблиця множення', mtableD: '20 прикладів на таблицю', free: 'Вільне тренування', freeD: 'Обери дію й розмір чисел',
    stepEx: 'Приклад по кроках', nextStep: 'Наступний крок', tryIt: 'Спробувати самому', hintB: 'Підказка', exam: 'Залік: 10 задач', yourAns: 'Відповідь', ok: 'Відповісти', yes: 'Правильно', no: 'Неправильно', passed: 'Урок пройдено!', notPassed: 'Потрібно 8 правильних із 10. Спробуйте ще раз, перечитавши пояснення.', of: 'з', toList: 'До уроків', learnAgain: 'Пояснення', locked: 'Спочатку пройдіть попередній урок', correctWas: 'Правильно', task: 'Задача',
    digitsN: 'Цифр у числі', countN: 'Скільки чисел', speedS: 'Швидкість (с)', ready: 'Приготуйтеся…', sumQ: 'Сума?', op: 'Дія',
    cards: 'Картки', cardsD: 'Інтервальне повторення: що знаєте, повторюється все рідше, чого не знаєте — частіше. Найнадійніший спосіб запам\'ятати надовго.', due: 'на сьогодні', repeat: 'Повторити', newDeck: '+ Нова колода', deckName: 'Назва колоди', deckLines: 'Кожен рядок: запитання — відповідь', deckEn: '+ Англійські слова (30)', deckMul: '+ Таблиця множення', showAns: 'Показати відповідь', knew: '✓ Знав', didnt: '✗ Не знав', allDone: 'На сьогодні все повторено! 🎉', cardsN: 'карток', delDeck: 'Видалити колоду «%»?',
    span: 'Запам\'ятай цифри', spanD: 'Цифри з\'являються по одній. Повтори їх по черзі. З кожною вдачею ряд довший.', spanIn: 'Введіть цифри по черзі',
    corsi: 'Клітинки', corsiD: 'Клітинки спалахують по черзі. Повтори, натискаючи в тому самому порядку.', watch: 'Дивіться…', repeatT: 'Повторіть',
    nback: 'N-назад', nbackD: 'Клітинки спалахують одна за одною. Натисни «Збіглося», якщо це та сама, що була N кроків тому. Тренує робочу пам\'ять.', match: 'Збіглося!', hits: 'Влучань', misses: 'Пропусків', falseA: 'Зайвих',
    wordsT: 'Запам\'ятай слова', wordsD: 'Порада: зв\'яжи слова в смішну історію або «розклади» їх по кімнатах свого дому (метод місць). Так запам\'ятовується в рази більше.', memorize: 'Запам\'ятовуйте', recall: 'Напишіть слова, які запам\'ятали (через пробіл або кому)', got: 'Запам\'ятали', missed: 'Забули',
    tips: 'Як запам\'ятовувати: 2 головні прийоми', tip1: 'Історія. Зв\'яжи слова в сюжет: «Кішка сіла в трамвай, а в трамваї лимон грав на гітарі». Що безглуздіше, то краще пам\'ятається.', tip2: 'Метод місць. Подумки пройди своєю квартирою й поклади кожен предмет у своє місце: парасольку в передпокої, лимон на дивані… Потім пройди знову й збери.',
    eyeNote: 'Ці вправи знімають утому очей від екрана й книжки. Зір вони не виправляють: якщо стали гірше бачити, потрібен окуліст.', eyeAll: '▶ Уся зарядка (~3 хвилини)', eyeSec: 'с', eyeDone: 'Зарядку закінчено. Очі відпочили! 👍', palmOpen: 'Можна відкрити очі', palmClose: 'Закрийте очі долонями…',
    min: 'хв', sec: 'с', close: 'Закрити', cancel: 'Скасувати'
  }};

  // справка: кнопка «❓» в шапке, строка под режимом чтения, карточка первого запуска
  Object.assign(TX.ru, {helpT: 'Подсказка', gotIt: 'Понятно', libEmpty: 'Здесь будут ваши книги. Нажмите «Открыть файл» или начните с книги для пробы ниже.',
    mRsvpH: 'Слова по одному: для коротких текстов', mPtrH: 'Подсветка ведёт по строке: для книг', mTextH: 'Листайте пальцем. Место запоминается.',
    introT: 'С чего начать', intro: ['Откройте первое дело из плана: зарядка займёт 3 минуты.', 'Сделайте любые 3 дела из 5, и день засчитан.', 'Непонятен экран: нажмите ❓ вверху.'],
    help: {
      prof: ['Впишите имя и нажмите «Начать».', 'Выберите «Ребёнок», если занимается ребёнок: шрифт крупнее, уроки открываются по порядку.', 'Профилей может быть несколько, успехи у каждого свои.'],
      today: ['Пять коротких дел на день. Нажмите на любое, чтобы начать.', 'День засчитан, когда сделано 3 дела из 5. Огонёк 🔥 показывает, сколько дней подряд.', 'За каждое дело даётся звезда ⭐.', 'Ниже ваши успехи: скорость чтения, уроки, рекорды.', 'Сменить того, кто занимается: нажмите на имя вверху.'],
      read: ['«Замерить скорость чтения»: прочитайте текст и ответьте на 3 вопроса.', '«Открыть файл» добавляет книгу: TXT, PDF, EPUB, FB2, DOCX. PDF из одних картинок не подойдёт.', 'В книге три режима: по слову, указка, обычный текст. Переключаются вверху.', 'Место в книге запоминается само.', 'Чтение засчитывается в план после 3 минут за день.'],
      att: ['Таблица Шульте: находите числа по порядку, глядя в центр. Начните с размера 3×3 или 4×4.', 'Таблица Горбова: чёрные и красные числа по очереди. Она труднее.', 'Вспышка: смотрите на крестик и запоминайте числа по краям.', 'Рекорд сохраняется для каждого размера отдельно.'],
      math: ['Проходите уроки сверху вниз: объяснение, пример по шагам, зачёт.', 'Урок пройден, если верны 8 задач из 10. Зачёт можно повторять.', 'Не получается: кнопка «Подсказка» покажет шаги. На зачёте её нет.', 'Ниже тренажёры: флеш-счёт, таблица умножения, свободная тренировка.'],
      mem: ['Карточки: добавьте колоду и отвечайте честно «Знал» или «Не знал». Трудные вернутся раньше.', 'Своя колода: каждая строка «вопрос — ответ».', 'Цифры и клетки: ряд становится длиннее после каждой удачи.', '«Запомни слова»: свяжите их в смешную историю, так легче.', 'N-назад самый трудный. Начните с N = 1.'],
      eye: ['«Вся зарядка» ведёт по упражнениям сама, около 3 минут.', 'Голову держите прямо, двигайте только глазами.', 'Можно нажать на одно упражнение и сделать только его.', 'Зарядка снимает усталость, но зрение не лечит.']
    }});
  Object.assign(TX.uk, {helpT: 'Підказка', gotIt: 'Зрозуміло', libEmpty: 'Тут будуть ваші книжки. Натисніть «Відкрити файл» або почніть із книжки для проби нижче.',
    mRsvpH: 'Слова по одному: для коротких текстів', mPtrH: 'Підсвітка веде по рядку: для книжок', mTextH: 'Гортайте пальцем. Місце зберігається.',
    introT: 'З чого почати', intro: ['Відкрийте першу справу з плану: зарядка займе 3 хвилини.', 'Зробіть будь-які 3 справи з 5, і день зараховано.', 'Незрозумілий екран: натисніть ❓ вгорі.'],
    help: {
      prof: ['Впишіть ім\'я і натисніть «Почати».', 'Виберіть «Дитина», якщо займається дитина: шрифт більший, уроки відкриваються по черзі.', 'Профілів може бути кілька, успіхи в кожного свої.'],
      today: ['П\'ять коротких справ на день. Натисніть на будь-яку, щоб почати.', 'День зараховано, коли зроблено 3 справи з 5. Вогник 🔥 показує, скільки днів поспіль.', 'За кожну справу дається зірка ⭐.', 'Нижче ваші успіхи: швидкість читання, уроки, рекорди.', 'Змінити того, хто займається: натисніть на ім\'я вгорі.'],
      read: ['«Заміряти швидкість читання»: прочитайте текст і дайте відповідь на 3 запитання.', '«Відкрити файл» додає книжку: TXT, PDF, EPUB, FB2, DOCX. PDF із самих картинок не підійде.', 'У книжці три режими: по слову, указка, звичайний текст. Перемикаються вгорі.', 'Місце в книжці запам\'ятовується саме.', 'Читання зараховується в план після 3 хвилин за день.'],
      att: ['Таблиця Шульте: знаходьте числа по черзі, дивлячись у центр. Почніть із розміру 3×3 або 4×4.', 'Таблиця Горбова: чорні й червоні числа по черзі. Вона важча.', 'Спалах: дивіться на хрестик і запам\'ятовуйте числа по краях.', 'Рекорд зберігається для кожного розміру окремо.'],
      math: ['Проходьте уроки згори вниз: пояснення, приклад по кроках, залік.', 'Урок пройдено, якщо правильні 8 задач із 10. Залік можна повторювати.', 'Не виходить: кнопка «Підказка» покаже кроки. На заліку її немає.', 'Нижче тренажери: флеш-лічба, таблиця множення, вільне тренування.'],
      mem: ['Картки: додайте колоду і відповідайте чесно «Знав» або «Не знав». Важкі повернуться раніше.', 'Своя колода: кожен рядок «запитання — відповідь».', 'Цифри й клітинки: ряд стає довшим після кожної вдачі.', '«Запам\'ятай слова»: зв\'яжіть їх у смішну історію, так легше.', 'N-назад найважчий. Почніть з N = 1.'],
      eye: ['«Уся зарядка» веде по вправах сама, близько 3 хвилин.', 'Голову тримайте прямо, рухайте тільки очима.', 'Можна натиснути на одну вправу і зробити тільки її.', 'Зарядка знімає втому, але зір не лікує.']
    }});

  // ---------- состояние ----------
  var KEY = 'mozg-v1', S;
  function blankProf(name, kid, emoji) {
    return {id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), name: name, kid: !!kid, emoji: emoji || '🙂', created: Date.now(), stars: 0, days: {},
      read: {wpm: kid ? 150 : 300, chunk: 1, phrase: 3, mode: 'rsvp', fs: 1, pos: {}, hist: [], tests: [], last: null, secToday: {}},
      att: {best: {}, size: kid ? 4 : 5, shuffle: false, gmode: 'video', flash: 1},
      math: {done: {}, flash: {d: 1, n: kid ? 4 : 6, s: kid ? 1.2 : 0.8}, free: {op: '+', d: 2}},
      mem: {span: 0, corsi: 0, words: 0, nb: 1, nbBest: {}, decks: []}};
  }
  function load() {
    try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
    if (!S || !S.prof) S = {lang: /^uk|^ua/i.test(navigator.language || '') ? 'uk' : 'ru', cur: null, prof: {}, sound: true, remind: true};
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('⚠ ' + e.message); } }
  load();
  function P() { return S.prof[S.cur]; }
  function T(k) { return (TX[S.lang] || TX.ru)[k] || TX.ru[k] || k; }
  function Lx(o) { return o == null ? '' : typeof o === 'string' ? o : (o[S.lang] || o.ru); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); }
  function today() { return MZ.dayNum(Date.now()); }
  function fmtMs(ms) { var s = ms / 1000; return s < 60 ? s.toFixed(1) + ' ' + T('sec') : Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2); }
  var toastT;
  function toast(m, ms) { var d = $('toastEl'); if (!d) { d = document.createElement('div'); d.id = 'toastEl'; d.className = 'toast'; document.body.appendChild(d); } d.textContent = m; d.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { d.hidden = true; }, ms || 2500); }
  function sfx(kind) {
    if (!S.sound) return;
    try {
      var ac = sfx.ac || (sfx.ac = new (window.AudioContext || window.webkitAudioContext)());
      var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.frequency.value = kind === 'bad' ? 220 : kind === 'end' ? 880 : 660; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'end' ? 0.6 : 0.18));
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.7);
    } catch (e) {}
    if (kind === 'end' && navigator.vibrate) try { navigator.vibrate(200); } catch (e) {}
  }
  // отметка дела из плана дня (+1 звезда за первое выполнение в день)
  function markDone(k) {
    var p = P(), d = today(), day = p.days[d] || (p.days[d] = {});
    if (!day[k]) { day[k] = 1; p.stars++; }
    // старые дни (больше 400) не храним
    var ks = Object.keys(p.days); if (ks.length > 400) ks.sort().slice(0, ks.length - 400).forEach(function (x) { delete p.days[x]; });
    save();
  }
  function dayCount(p, d) { var x = p.days[d]; return x ? Object.keys(x).length : 0; }

  // ---------- книги (IndexedDB) ----------
  var DB;
  function db() {
    if (DB) return Promise.resolve(DB);
    return new Promise(function (res, rej) {
      var o = indexedDB.open('mozg', 1);
      o.onupgradeneeded = function () { o.result.createObjectStore('books', {keyPath: 'id'}); };
      o.onsuccess = function () { DB = o.result; res(DB); }; o.onerror = function () { rej(o.error); };
    });
  }
  function dbDo(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var tx = d.transaction('books', mode), st = tx.objectStore('books'), r = fn(st); tx.oncomplete = function () { res(r && r.result); }; tx.onerror = function () { rej(tx.error); }; }); }); }
  var books = []; // без текста: {id, title, words, added, type}
  function loadBooks() {
    return dbDo('readonly', function (st) { return st.getAll(); }).then(function (all) {
      books = (all || []).map(function (b) { return {id: b.id, title: b.title, words: b.words, added: b.added, type: b.type}; }).sort(function (a, b) { return b.added - a.added; });
    }).catch(function () { books = []; });
  }
  function getBook(id) {
    if (/^s-/.test(id)) { var s = MZT.SAMPLES.filter(function (x) { return x.id === id; })[0]; return Promise.resolve(s ? {id: s.id, title: Lx(s.t), text: Lx(s.text)} : null); }
    return dbDo('readonly', function (st) { return st.get(id); });
  }
  function addBook(title, text, type) {
    text = MZ.cleanText(text);
    var b = {id: 'b' + Date.now().toString(36), title: title || T('pasted'), text: text, words: MZ.countWords(text), added: Date.now(), type: type || 'txt'};
    if (!b.words) return Promise.reject(new Error('empty'));
    return dbDo('readwrite', function (st) { return st.put(b); }).then(function () { return loadBooks(); }).then(function () { return b; });
  }
  function delBook(id) { return dbDo('readwrite', function (st) { return st.delete(id); }).then(loadBooks); }

  // ---------- разбор файлов ----------
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('load ' + src)); }; document.head.appendChild(s); }); }
  function unzip(u8) { return (window.fflate ? Promise.resolve() : loadScript('vendor/fflate.js')).then(function () { return fflate.unzipSync(u8); }); }
  var pdfLib;
  function pdfText(u8) {
    var lib = pdfLib || (pdfLib = import('./vendor/pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', location.href).href; return m; }));
    return lib.then(function (m) { return m.getDocument({data: u8, isEvalSupported: false}).promise; }).then(function (doc) {
      var lines = [], n = doc.numPages, title = '';
      function page(i) {
        if (i > n) return Promise.resolve();
        return doc.getPage(i).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
          var cur = '', y0 = null, h0 = 0, pl = [];
          function flush() { if (cur.trim()) pl.push({t: cur, y: y0, h: h0}); cur = ''; y0 = null; h0 = 0; }
          tc.items.forEach(function (it) {
            if (it.str === undefined) return;
            var y = it.transform[5];
            if (it.str.trim()) { if (y0 !== null && Math.abs(y - y0) > (it.height || h0 || 10) * 0.6) flush(); if (y0 === null) y0 = y; h0 = Math.max(h0, it.height || 0); }
            cur += it.str; if (it.hasEOL) flush();
          });
          flush();
          pl.forEach(function (l, k) { var nx = pl[k + 1]; lines.push({t: l.t, gap: !!nx && Math.abs(l.y - nx.y) > (l.h || 10) * 1.9}); });
          return page(i + 1);
        });
      }
      return doc.getMetadata().then(function (md) { title = (md && md.info && md.info.Title) || ''; }, function () {}).then(function () { return page(1); }).then(function () { return {title: title, text: MZ.pdfLinesToText(lines)}; });
    });
  }
  function parseFile(file) {
    var name = file.name.replace(/\.[^.]+$/, ''), ext = (file.name.match(/\.([^.]+)$/) || [])[1] || '';
    ext = ext.toLowerCase();
    return file.arrayBuffer().then(function (ab) {
      var u8 = new Uint8Array(ab);
      var isZip = u8[0] === 0x50 && u8[1] === 0x4B, isPdf = u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
      if (isPdf || ext === 'pdf') return pdfText(u8).then(function (r) { if (!r.text.trim()) throw new Error('pdfEmpty'); return {title: r.title || name, text: r.text, type: 'pdf'}; });
      if (isZip) return unzip(u8).then(function (files) {
        if (files['word/document.xml']) return {title: name, text: MZ.docxToText(files), type: 'docx'};
        if (files['META-INF/container.xml'] || ext === 'epub') { var e = MZ.epubToText(files); return {title: e.title || name, text: e.text, type: 'epub'}; }
        var fb = Object.keys(files).filter(function (k) { return /\.fb2$/i.test(k); })[0];
        if (fb) { var x = MZ.decodeBytes(files[fb], MZ.xmlEncoding(files[fb])); return {title: MZ.fb2Title(x) || name.replace(/\.fb2$/i, ''), text: MZ.fb2ToText(x), type: 'fb2'}; }
        var tx = Object.keys(files).filter(function (k) { return /\.txt$/i.test(k); })[0];
        if (tx) return {title: name, text: MZ.decodeBytes(files[tx]), type: 'txt'};
        throw new Error('zip');
      });
      if (/^(png|jpe?g|gif|webp|heic|bmp|mp3|mp4|m4a|mov|avi|wav|exe|apk|rar|7z|doc|xls|xlsx|ppt|pptx|djvu)$/.test(ext)) throw new Error('type');
      var s = MZ.decodeBytes(u8, ext === 'fb2' || /^\s*<\?xml/.test(String.fromCharCode.apply(null, u8.subarray(0, 6))) ? MZ.xmlEncoding(u8) : '');
      if (ext === 'fb2' || /<FictionBook/i.test(s.slice(0, 2000))) return {title: MZ.fb2Title(s) || name, text: MZ.fb2ToText(s), type: 'fb2'};
      if (/^html?$/.test(ext) || /^\s*<(!doctype|html)/i.test(s)) return {title: name, text: MZ.markupToText(s), type: 'html'};
      // двоичный файл (картинка, программа) — не текст
      var bad = 0, nn = Math.min(s.length, 4000); for (var i = 0; i < nn; i++) { var cc = s.charCodeAt(i); if (cc < 9 || (cc > 13 && cc < 32) || cc === 0xFFFD) bad++; }
      if (!nn || bad / nn > 0.02) throw new Error('type');
      return {title: name, text: s, type: 'txt'};
    });
  }

  // ---------- каркас ----------
  var TABS = [['today', '🏠', 'tToday'], ['read', '📖', 'tRead'], ['att', '🎯', 'tAtt'], ['math', '🔢', 'tMath'], ['mem', '🧠', 'tMem'], ['eye', '👁', 'tEye']];
  var tab = 'today';
  function render() {
    document.documentElement.lang = S.lang === 'uk' ? 'uk' : 'ru';
    var p = P();
    document.body.classList.toggle('kid', !!(p && p.kid));
    $('hTitle').textContent = '🧠 ' + (S.lang === 'uk' ? 'Мегамозок' : 'Мегамозг');
    $('hLang').textContent = S.lang === 'uk' ? 'UA' : 'RU';
    $('hProf').textContent = p ? p.emoji + ' ' + p.name : '';
    $('hProf').hidden = !p;
    $('hHelp').setAttribute('aria-label', T('helpT'));
    $('tabs').innerHTML = TABS.map(function (t) { return '<button data-tab="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '"><b>' + t[1] + '</b>' + esc(T(t[2])) + '</button>'; }).join('');
    $('tabs').hidden = !p;
    if (!p) { $('main').innerHTML = profForm(); return; }
    ({today: vToday, read: vRead, att: vAtt, math: vMath, mem: vMem, eye: vEye})[tab]();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]'); if (b) { tab = b.getAttribute('data-tab'); render(); window.scrollTo(0, 0); return; }
    var a = e.target.closest('[data-act]'); if (!a) return;
    var fn = ACT[a.getAttribute('data-act')]; if (fn) fn(a.getAttribute('data-v'), a, e);
  });
  $('hLang').onclick = function () { S.lang = S.lang === 'uk' ? 'ru' : 'uk'; save(); if (OV.rerender) OV.rerender(); render(); };
  $('hSet').onclick = function () { openSettings(); };
  $('hHelp').onclick = function () {
    var H = (TX[S.lang] || TX.ru).help, k = P() ? tab : 'prof', t = TABS.filter(function (x) { return x[0] === k; })[0];
    ovOpen('❓ ' + (t ? T(t[2]) : T('helpT')), '<div class="card"><ul class="helpl">' + H[k].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>', '<button class="main wide" data-act="ovClose">' + esc(T('gotIt')) + '</button>');
  };
  $('hProf').onclick = function () { openSettings(); };
  var ACT = {};

  // ---------- профиль ----------
  var EMO = ['🙂', '😎', '🦊', '🐼', '🦁', '🐸', '🐱', '🦄', '🚀', '⚽', '🌸', '🤖'];
  var nf = {kid: false, emoji: '🙂'};
  function profForm() {
    keepName();   // форма перерисовывается при выборе значка, справке и смене языка: вписанное имя остаётся
    return '<h2>' + esc(T('newProf')) + '</h2><div class="card"><label>' + esc(T('name')) + '</label><input id="pfName" value="' + esc(nf.name || '') + '" placeholder="' + esc(T('namePh')) + '" maxlength="20">' +
      '<label>' + esc(T('emoji')) + '</label><div class="chips">' + EMO.map(function (e) { return '<button class="chip emo' + (nf.emoji === e ? ' sel' : '') + '" data-act="pfEmo" data-v="' + e + '">' + e + '</button>'; }).join('') + '</div>' +
      '<div class="chips"><button class="chip' + (!nf.kid ? ' sel' : '') + '" data-act="pfKid" data-v="0">🧑 ' + esc(T('adult')) + '</button><button class="chip' + (nf.kid ? ' sel' : '') + '" data-act="pfKid" data-v="1">🧒 ' + esc(T('kid')) + '</button></div>' +
      '<div class="muted">' + esc(T('kidHint')) + '</div><button class="main wide" data-act="pfCreate">' + esc(T('create')) + '</button></div>' +
      (Object.keys(S.prof).length ? '<button class="wide" data-act="pfCancel">' + esc(T('cancel')) + '</button>' : '');
  }
  function keepName() { var i = $('pfName'); nf.name = i ? i.value : nf.name; }
  ACT.pfEmo = function (v) { nf.emoji = v; render(); };
  ACT.pfKid = function (v) { nf.kid = v === '1'; render(); };
  ACT.pfCreate = function () {
    var n = ($('pfName').value || '').trim(); if (!n) { $('pfName').focus(); return; }
    var p = blankProf(n, nf.kid, nf.emoji); S.prof[p.id] = p; S.cur = p.id; nf = {kid: false, emoji: '🙂'}; save(); tab = 'today'; render();
  };
  ACT.pfCancel = function () { if (!S.cur) S.cur = Object.keys(S.prof)[0]; render(); };

  // ---------- Сегодня ----------
  function nextLesson(p) {
    for (var i = 0; i < LESSONS.length; i++) if (!p.math.done[LESSONS[i].id]) return LESSONS[i];
    return null;
  }
  var MEMS = ['span', 'words', 'corsi', 'cards', 'nback'];
  function memOfDay() { var m = MEMS[today() % (P().kid ? 4 : 5)]; return m === 'cards' && !P().mem.decks.length ? 'span' : m; }   // колод нет — вместо карточек цифры
  function cardsDue() { var td = today(); return P().mem.decks.some(function (d) { return d.cards.some(function (c) { return MZ.cardDue(c, td); }); }); }
  function vToday() {
    var p = P(), d = today(), day = p.days[d] || {}, st = MZ.streak(Object.keys(p.days).reduce(function (o, k) { o[k] = dayCount(p, k); return o; }, {}), d);
    var nl = nextLesson(p), mk = memOfDay();
    var memName = {span: T('span'), words: T('wordsT'), corsi: T('corsi'), cards: T('cards'), nback: T('nback')}[mk];
    var items = [
      ['eye', '👁', T('pEye'), T('pEyeD')],
      ['att', '🎯', T('pAtt'), p.att.size + '×' + p.att.size + ' · ' + T('pAttD')],
      ['math', '🔢', T('pMath'), nl ? Lx(nl.t) : T('review')],
      ['read', '📖', T('pRead'), T('pReadD')],
      ['mem', '🧠', T('pMem'), memName]
    ];
    var h = '<div class="row" style="margin-top:6px"><div class="grow"><h2 style="margin:6px 0">' + esc(T('hello')) + ', ' + esc(p.name) + '! ' + p.emoji + '</h2></div></div>' +
      '<div class="stat"><div><b>🔥 ' + st + '</b>' + esc(T('streak')) + '</div><div><b class="stars">⭐ ' + p.stars + '</b>' + esc(T('stars')) + '</div></div>' +
      (S.introDone || Object.keys(p.days).length ? '' : '<div class="card" id="intro"><b>' + esc(T('introT')) + '</b><ol>' + T('intro').map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol><button class="sm main" data-act="introOk">' + esc(T('gotIt')) + '</button></div>') +
      '<h2>' + esc(T('plan')) + '</h2><div class="card">' + items.map(function (it) {
        return '<div class="item' + (day[it[0]] ? ' done' : '') + '" data-act="plan" data-v="' + it[0] + '"><span class="ico">' + it[1] + '</span><div class="grow"><b>' + esc(it[2]) + '</b><span class="muted">' + esc(it[3]) + '</span></div>' + (day[it[0]] ? '<span class="ck">✓</span>' : '<span class="muted">›</span>') + '</div>';
      }).join('') + '</div><div class="muted">' + esc(T('planHint')) + '</div>';
    // успехи
    var tests = p.read.tests.slice(-10), lastT = tests[tests.length - 1];
    var nDone = LESSONS.filter(function (l) { return p.math.done[l.id]; }).length;
    h += '<h2>' + esc(T('progress')) + '</h2><div class="stat">' +
      '<div><b>' + (lastT ? lastT.wpm : '—') + '</b>' + esc(T('rSpeed')) + (lastT ? ', ' + esc(T('wpm')) + ' · ' + lastT.comp + '% ' + esc(T('rComp')) : '') + '</div>' +
      '<div><b>' + nDone + ' / ' + LESSONS.length + '</b>' + esc(T('lessonsDone')) + '</div>' +
      '<div><b>' + (p.att.best.s5 ? fmtMs(p.att.best.s5) : '—') + '</b>' + esc(T('bestSchulte')) + '</div>' +
      '<div><b>' + (p.mem.span || '—') + '</b>' + esc(T('bestSpan')) + '</div></div>';
    if (tests.length > 1) h += '<div class="card"><div class="muted">' + esc(T('rSpeed')) + ', ' + esc(T('wpm')) + '</div>' + spark(tests.map(function (x) { return x.wpm; })) + '</div>';
    $('main').innerHTML = h;
  }
  function spark(vals) {
    var w = 300, hh = 60, mx = Math.max.apply(null, vals) * 1.1, mn = Math.min.apply(null, vals) * 0.9, n = vals.length;
    var pts = vals.map(function (v, i) { return (i * (w - 20) / (n - 1) + 10).toFixed(1) + ',' + (hh - 8 - (v - mn) / (mx - mn || 1) * (hh - 16)).toFixed(1); });
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + hh + '" preserveAspectRatio="none"><polyline fill="none" stroke="var(--acc)" stroke-width="3" points="' + pts.join(' ') + '"/>' + pts.map(function (pt, i) { var c = pt.split(','); return '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="4" fill="var(--acc)"/>' + (i === n - 1 ? '<text x="' + (c[0] - 4) + '" y="' + Math.max(12, c[1] - 8) + '" font-size="12" text-anchor="end" fill="currentColor">' + vals[i] + '</text>' : ''); }).join('') + '</svg>';
  }
  ACT.introOk = function () { S.introDone = 1; save(); render(); };
  ACT.plan = function (k) {
    var p = P();
    if (k === 'eye') return eyeRun(MZT.EYES.map(function (x) { return x.id; }));
    if (k === 'att') return schulteStart('s', p.att.size);
    if (k === 'math') { var nl = nextLesson(p); if (nl) return lessonOpen(nl.id); var done = LESSONS.filter(function (l) { return p.math.done[l.id]; }); return lessonOpen(done[Math.floor(Math.random() * done.length)].id, 'review'); }
    if (k === 'read') return openBook(p.read.last || 's-oz-' + S.lang);
    if (k === 'mem') { var m = memOfDay(); return ({span: spanStart, words: wordsStart, corsi: corsiStart, cards: function () { if (!cardsDue()) { markDone('mem'); toast(T('allDone')); } else tab = 'mem'; render(); }, nback: nbackStart})[m](); }
  };

  // ---------- общий полноэкранный слой ----------
  var OV = {el: $('ov'), timers: [], rerender: null, onclose: null};
  function ovOpen(title, body, foot, rerender) {
    ovClear();
    OV.el.innerHTML = '<div class="ovh"><button class="x" data-act="ovClose" aria-label="close">✕</button><div class="t">' + esc(title) + '</div><span id="ovR"></span></div><div class="ovb" id="ovB">' + body + '</div><div class="ovf" id="ovF">' + (foot || '') + '</div>';
    OV.el.classList.add('on'); document.body.style.overflow = 'hidden'; OV.rerender = rerender || null;
  }
  function ovClear() { OV.timers.forEach(function (t) { clearTimeout(t); clearInterval(t); }); OV.timers = []; if (OV.raf) cancelAnimationFrame(OV.raf); OV.raf = 0; OV.key = null; }
  function later(fn, ms) { var t = setTimeout(fn, ms); OV.timers.push(t); return t; }
  function ovClose() { ovClear(); var f = OV.onclose; OV.onclose = null; OV.rerender = null; if (f) f(); OV.el.classList.remove('on'); OV.el.innerHTML = ''; document.body.style.overflow = ''; releaseWake(); render(); }
  ACT.ovClose = ovClose;
  document.addEventListener('keydown', function (e) { if (OV.key && OV.el.classList.contains('on')) OV.key(e); });
  var wake = null;
  function keepAwake() { try { if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () {}); } catch (e) {} }
  function releaseWake() { try { if (wake) wake.release(); } catch (e) {} wake = null; }

  // своя цифровая клавиатура: системная на iPhone закрывается после каждой задачи. С компьютера можно печатать как обычно
  function keypad(act) {
    return '<div class="kp">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0].map(function (k) { return '<button data-act="kp" data-v="' + k + '">' + k + '</button>'; }).join('') + '<button class="main" data-act="' + act + '" aria-label="' + esc(T('ok')) + '">✓</button></div>';
  }
  ACT.kp = function (v) {
    var f = OV.el.querySelectorAll('input[inputmode="none"]'), el = f[0];
    for (var i = 0; i < f.length; i++) if (f[i] === document.activeElement) el = f[i];
    if (!el) return;
    el.value = v === '⌫' ? el.value.slice(0, -1) : el.value + v;
    if (el.oninput) el.oninput();
  };
  // кнопки клавиатуры не забирают фокус у поля ответа
  document.addEventListener('mousedown', function (e) { if (e.target.closest('.kp')) e.preventDefault(); });

  // ---------- КНИГИ ----------
  function vRead() {
    var p = P();
    var h = '<button class="main wide" data-act="speedTest">' + esc(T('speedTest')) + '</button><div class="muted" style="margin:4px 2px">' + esc(T('speedTestD')) + ' ' + esc(T('avgAdult')) + '</div>' +
      '<div class="row" style="margin-top:8px"><button class="grow" data-act="addFile">' + esc(T('addFile')) + '</button><button class="grow" data-act="paste">' + esc(T('paste')) + '</button></div><div class="muted small" style="margin:4px 2px">' + esc(T('addFileD')) + '</div>';
    h += '<h2>' + esc(T('library')) + '</h2><div class="card lib">';
    if (!books.length) h += '<div class="muted">' + esc(T('libEmpty')) + '</div>';
    books.forEach(function (b) { h += bookRow(b.id, b.title, b.words, true); });
    h += '</div><h3>' + esc(T('samples')) + '</h3><div class="card lib">' + MZT.SAMPLES.map(function (s) { return bookRow(s.id, Lx(s.t), MZ.countWords(Lx(s.text)), false); }).join('') + '</div>';
    $('main').innerHTML = h;
    function bookRow(id, title, words, own) {
      var pos = p.read.pos[id] || 0, pct = words ? Math.min(100, Math.round(pos / words * 100)) : 0;
      return '<div class="item" data-act="openBook" data-v="' + id + '"><span class="ico">' + (own ? '📘' : '📗') + '</span><div class="grow"><b>' + esc(title) + '</b><span class="muted">' + MZ.fmt(words) + ' ' + esc(T('words')) + (pos ? ' · ' + pct + '% ' + esc(T('ofBook')) : '') + '</span></div>' +
        (own ? '<button class="sm bad" data-act="delBook" data-v="' + id + '">🗑</button>' : '') + '</div>';
    }
  }
  ACT.addFile = function () { $('file').value = ''; $('file').click(); };
  $('file').onchange = function () {
    var f = this.files[0]; if (!f) return;
    toast(T('loading'), 60000);
    parseFile(f).then(function (r) { return addBook(r.title, r.text, r.type); }).then(function (b) { toast('✓ ' + b.title + ' · ' + MZ.fmt(b.words) + ' ' + T('words')); tab = 'read'; render(); })
      .catch(function (e) { console.log('file', e); toast(e && e.message === 'pdfEmpty' ? T('pdfEmpty') : T('fileErr'), 5000); });
  };
  ACT.paste = function () {
    ovOpen(T('pasteT'), '<input id="psT" placeholder="' + esc(T('titlePh')) + '"><label></label><textarea id="psX" style="min-height:45vh"></textarea>', '<button class="main wide" data-act="pasteAdd">' + esc(T('add')) + '</button>');
  };
  ACT.pasteAdd = function () {
    var x = $('psX').value; if (!x.trim()) return;
    addBook($('psT').value.trim() || T('pasted'), x, 'paste').then(function () { tab = 'read'; ovClose(); });
  };
  ACT.delBook = function (id, el, e) {
    e.stopPropagation();
    var b = books.filter(function (x) { return x.id === id; })[0]; if (!b || !confirm(T('delBook').replace('%', b.title))) return;
    delBook(id).then(function () { delete P().read.pos[id]; save(); render(); });
  };
  ACT.openBook = function (id) { openBook(id); };

  // читалка
  var R = null; // {id, title, bk, i, playing, mode, shown, t0, wordsAtStart, activeMs, lastTick}
  function openBook(id) {
    getBook(id).then(function (b) {
      if (!b) return toast(T('fileErr'));
      var p = P(); p.read.last = id; save();
      R = {id: id, title: b.title, bk: MZ.tokenize(b.text), i: p.read.pos[id] || 0, playing: false, shown: 0, activeMs: 0, sessWords: 0, sessMs: 0};
      if (R.i >= R.bk.words.length) R.i = 0;
      ovOpen(b.title, '', '', readerUI);
      OV.onclose = function () { textScrolled(); readerStop(); readerSave(); };
      OV.key = function (e) { if (e.key === ' ') { e.preventDefault(); ACT.rPlay(); } else if (e.key === 'ArrowLeft') ACT.rBack(); else if (e.key === 'ArrowUp') ACT.rSpd('25'); else if (e.key === 'ArrowDown') ACT.rSpd('-25'); };
      readerUI();
    });
  }
  function readerUI() {
    var p = P(), r = p.read;
    $('ovR').innerHTML = '<span class="muted small" id="rPct"></span>';
    $('ovB').innerHTML = '<div class="chips" style="justify-content:center">' + [['rsvp', 'mRsvp'], ['ptr', 'mPtr'], ['text', 'mText']].map(function (m) { return '<button class="chip' + (r.mode === m[0] ? ' sel' : '') + '" data-act="rMode" data-v="' + m[0] + '">' + esc(T(m[1])) + '</button>'; }).join('') + '</div><div class="muted small modeh">' + esc(T({rsvp: 'mRsvpH', ptr: 'mPtrH', text: 'mTextH'}[r.mode])) + '</div><div id="rView"></div>';
    var f = '<input type="range" id="rSeek" min="0" max="' + Math.max(0, R.bk.words.length - 1) + '" value="' + R.i + '" style="width:100%">';
    if (r.mode !== 'text') {
      f += '<div class="ctrl"><button class="sm" data-act="rSpd" data-v="-25">−</button><span class="spd" id="rSpdV"></span><button class="sm" data-act="rSpd" data-v="25">+</button>' +
        '<button class="pbtn" data-act="rBack" aria-label="back">⏮</button><button class="pbtn main" data-act="rPlay" id="rPlayB">▶</button></div>' +
        '<div class="ctrl small muted" style="margin-top:6px">' + esc(T(r.mode === 'rsvp' ? 'perFlash' : 'phrase')) + ': ' + (r.mode === 'rsvp' ? [1, 2, 3] : [1, 2, 3, 4, 5]).map(function (n) { var cur = r.mode === 'rsvp' ? r.chunk : r.phrase; return '<button class="chip sm' + (cur === n ? ' sel' : '') + '" data-act="rChunk" data-v="' + n + '">' + n + '</button>'; }).join('') +
        ' · ' + esc(T('fontSz')) + ' <button class="chip sm" data-act="rFs" data-v="-1">A−</button><button class="chip sm" data-act="rFs" data-v="1">A+</button></div>';
    } else {
      f += '<div class="ctrl"><button data-act="rPage" data-v="-1">' + esc(T('prev')) + '</button><button class="chip sm" data-act="rFs" data-v="-1">A−</button><button class="chip sm" data-act="rFs" data-v="1">A+</button><button data-act="rPage" data-v="1">' + esc(T('next')) + '</button></div>';
    }
    $('ovF').innerHTML = f;
    // «Текст»: листание пальцем запоминает место и засчитывает время так же, как кнопка «Дальше»
    if (r.mode === 'text') { R.lastFlip = Date.now(); $('rView').onscroll = function () { clearTimeout(R.scr); R.scr = setTimeout(textScrolled, 250); }; }
    $('rSeek').oninput = function () { R.i = +this.value; R.shown = 0; readerDraw(true); };
    document.documentElement.style.setProperty('--fs', r.fs);
    readerDraw(true);
  }
  function readerPct() { var e = $('rPct'); if (e) e.textContent = Math.min(100, Math.round(R.i / Math.max(1, R.bk.words.length) * 100)) + '%'; var s = $('rSeek'); if (s) s.value = R.i; var v = $('rSpdV'); if (v) v.textContent = P().read.wpm + ' ' + T('wpm'); var b = $('rPlayB'); if (b) b.textContent = R.playing ? '⏸' : '▶'; }
  function readerDraw(full) {
    var r = P().read, v = $('rView'); if (!v) return;
    if (r.mode === 'rsvp') {
      if (full || !$('rW')) v.innerHTML = '<div class="rsvp" data-act="rPlay"><div class="guide"></div><div class="w" id="rW"><span class="l"></span><span class="p"></span><span class="r"></span></div><div class="guide"></div><div class="ctx" id="rCtx"></div></div>';
      var ws = MZ.chunk(R.bk, R.i, r.chunk), w = $('rW');
      if (R.i >= R.bk.words.length) { w.children[0].textContent = ''; w.children[1].textContent = T('endBook'); w.children[2].textContent = ''; }
      else if (ws.length === 1) { var s = ws[0], k = MZ.orp(s); w.children[0].textContent = s.slice(0, k); w.children[1].textContent = s[k] || ''; w.children[2].textContent = s.slice(k + 1); }
      else { var mid = ws.join(' '), c = Math.floor(mid.length / 2); w.children[0].textContent = mid.slice(0, c); w.children[1].textContent = mid[c]; w.children[2].textContent = mid.slice(c + 1); }
      fitWord(w);
      $('rCtx').textContent = R.playing ? '' : T('tapToStart');
    } else {
      // указка / обычный текст: страница абзацев вокруг текущего слова
      var need = full || !R.page || R.i < R.page.a || R.i >= R.page.b;
      if (need) {
        var pi = MZ.paraOf(R.bk, R.i), a = R.bk.paraStart[pi], b = a, html = '', ps = R.bk.paraStart, lim = r.mode === 'text' ? 260 : 600;
        for (var q = pi; q < ps.length && (b - a) < lim; q++) {
          var e1 = q + 1 < ps.length ? ps[q + 1] : R.bk.words.length, h = '<p>';
          for (var k2 = ps[q]; k2 < e1; k2++) h += '<span data-w="' + k2 + '">' + esc(R.bk.words[k2]) + '</span> ';
          html += h + '</p>'; b = e1;
        }
        R.page = {a: a, b: b};
        v.innerHTML = '<div class="page' + (r.mode === 'text' ? ' textmode' : '') + '" id="rPage">' + html + '</div>';
        if (r.mode === 'text') { var sp0 = v.querySelector('[data-w="' + R.i + '"]'); v.scrollTop = sp0 ? sp0.offsetTop - 40 : 0; R.autoTop = v.scrollTop; }
      }
      if (r.mode === 'ptr') {
        var old = v.querySelectorAll('.hl'); for (var z = 0; z < old.length; z++) old[z].classList.remove('hl');
        var ws2 = MZ.chunk(R.bk, R.i, r.phrase), first = null;
        for (var j = 0; j < ws2.length; j++) { var sp = v.querySelector('[data-w="' + (R.i + j) + '"]'); if (sp) { sp.classList.add('hl'); first = first || sp; } }
        if (first) { var top = first.offsetTop - v.clientHeight * 0.35; if (Math.abs(v.scrollTop - top) > 30) v.scrollTo ? v.scrollTo({top: top, behavior: R.playing ? 'smooth' : 'auto'}) : (v.scrollTop = top); }
      }
    }
    readerPct();
  }
  // длинное слово (или группа слов) уменьшается, чтобы поместиться, а буква-точка осталась в центре
  var mctx;
  function fitWord(w) {
    w.style.fontSize = '';
    var cs = getComputedStyle(w), px = parseFloat(cs.fontSize); mctx = mctx || document.createElement('canvas').getContext('2d');
    mctx.font = cs.fontWeight + ' ' + px + 'px ' + cs.fontFamily;
    var side = Math.max(mctx.measureText(w.children[0].textContent).width, mctx.measureText(w.children[2].textContent).width) + mctx.measureText(w.children[1].textContent).width / 2, half = w.clientWidth / 2 - 4;
    if (side > half) w.style.fontSize = Math.floor(px * half / side) + 'px';
  }
  function readerTick() {
    if (!R || !R.playing) return;
    var r = P().read, n = r.mode === 'rsvp' ? r.chunk : r.phrase;
    var ws = MZ.chunk(R.bk, R.i, n);
    if (!ws.length) { readerStop(); toast(T('endBook')); readerDraw(); return; }
    var wpm = MZ.rampWpm(r.wpm, R.shown), dl;
    if (R.normN !== n) { R.normN = n; R.norm = MZ.avgFactor(R.bk, n); }
    dl = MZ.chunkDelay(R.bk, R.i, ws, wpm) / R.norm;
    R.tick = later(function () {
      if (!R.playing) return;
      R.i += ws.length; R.shown++; R.sessWords += ws.length; R.sessMs += dl;
      if (R.i >= R.bk.words.length) { R.i = R.bk.words.length; readerStop(); readerDraw(); toast(T('endBook')); return; }
      readerDraw(); readerTime(dl); readerTick();
    }, dl);
  }
  // время чтения: план дня (3 мин) и перерыв для глаз каждые 20 минут
  function readerTime(ms) {
    var p = P(), d = today(); p.read.secToday[d] = (p.read.secToday[d] || 0) + ms / 1000;
    Object.keys(p.read.secToday).forEach(function (k) { if (+k < d - 3) delete p.read.secToday[k]; });
    if (p.read.secToday[d] >= 180) { var day = p.days[d]; if (!day || !day.read) markDone('read'); }
    R.activeMs += ms;
    if (S.remind && R.activeMs >= 20 * 60000) { R.activeMs = 0; readerStop(); readerDraw(); eyeBreakAsk(); }
  }
  function eyeBreakAsk() {
    var d = document.createElement('div'); d.className = 'card'; d.id = 'eyeAsk';
    d.style.cssText = 'position:absolute;left:12px;right:12px;bottom:110px;z-index:3;box-shadow:0 8px 30px #0004';
    d.innerHTML = '<div>' + esc(T('eyeBreak')) + '</div><div class="row" style="margin-top:8px"><button class="main grow" data-act="eyeBreakGo">' + esc(T('doIt')) + '</button><button class="grow" data-act="eyeBreakNo">' + esc(T('later')) + '</button></div>';
    OV.el.appendChild(d);
  }
  ACT.eyeBreakNo = function () { var d = $('eyeAsk'); if (d) d.remove(); };
  ACT.eyeBreakGo = function () { var id = R.id; ovClose(); eyeRun(['far', 'blink'], function () { openBook(id); }); };
  function readerStop() {
    if (!R) return;
    if (R.playing && R.sessWords > 20) { var h = P().read.hist; h.push({d: Date.now(), wpm: P().read.wpm, words: R.sessWords, mode: P().read.mode}); if (h.length > 200) h.splice(0, h.length - 200); }
    R.playing = false; R.sessWords = 0; R.sessMs = 0; clearTimeout(R.tick); releaseWake(); readerSave();
  }
  function readerSave() { if (R) { P().read.pos[R.id] = R.i; save(); } }
  ACT.rPlay = function () {
    if (!R) return; var a = $('eyeAsk'); if (a) a.remove();
    if (P().read.mode === 'text') return;
    if (R.playing) { readerStop(); readerDraw(); return; }
    if (R.i >= R.bk.words.length) R.i = 0;
    R.playing = true; R.shown = 0; keepAwake(); readerDraw(); readerTick();
  };
  ACT.rBack = function () { if (!R) return; var was = R.playing; readerStop(); R.i = MZ.sentenceStart(R.bk, R.i > 0 && MZ.sentenceStart(R.bk, R.i) === R.i ? R.i - 1 : R.i); readerDraw(); if (was) ACT.rPlay(); };
  ACT.rSpd = function (v) { var r = P().read; r.wpm = Math.max(50, Math.min(1500, r.wpm + (+v))); save(); readerPct(); };
  ACT.rMode = function (m) { var was = R.playing; readerStop(); if (P().read.mode === 'text') { var v = $('rView'), sp = v && firstVisible(v); if (sp) R.i = +sp.getAttribute('data-w'); } P().read.mode = m; save(); readerUI(); if (was && m !== 'text') ACT.rPlay(); };
  ACT.rChunk = function (n) { var r = P().read; if (r.mode === 'rsvp') r.chunk = +n; else r.phrase = +n; save(); readerUI(); };
  ACT.rFs = function (d) { var r = P().read; r.fs = Math.max(0.6, Math.min(2, Math.round((r.fs + d * 0.1) * 10) / 10)); save(); document.documentElement.style.setProperty('--fs', r.fs); };
  function firstVisible(v) { var sps = v.querySelectorAll('[data-w]'), top = v.scrollTop; for (var i = 0; i < sps.length; i++) if (sps[i].offsetTop + sps[i].offsetHeight > top) return sps[i]; return null; }
  ACT.rPage = function (d) {
    var v = $('rView'); if (!v) return;
    if (+d > 0) {
      if (v.scrollTop + v.clientHeight < v.scrollHeight - 10) { v.scrollTop += v.clientHeight * 0.9; var f = firstVisible(v); if (f) R.i = +f.getAttribute('data-w'); readerTime(0); }
      else if (R.page.b < R.bk.words.length) { R.i = R.page.b; readerDraw(true); }
    } else {
      if (v.scrollTop > 0) { v.scrollTop -= v.clientHeight * 0.9; var f2 = firstVisible(v); if (f2) R.i = +f2.getAttribute('data-w'); }
      else if (R.page.a > 0) { var pi = MZ.paraOf(R.bk, R.page.a - 1), a = R.bk.paraStart[Math.max(0, pi - 2)]; R.i = a; readerDraw(true); }
    }
    R.autoTop = v.scrollTop; textFlip();
  };
  // «Текст»: время считаем по перелистыванию, не больше 3 минут на страницу
  function textFlip() {
    var now = Date.now(); if (R.lastFlip) readerTime(Math.min(180000, Math.max(0, now - R.lastFlip))); R.lastFlip = now;
    readerSave(); readerPct();
  }
  function textScrolled() {
    var v = $('rView'); if (!R || !v || P().read.mode !== 'text' || Math.abs(v.scrollTop - R.autoTop) < 6) return;   // меньше 6 точек — это не листание
    var f = firstVisible(v); if (!f) return;
    R.autoTop = v.scrollTop; R.i = +f.getAttribute('data-w'); textFlip();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) textScrolled(); });

  // замер скорости
  ACT.speedTest = function () {
    var p = P(), doneIds = p.read.tests.map(function (x) { return x.id; }), pool = MZT.TESTS.filter(function (x) { return doneIds.indexOf(x.id) < 0; });
    if (!pool.length) pool = MZT.TESTS;
    var t = pool[Math.floor(Math.random() * pool.length)], st = {t: t, stage: 0, ans: []};
    function ui() {
      if (st.stage === 0) { ovOpen(Lx(t.t), '<div class="hint">' + esc(T('stRead')) + '</div>', '<button class="main wide" data-act="stGo">' + esc(T('start')) + '</button>', ui); }
      else if (st.stage === 1) { ovOpen(Lx(t.t), '<div class="page textmode" style="font-size:19px;padding-bottom:20px">' + Lx(t.text).split('\n').map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>', '<button class="main wide" data-act="stDone">' + esc(T('readDone')) + '</button>', ui); }
      else if (st.stage === 2) {
        var q = t.qs[st.ans.length];
        ovOpen(Lx(t.t), '<h3>' + (st.ans.length + 1) + '/3. ' + esc(Lx(q.q)) + '</h3>' + q.o.map(function (o, i) { return '<button class="wide" data-act="stAns" data-v="' + i + '">' + esc(Lx(o)) + '</button>'; }).join(''), '', ui);
      } else {
        var right = st.ans.filter(function (a, i) { return a === t.qs[i].a; }).length, comp = Math.round(right / 3 * 100);
        ovOpen(Lx(t.t), '<div class="card" style="text-align:center"><div class="muted">' + esc(T('yourSpeed')) + '</div><div class="big">' + st.wpm + ' ' + esc(T('wpm')) + '</div><div class="muted">' + esc(T('comp')) + ': <b>' + comp + '%</b> (' + right + '/3)</div></div><div class="hint">' + esc(T(comp < 70 ? 'compLow' : 'compOk')) + ' ' + esc(T('avgAdult')) + '</div>' +
          t.qs.map(function (q, i) { return '<div class="small">' + (st.ans[i] === q.a ? '✅' : '❌') + ' ' + esc(Lx(q.q)) + ' — ' + esc(Lx(q.o[q.a])) + '</div>'; }).join(''), '<button class="main wide" data-act="ovClose">' + esc(T('done')) + '</button>', ui);
        if (!st.saved) { st.saved = 1; p.read.tests.push({id: t.id, d: Date.now(), wpm: st.wpm, comp: comp}); if (p.read.tests.length > 100) p.read.tests.shift(); markDone('read'); save(); }
      }
    }
    ACT.stGo = function () { st.stage = 1; st.t0 = Date.now(); ui(); };
    ACT.stDone = function () { var sec = (Date.now() - st.t0) / 1000; st.wpm = Math.round(MZ.countWords(Lx(t.text)) / Math.max(5, sec) * 60); st.stage = 2; ui(); };
    ACT.stAns = function (v) { st.ans.push(+v); if (st.ans.length >= 3) st.stage = 3; ui(); };
    ui();
  };

  // ---------- ВНИМАНИЕ ----------
  function vAtt() {
    var p = P(), a = p.att, sizes = p.kid ? [3, 4, 5] : [3, 4, 5, 6];
    var h = '<h2>🔢 ' + esc(T('schulte')) + '</h2><div class="card"><div class="muted">' + esc(T('schulteD')) + '</div><div class="chips">' + sizes.map(function (n) { return '<button class="chip' + (a.size === n ? ' sel' : '') + '" data-act="attSize" data-v="' + n + '">' + n + '×' + n + (a.best['s' + n] ? ' · ' + fmtMs(a.best['s' + n]) : '') + '</button>'; }).join('') + '</div>' +
      '<label class="row" style="color:var(--ink)"><input type="checkbox" id="attSh" style="width:auto"' + (a.shuffle ? ' checked' : '') + '> ' + esc(T('shuffle')) + '</label>' +
      '<button class="main wide" data-act="schulte">' + esc(T('start')) + '</button></div>';
    h += '<h2>🔴⚫ ' + esc(T('gorbov')) + '</h2><div class="card"><div class="muted">' + esc(T('gorbovD')) + '</div><div class="chips"><button class="chip' + (a.gmode === 'video' ? ' sel' : '') + '" data-act="gMode" data-v="video">' + esc(T('gVideo')) + (a.best.gvideo ? ' · ' + fmtMs(a.best.gvideo) : '') + '</button><button class="chip' + (a.gmode === 'classic' ? ' sel' : '') + '" data-act="gMode" data-v="classic">' + esc(T('gClassic')) + (a.best.gclassic ? ' · ' + fmtMs(a.best.gclassic) : '') + '</button></div><button class="main wide" data-act="gorbov">' + esc(T('start')) + '</button></div>';
    h += '<h2>👀 ' + esc(T('flashT')) + '</h2><div class="card"><div class="muted">' + esc(T('flashD')) + '</div><div class="muted">' + esc(T('best')) + ': ' + esc(T('level')) + ' ' + (a.flashBest || '—') + '</div><button class="main wide" data-act="flashField">' + esc(T('start')) + '</button></div>';
    $('main').innerHTML = h;
    $('attSh').onchange = function () { a.shuffle = this.checked; save(); };
  }
  ACT.attSize = function (n) { P().att.size = +n; save(); render(); };
  ACT.gMode = function (m) { P().att.gmode = m; save(); render(); };
  ACT.schulte = function () { schulteStart('s', P().att.size); };
  ACT.gorbov = function () { schulteStart('g', 7); };
  function schulteStart(kind, n) {
    var p = P(), cells = kind === 'g' ? MZ.gorbov() : MZ.schulte(n), order = kind === 'g' ? MZ.gorbovOrder(p.att.gmode === 'classic') : MZ.schulteOrder(n);
    var st = {k: 0, errs: 0, t0: 0}, key = kind === 'g' ? 'g' + p.att.gmode : 's' + n;
    ovOpen(kind === 'g' ? T('gorbov') : T('schulte') + ' ' + n + '×' + n, '<div class="find" id="sFind"></div><div class="grid" id="sGrid" style="grid-template-columns:repeat(' + n + ',1fr)"></div>', '<div class="ctrl muted" id="sInfo"></div>');
    function draw() {
      $('sGrid').innerHTML = cells.map(function (c, i) { return '<button data-act="sTap" data-v="' + i + '" class="' + (c.c ? 'r' : 'k') + (c.f ? ' found' : '') + '">' + c.v + '</button>'; }).join('');
    }
    function want() { var w = order[st.k]; $('sFind').innerHTML = esc(T('find')) + ': <b style="color:' + (w.c ? 'var(--red)' : 'inherit') + '">' + w.v + '</b>' + (kind === 'g' ? ' ' + esc(T(w.c ? 'redN' : 'blackN')) : ''); }
    draw(); want();
    st.t0 = Date.now();
    var iv = setInterval(function () { var e = $('sInfo'); if (e) e.textContent = (p.kid ? '' : T('time') + ': ' + fmtMs(Date.now() - st.t0) + ' · ') + T('errs') + ': ' + st.errs; }, 100); OV.timers.push(iv);
    ACT.sTap = function (i, el) {
      var c = cells[+i], w = order[st.k];
      if (c.v === w.v && c.c === w.c) {
        c.f = !p.att.shuffle || kind === 'g' ? 1 : 0; st.k++;
        if (st.k >= order.length) return finish();
        if (p.att.shuffle && kind !== 'g') { MZ.shuffle(cells); draw(); } else el.classList.add('found');
        want();
      } else { st.errs++; el.classList.add('wrong'); sfx('bad'); setTimeout(function () { el.classList.remove('wrong'); }, 300); }
    };
    function finish() {
      clearInterval(iv); sfx('end');
      var ms = Date.now() - st.t0, old = p.att.best[key], rec = !old || ms < old;
      if (rec) p.att.best[key] = ms;
      markDone('att'); save();
      $('ovB').innerHTML = '<div class="card" style="text-align:center;margin-top:20px"><div class="muted">' + esc(T('time')) + '</div><div class="big">' + fmtMs(ms) + '</div><div>' + esc(T('errs')) + ': ' + st.errs + '</div><div class="muted">' + esc(T('best')) + ': ' + fmtMs(p.att.best[key]) + '</div>' + (rec && old ? '<h3>' + esc(T('newBest')) + '</h3>' : '') + '</div>';
      $('ovF').innerHTML = '<div class="row"><button class="grow" data-act="ovClose">' + esc(T('done')) + '</button><button class="main grow" data-act="sAgain">' + esc(T('again')) + '</button></div>';
      ACT.sAgain = function () { schulteStart(kind, n); };
    }
  }
  // вспышка: две цифры по краям от центра
  ACT.flashField = function () {
    var p = P(), lvl = p.att.flash || 1, trial = 0, okN = 0, cur;
    ovOpen(T('flashT'), '', '');
    function round() {
      if (trial >= 10) return end();
      var dist = Math.min(46, 8 + lvl * 4), two = lvl > 6, show = p.kid ? 450 : Math.max(120, 330 - lvl * 15);
      function dg() { return two ? String(MZ.ri(Math.random, 10, 99)) : String(MZ.ri(Math.random, 1, 9)); }
      cur = {l: dg(), r: dg()};
      $('ovB').innerHTML = '<div class="muted" style="text-align:center">' + esc(T('level')) + ' ' + lvl + ' · ' + (trial + 1) + '/10</div><div class="flash" id="fBox"><div class="fx">✛</div></div>';
      $('ovF').innerHTML = '';
      later(function () {
        $('fBox').innerHTML += '<div class="fl" style="left:' + (50 - dist) + '%">' + cur.l + '</div><div class="fr" style="left:' + (50 + dist) + '%">' + cur.r + '</div>';
        later(function () {
          $('fBox').innerHTML = '<div class="fx">✛</div>';
          $('ovF').innerHTML = '<div class="row"><input id="fL" inputmode="none" autocomplete="off" placeholder="' + esc(T('left')) + '" class="grow" style="text-align:center"><input id="fR" inputmode="none" autocomplete="off" placeholder="' + esc(T('right')) + '" class="grow" style="text-align:center"></div>' + keypad('fChk');
          $('fL').focus();
          $('fL').oninput = function () { if ($('fL').value.length >= cur.l.length) $('fR').focus(); };
          $('fR').onkeydown = function (e) { if (e.key === 'Enter') ACT.fChk(); };
          $('fL').onkeydown = function (e) { if (e.key === 'Enter') $('fR').focus(); };
        }, show);
      }, 900);
    }
    ACT.fChk = function () {
      var good = $('fL').value.trim() === cur.l && $('fR').value.trim() === cur.r;
      trial++; if (good) { okN++; lvl++; sfx('ok'); } else { lvl = Math.max(1, lvl - 1); sfx('bad'); }
      $('ovF').innerHTML = '<div class="' + (good ? 'res-ok' : 'res-bad') + '" style="text-align:center;font-size:22px">' + esc(T(good ? 'right2' : 'wrong')) + (good ? '' : ' · ' + cur.l + ' … ' + cur.r) + '</div>';
      later(round, 900);
    };
    function end() {
      p.att.flash = Math.max(1, lvl - 1); if (!p.att.flashBest || lvl > p.att.flashBest) p.att.flashBest = lvl; markDone('att'); save(); sfx('end');
      $('ovB').innerHTML = '<div class="card" style="text-align:center;margin-top:20px"><div class="big">' + okN + '/10</div><div>' + esc(T('level')) + ': ' + lvl + '</div></div>';
      $('ovF').innerHTML = '<div class="row"><button class="grow" data-act="ovClose">' + esc(T('done')) + '</button><button class="main grow" data-act="flashField">' + esc(T('again')) + '</button></div>';
    }
    round();
  };

  // ---------- СЧЁТ ----------
  function unlocked(p, i) { return !p.kid || i === 0 || !!p.math.done[LESSONS[i - 1].id] || !!p.math.done[LESSONS[i].id]; }
  function vMath() {
    var p = P(), nl = nextLesson(p);
    var h = '<h2>' + esc(T('course')) + '</h2><div class="muted">' + esc(T('courseD')) + '</div><div class="card">' + LESSONS.map(function (l, i) {
      var d = p.math.done[l.id], lock = !unlocked(p, i);
      return '<div class="item' + (lock ? ' lock' : '') + (nl && nl.id === l.id ? ' next' : '') + '" data-act="lesson" data-v="' + l.id + '"><span class="ico">' + l.ico + '</span><div class="grow"><b>' + (i + 1) + '. ' + esc(Lx(l.t)) + '</b><span class="muted">' + (l.kid ? '🧒 ' : '') + esc(Lx(l.gen(MZ.rng(i + 7)).q)) + '</span></div>' + (d ? '<span class="stars">' + '★★★'.slice(0, d.stars) + '</span>' : lock ? '🔒' : '') + '</div>';
    }).join('') + '</div>';
    h += '<h2>' + esc(T('trainers')) + '</h2><div class="card">' +
      '<div class="item" data-act="flashSum"><span class="ico">⚡</span><div class="grow"><b>' + esc(T('flashSum')) + '</b><span class="muted">' + esc(T('flashSumD')) + '</span></div></div>' +
      '<div class="item" data-act="mtable"><span class="ico">✖️</span><div class="grow"><b>' + esc(T('mtable')) + '</b><span class="muted">' + esc(T('mtableD')) + '</span></div></div>' +
      '<div class="item" data-act="freeOpen"><span class="ico">🏋️</span><div class="grow"><b>' + esc(T('free')) + '</b><span class="muted">' + esc(T('freeD')) + '</span></div></div></div>';
    $('main').innerHTML = h;
  }
  ACT.lesson = function (id) {
    var p = P(), i = LESSONS.indexOf(MZL.byId(id));
    if (!unlocked(p, i)) return toast(T('locked'));
    lessonOpen(id);
  };
  function lessonOpen(id, review) {
    var l = MZL.byId(id);
    if (review) return testRun({title: Lx(l.t), gen: l.gen, yn: l.yn, n: 5, onEnd: function () { markDone('math'); }});
    var ex = l.gen(Math.random), step = 0;
    function ui() {
      ovOpen((LESSONS.indexOf(l) + 1) + '. ' + Lx(l.t), l.ex.map(function (x) { return '<p>' + esc(Lx(x)) + '</p>'; }).join('') +
        '<h3>' + esc(T('stepEx')) + '</h3><div class="task" style="font-size:30px">' + esc(Lx(ex.q)) + '</div><div class="steps" id="lSteps">' + ex.s.slice(0, step).map(function (s) { return '<div>' + esc(Lx(s)) + '</div>'; }).join('') + (step >= ex.s.length ? '<div><b>= ' + esc(ansStr(ex.a)) + '</b></div>' : '') + '</div>' +
        (step < ex.s.length ? '<button class="wide" data-act="lStep">' + esc(T('nextStep')) + ' (' + (step + 1) + '/' + ex.s.length + ')</button>' : ''),
        '<div class="row"><button class="grow" data-act="lTry">' + esc(T('tryIt')) + '</button><button class="main grow" data-act="lExam">' + esc(T('exam')) + '</button></div>', ui);
    }
    ACT.lStep = function () { step++; ui(); };
    ACT.lTry = function () { testRun({title: Lx(l.t), gen: l.gen, yn: l.yn, n: 2, together: true, onEnd: function () { lessonOpen(id); }}); };
    ACT.lExam = function () {
      testRun({title: Lx(l.t), gen: l.gen, yn: l.yn, n: 10, exam: true, onEnd: function (r) {
        markDone('math');
        if (r.ok >= 8) {
          var p = P(), stars = r.ok === 10 ? 3 : r.ok === 9 ? 2 : 1, d = p.math.done[id];
          if (!d) { p.math.done[id] = d = {stars: 0, best: 0}; }
          if (stars > d.stars) { p.stars += stars - d.stars; d.stars = stars; }
          if (!d.best || r.ms < d.best) d.best = r.ms;
          save();
        }
      }});
    };
    ui();
  }
  function ansStr(a) { return a === 'y' ? T('yes') : a === 'n' ? T('no') : MZ.fmt(a); }
  // прогон задач: together — с подсказками по шагам; exam — зачёт
  function testRun(o) {
    var p = P(), k = 0, ok = 0, t0 = Date.now(), cur, hint = 0, fin = false, answered = false;
    function next() {
      if (k >= o.n) return end();
      cur = o.gen(Math.random); hint = 0; answered = false;
      ui();
    }
    function ui() {
      ovOpen(o.title, '<div class="bar"><i style="width:' + (k / o.n * 100) + '%"></i></div><div class="muted" style="text-align:center;margin-top:6px">' + esc(T('task')) + ' ' + (k + 1) + ' ' + esc(T('of')) + ' ' + o.n + (o.exam && !p.kid ? ' · <span id="tTm"></span>' : '') + '</div>' +
        '<div class="task" id="tQ">' + esc(Lx(cur.q)) + '</div><div id="tH" class="steps"' + (hint ? '' : ' hidden') + '>' + cur.s.slice(0, hint).map(function (s) { return '<div>' + esc(Lx(s)) + '</div>'; }).join('') + '</div><div id="tR"></div>',
        o.yn ? '<div class="row"><button class="main grow" data-act="tYN" data-v="y">✓ ' + esc(T('yes')) + '</button><button class="main grow" data-act="tYN" data-v="n">✗ ' + esc(T('no')) + '</button></div>' + (o.together ? '<button class="wide" data-act="tHint">' + esc(T('hintB')) + '</button>' : '')
          : '<input id="tA" class="ans" inputmode="none" autocomplete="off" placeholder="?">' + (o.together ? '<button class="wide" data-act="tHint">' + esc(T('hintB')) + '</button>' : '') + keypad('tOk'));
      var a = $('tA'); if (a) { a.focus(); a.onkeydown = function (e) { if (e.key === 'Enter') ACT.tOk(); }; }
      if ($('tTm')) { var iv = setInterval(function () { var e = $('tTm'); if (e) e.textContent = fmtMs(Date.now() - t0); }, 200); OV.timers.push(iv); }
    }
    ACT.tHint = function () { if (hint < cur.s.length) hint++; var h = $('tH'); h.hidden = false; h.innerHTML = cur.s.slice(0, hint).map(function (s) { return '<div>' + esc(Lx(s)) + '</div>'; }).join(''); };
    function check(given) {
      if (answered) return; answered = true;
      var good = o.yn ? given === cur.a : MZ.numEq(given, cur.a);
      if (good) ok++;
      sfx(good ? 'ok' : 'bad');
      $('tR').innerHTML = '<div class="' + (good ? 'res-ok' : 'res-bad') + '" style="text-align:center;font-size:24px">' + (good ? '✓ ' + esc(T('right2')) : '✗ ' + esc(T('correctWas')) + ': ' + esc(ansStr(cur.a))) + '</div>' +
        (good && !o.together ? '' : '<div class="steps">' + cur.s.map(function (s) { return '<div>' + esc(Lx(s)) + '</div>'; }).join('') + '</div>');
      k++;
      if (good && !o.together) later(next, 650);
      else $('ovF').innerHTML = '<button class="main wide" data-act="tNext">' + esc(T('next')) + '</button>';
    }
    ACT.tOk = function () { var a = $('tA'); if (!a || !a.value.trim()) return; check(a.value); };
    ACT.tYN = function (v) { check(v); };
    ACT.tNext = function () { next(); };
    function end() {
      if (fin) return; fin = true;
      var ms = Date.now() - t0, r = {ok: ok, n: o.n, ms: ms};
      if (o.onEnd) o.onEnd(r);
      if (o.together) return;
      sfx('end');
      var pass = !o.exam || ok >= 8;
      ovOpen(o.title, '<div class="card" style="text-align:center;margin-top:20px"><div class="big">' + ok + ' / ' + o.n + '</div>' + (p.kid ? '' : '<div class="muted">' + esc(T('time')) + ': ' + fmtMs(ms) + '</div>') +
        (o.exam ? '<h3 class="' + (pass ? 'res-ok' : 'res-bad') + '">' + esc(T(pass ? 'passed' : 'notPassed')) + '</h3>' + (pass ? '<div class="stars" style="font-size:34px">' + '★★★'.slice(0, ok === 10 ? 3 : ok === 9 ? 2 : 1) + '</div>' : '') : '') + '</div>',
        '<div class="row"><button class="grow" data-act="' + (o.exam ? 'tToList' : 'ovClose') + '">' + esc(T(o.exam ? 'toList' : 'done')) + '</button><button class="main grow" data-act="tAgain">' + esc(T('again')) + '</button></div>');
      ACT.tAgain = function () { testRun(o); };
      ACT.tToList = function () { tab = 'math'; ovClose(); };
    }
    next();
  }
  ACT.mtable = function () { var l = MZL.byId('mtable'); testRun({title: T('mtable'), gen: l.gen, n: 20, onEnd: function () { markDone('math'); }}); };
  ACT.freeOpen = function () {
    var f = P().math.free;
    function ui() {
      ovOpen(T('free'), '<label>' + esc(T('op')) + '</label><div class="chips">' + ['+', '−', '×', ':'].map(function (x) { return '<button class="chip' + (f.op === x ? ' sel' : '') + '" data-act="frOp" data-v="' + x + '">' + x + '</button>'; }).join('') + '</div>' +
        '<label>' + esc(T('digitsN')) + '</label><div class="chips">' + [1, 2, 3].map(function (x) { return '<button class="chip' + (f.d === x ? ' sel' : '') + '" data-act="frD" data-v="' + x + '">' + x + '</button>'; }).join('') + '</div>',
        '<button class="main wide" data-act="frGo">' + esc(T('start')) + '</button>', ui);
    }
    ACT.frOp = function (v) { f.op = v; save(); ui(); };
    ACT.frD = function (v) { f.d = +v; save(); ui(); };
    ACT.frGo = function () {
      var lo = [0, 2, 10, 100][f.d], hi = [0, 9, 99, 999][f.d];
      testRun({title: T('free'), n: 10, onEnd: function () { markDone('math'); }, gen: function (r) {
        var a = MZ.ri(r, lo, hi), b = MZ.ri(r, f.op === '×' || f.op === ':' ? 2 : lo, f.op === '×' || f.op === ':' ? (f.d > 1 ? 19 : 9) : hi);
        if (f.op === '+') return {q: a + ' + ' + b, a: a + b, s: [a + ' + ' + b + ' = ' + (a + b)]};
        if (f.op === '−') { var x = Math.max(a, b), y = Math.min(a, b); return {q: x + ' − ' + y, a: x - y, s: [x + ' − ' + y + ' = ' + (x - y)]}; }
        if (f.op === '×') return {q: a + ' × ' + b, a: a * b, s: [a + ' × ' + b + ' = ' + a * b]};
        return {q: a * b + ' : ' + b, a: a, s: [a * b + ' : ' + b + ' = ' + a, a + ' × ' + b + ' = ' + a * b]};
      }});
    };
    ui();
  };
  ACT.flashSum = function () {
    var f = P().math.flash;
    function ui() {
      ovOpen(T('flashSum'), '<div class="muted">' + esc(T('flashSumD')) + '</div>' +
        '<label>' + esc(T('digitsN')) + '</label><div class="chips">' + [1, 2, 3].map(function (x) { return '<button class="chip' + (f.d === x ? ' sel' : '') + '" data-act="fsD" data-v="' + x + '">' + x + '</button>'; }).join('') + '</div>' +
        '<label>' + esc(T('countN')) + '</label><div class="chips">' + [3, 4, 5, 6, 8, 10, 15].map(function (x) { return '<button class="chip' + (f.n === x ? ' sel' : '') + '" data-act="fsN" data-v="' + x + '">' + x + '</button>'; }).join('') + '</div>' +
        '<label>' + esc(T('speedS')) + '</label><div class="chips">' + [2, 1.5, 1.2, 1, 0.8, 0.6, 0.4].map(function (x) { return '<button class="chip' + (f.s === x ? ' sel' : '') + '" data-act="fsS" data-v="' + x + '">' + x + '</button>'; }).join('') + '</div>',
        '<button class="main wide" data-act="fsGo">' + esc(T('start')) + '</button>', ui);
    }
    ACT.fsD = function (v) { f.d = +v; save(); ui(); }; ACT.fsN = function (v) { f.n = +v; save(); ui(); }; ACT.fsS = function (v) { f.s = +v; save(); ui(); };
    ACT.fsGo = function () {
      var lo = [0, 1, 10, 100][f.d], hi = [0, 9, 99, 999][f.d], nums = [], sum = 0;
      for (var i = 0; i < f.n; i++) { var v; do { v = MZ.ri(Math.random, lo, hi); } while (i && v === nums[i - 1]); nums.push(v); sum += v; }
      ovOpen(T('flashSum'), '<div class="cnt" id="fsC" style="margin-top:20vh">' + esc(T('ready')) + '</div>', '');
      $('fsC').style.fontSize = '28px';
      var k = 0;
      function show() {
        var c = $('fsC'); if (!c) return;
        if (k >= nums.length) { c.textContent = '?'; return ask(); }
        c.style.fontSize = ''; c.textContent = nums[k++];
        later(function () { c.textContent = ''; later(show, Math.max(120, f.s * 250)); }, f.s * 750);
      }
      later(show, 1200);
      function ask() {
        $('ovF').innerHTML = '<input id="fsA" class="ans" inputmode="none" autocomplete="off" placeholder="' + esc(T('sumQ')) + '">' + keypad('fsChk');
        $('fsA').focus(); $('fsA').onkeydown = function (e) { if (e.key === 'Enter') ACT.fsChk(); };
      }
      ACT.fsChk = function () {
        var good = MZ.numEq($('fsA').value, sum); sfx(good ? 'end' : 'bad'); if (good) markDone('math');
        $('ovB').innerHTML = '<div class="card" style="text-align:center;margin-top:20px"><div class="' + (good ? 'res-ok' : 'res-bad') + '" style="font-size:26px">' + esc(T(good ? 'right2' : 'wrong')) + '</div><div class="big">' + MZ.fmt(sum) + '</div><div class="muted">' + nums.join(' + ') + '</div></div>';
        $('ovF').innerHTML = '<div class="row"><button class="grow" data-act="ovClose">' + esc(T('done')) + '</button><button class="main grow" data-act="fsGo">' + esc(T('again')) + '</button></div>';
      };
    };
    ui();
  };

  // ---------- ПАМЯТЬ ----------
  function vMem() {
    var p = P(), m = p.mem, td = today();
    var h = '<h2>🗂 ' + esc(T('cards')) + '</h2><div class="card"><div class="muted">' + esc(T('cardsD')) + '</div>';
    m.decks.forEach(function (d, i) {
      var due = d.cards.filter(function (c) { return MZ.cardDue(c, td); }).length;
      h += '<div class="item" data-act="deck" data-v="' + i + '"><span class="ico">🗂</span><div class="grow"><b>' + esc(d.name) + '</b><span class="muted">' + d.cards.length + ' ' + esc(T('cardsN')) + ' · ' + due + ' ' + esc(T('due')) + '</span></div><button class="sm bad" data-act="delDeck" data-v="' + i + '">🗑</button></div>';
    });
    h += '<div class="chips"><button class="chip" data-act="newDeck">' + esc(T('newDeck')) + '</button><button class="chip" data-act="deckEn">' + esc(T('deckEn')) + '</button><button class="chip" data-act="deckMul">' + esc(T('deckMul')) + '</button></div></div>';
    h += '<h2>🔢 ' + esc(T('span')) + '</h2><div class="card"><div class="muted">' + esc(T('spanD')) + '</div><div class="muted">' + esc(T('best')) + ': ' + (m.span || '—') + '</div><button class="main wide" data-act="span">' + esc(T('start')) + '</button></div>';
    h += '<h2>📝 ' + esc(T('wordsT')) + '</h2><div class="card"><div class="muted">' + esc(T('wordsD')) + '</div><div class="muted">' + esc(T('best')) + ': ' + (m.words ? m.words + '/' + (p.kid ? 7 : 10) : '—') + '</div><button class="main wide" data-act="words">' + esc(T('start')) + '</button></div>';
    h += '<h2>🟪 ' + esc(T('corsi')) + '</h2><div class="card"><div class="muted">' + esc(T('corsiD')) + '</div><div class="muted">' + esc(T('best')) + ': ' + (m.corsi || '—') + '</div><button class="main wide" data-act="corsi">' + esc(T('start')) + '</button></div>';
    h += '<h2>🔁 ' + esc(T('nback')) + '</h2><div class="card"><div class="muted">' + esc(T('nbackD')) + '</div><div class="chips">' + [1, 2, 3].map(function (n) { return '<button class="chip' + (m.nb === n ? ' sel' : '') + '" data-act="nbN" data-v="' + n + '">N = ' + n + (m.nbBest[n] ? ' · ' + m.nbBest[n] + '%' : '') + '</button>'; }).join('') + '</div><button class="main wide" data-act="nback">' + esc(T('start')) + '</button></div>';
    h += '<h2>💡 ' + esc(T('tips')) + '</h2><div class="card"><p>📖 ' + esc(T('tip1')) + '</p><p>🏠 ' + esc(T('tip2')) + '</p></div>';
    $('main').innerHTML = h;
  }
  ACT.nbN = function (n) { P().mem.nb = +n; save(); render(); };
  ACT.span = function () { spanStart(); }; ACT.words = function () { wordsStart(); }; ACT.corsi = function () { corsiStart(); }; ACT.nback = function () { nbackStart(); };
  ACT.newDeck = function () {
    ovOpen(T('newDeck').replace('+ ', ''), '<label>' + esc(T('deckName')) + '</label><input id="dkN"><label>' + esc(T('deckLines')) + '</label><textarea id="dkL" style="min-height:40vh" placeholder="cat — кошка&#10;2 × 7 — 14"></textarea>', '<button class="main wide" data-act="dkSave">' + esc(T('add')) + '</button>');
  };
  ACT.dkSave = function () { var cs = MZ.parseCards($('dkL').value); if (!cs.length) return toast(T('deckLines')); P().mem.decks.push({name: $('dkN').value.trim() || T('cards'), cards: cs}); save(); tab = 'mem'; ovClose(); };
  ACT.deckEn = function () { var k = S.lang === 'uk' ? 2 : 1; P().mem.decks.push({name: 'English 30', cards: MZT.EN.split('|').map(function (x) { var w = x.split(' '); return {q: w[0], a: w[k], box: 0, due: 0}; })}); save(); render(); };
  ACT.deckMul = function () { var cs = []; for (var a = 2; a <= 9; a++) for (var b = a; b <= 9; b++) cs.push({q: a + ' × ' + b, a: String(a * b), box: 0, due: 0}); P().mem.decks.push({name: T('mtable'), cards: MZ.shuffle(cs)}); save(); render(); };
  ACT.delDeck = function (i, el, e) { e.stopPropagation(); var d = P().mem.decks[+i]; if (d && confirm(T('delDeck').replace('%', d.name))) { P().mem.decks.splice(+i, 1); save(); render(); } };
  ACT.deck = function (i) {
    var d = P().mem.decks[+i], td = today(), q = d.cards.filter(function (c) { return MZ.cardDue(c, td); }), cur, shown = false, n = 0;
    MZ.shuffle(q);
    function ui() {
      if (!q.length) { if (n || !cardsDue()) markDone('mem'); save(); ovOpen(d.name, '<div class="card" style="text-align:center;margin-top:20px"><h3>' + esc(T('allDone')) + '</h3><div class="muted">' + n + '</div></div>', '<button class="main wide" data-act="ovClose">' + esc(T('done')) + '</button>'); return; }
      cur = q[0];
      ovOpen(d.name + ' · ' + q.length, '<div class="qa">' + esc(cur.q) + '</div>' + (shown ? '<div class="qa" style="color:var(--acc)">' + esc(cur.a) + '</div>' : ''),
        shown ? '<div class="row"><button class="bad grow" data-act="cdNo">' + esc(T('didnt')) + '</button><button class="main grow" data-act="cdYes">' + esc(T('knew')) + '</button></div>' : '<button class="main wide" data-act="cdShow">' + esc(T('showAns')) + '</button>');
    }
    ACT.cdShow = function () { shown = true; ui(); };
    ACT.cdYes = function () { MZ.gradeCard(cur, true, td); q.shift(); if (++n === 10) markDone('mem'); shown = false; save(); ui(); };
    ACT.cdNo = function () { MZ.gradeCard(cur, false, td); q.push(q.shift()); if (++n === 10) markDone('mem'); shown = false; save(); ui(); };
    ui();
  };
  function spanStart() {
    var p = P(), len = p.kid ? 3 : 4, fails = 0, best = 0, seq;
    function round() {
      seq = []; for (var i = 0; i < len; i++) seq.push(MZ.ri(Math.random, 0, 9));
      ovOpen(T('span') + ' · ' + len, '<div class="cnt" id="spC" style="margin-top:18vh"></div>', '');
      var k = 0;
      function show() { var c = $('spC'); if (!c) return; if (k >= seq.length) { c.textContent = ''; return ask(); } c.textContent = seq[k++]; later(function () { c.textContent = ''; later(show, 250); }, 750); }
      later(show, 800);
    }
    function ask() {
      $('ovF').innerHTML = '<input id="spA" class="ans" inputmode="none" autocomplete="off" placeholder="?" aria-label="' + esc(T('spanIn')) + '">' + keypad('spChk');
      $('spA').focus(); $('spA').onkeydown = function (e) { if (e.key === 'Enter') ACT.spChk(); };
    }
    ACT.spChk = function () {
      var good = $('spA').value.replace(/\D/g, '') === seq.join('');
      sfx(good ? 'ok' : 'bad');
      $('ovB').innerHTML = '<div class="' + (good ? 'res-ok' : 'res-bad') + '" style="text-align:center;font-size:26px;margin-top:18vh">' + esc(T(good ? 'right2' : 'wrong')) + '</div><div class="qa">' + seq.join(' ') + '</div>';
      $('ovF').innerHTML = '';
      if (good) { best = len; len++; fails = 0; } else fails++;
      if (fails >= 2) return later(end, 1400);
      later(round, 1400);
    };
    function end() {
      if (best > (p.mem.span || 0)) p.mem.span = best; markDone('mem'); save(); sfx('end');
      ovOpen(T('span'), '<div class="card" style="text-align:center;margin-top:20px"><div class="muted">' + esc(T('bestSpan')) + '</div><div class="big">' + best + '</div><div class="muted">' + esc(T('best')) + ': ' + p.mem.span + '</div></div>', '<div class="row"><button class="grow" data-act="ovClose">' + esc(T('done')) + '</button><button class="main grow" data-act="span">' + esc(T('again')) + '</button></div>');
    }
    round();
  }
  function wordsStart() {
    var p = P(), n = p.kid ? 7 : 10, all = Lx(MZT.WORDS).split(','), ws = MZ.shuffle(all.slice()).slice(0, n), sec = p.kid ? 60 : 40, left = sec;
    ovOpen(T('wordsT'), '<div class="hint">' + esc(T('wordsD')) + '</div><div class="qa" style="font-size:24px;line-height:1.8">' + ws.map(esc).join(' · ') + '</div>', '<div class="ctrl"><span id="wdT" class="big"></span><button class="main" data-act="wdGo">✓</button></div>');
    var iv = setInterval(function () { left--; var e = $('wdT'); if (e) e.textContent = left + ' ' + T('sec'); if (left <= 0) ACT.wdGo(); }, 1000); OV.timers.push(iv);
    $('wdT').textContent = left + ' ' + T('sec');
    ACT.wdGo = function () {
      clearInterval(iv);
      ovOpen(T('wordsT'), '<label>' + esc(T('recall')) + '</label><textarea id="wdA" style="min-height:35vh"></textarea>', '<button class="main wide" data-act="wdChk">' + esc(T('check')) + '</button>');
      $('wdA').focus();
    };
    ACT.wdChk = function () {
      var norm = function (s) { return s.toLowerCase().replace(/ё/g, 'е').replace(/[ʼ’`]/g, '\'').trim(); };
      var said = $('wdA').value.split(/[\s,;.]+/).map(norm).filter(Boolean);
      var got = ws.filter(function (w) { return said.indexOf(norm(w)) >= 0; }), miss = ws.filter(function (w) { return got.indexOf(w) < 0; });
      if (got.length > (p.mem.words || 0)) p.mem.words = got.length; markDone('mem'); save(); sfx('end');
      ovOpen(T('wordsT'), '<div class="card" style="text-align:center"><div class="big">' + got.length + ' / ' + n + '</div></div><p class="res-ok">' + esc(T('got')) + ': ' + got.map(esc).join(', ') + '</p>' + (miss.length ? '<p class="res-bad">' + esc(T('missed')) + ': ' + miss.map(esc).join(', ') + '</p>' : '') + '<div class="hint">' + esc(T('tip1')) + '</div>',
        '<div class="row"><button class="grow" data-act="ovClose">' + esc(T('done')) + '</button><button class="main grow" data-act="words">' + esc(T('again')) + '</button></div>');
    };
  }
  function corsiStart() {
    var p = P(), g = p.kid ? 3 : 4, len = 2, fails = 0, best = 0, seq, tap;
    function round() {
      seq = []; for (var i = 0; i < len; i++) { var v; do { v = MZ.ri(Math.random, 0, g * g - 1); } while (i && v === seq[i - 1]); seq.push(v); }
      tap = [];
      var cells = ''; for (var c = 0; c < g * g; c++) cells += '<div data-act="coTap" data-v="' + c + '"></div>';
      ovOpen(T('corsi') + ' · ' + len, '<div class="find" id="coS">' + esc(T('watch')) + '</div><div class="cells" id="coG" style="grid-template-columns:repeat(' + g + ',1fr)">' + cells + '</div>', '');
      var k = 0, cs = $('coG').children;
      function show() { if (k >= seq.length) { $('coS').textContent = T('repeatT'); tap = []; OV.canTap = true; return; } var el = cs[seq[k++]]; el.classList.add('on'); later(function () { el.classList.remove('on'); later(show, 250); }, 600); }
      OV.canTap = false; later(show, 700);
    }
    ACT.coTap = function (v, el) {
      if (!OV.canTap) return;
      tap.push(+v); el.classList.add('tap'); setTimeout(function () { el.classList.remove('tap'); }, 200);
      var i = tap.length - 1;
      if (tap[i] !== seq[i]) { OV.canTap = false; fails++; sfx('bad'); $('coS').innerHTML = '<span class="res-bad">' + esc(T('wrong')) + '</span>'; if (fails >= 2) return later(end, 1000); return later(round, 1000); }
      if (tap.length === seq.length) { OV.canTap = false; best = len; len++; fails = 0; sfx('ok'); $('coS').innerHTML = '<span class="res-ok">' + esc(T('right2')) + '</span>'; later(round, 900); }
    };
    function end() {
      if (best > (p.mem.corsi || 0)) p.mem.corsi = best; markDone('mem'); save(); sfx('end');
      ovOpen(T('corsi'), '<div class="card" style="text-align:center;margin-top:20px"><div class="big">' + best + '</div><div class="muted">' + esc(T('best')) + ': ' + p.mem.corsi + '</div></div>', '<div class="row"><button class="grow" data-act="ovClose">' + esc(T('done')) + '</button><button class="main grow" data-act="corsi">' + esc(T('again')) + '</button></div>');
    }
    round();
  }
  function nbackStart() {
    var p = P(), n = p.mem.nb || 1, len = 20 + n, seq = MZ.nback(len, n, Math.random), k = -1, hits = 0, miss = 0, fa = 0, pressed = false;
    var cells = ''; for (var c = 0; c < 9; c++) cells += '<div></div>';
    ovOpen(T('nback') + ' · N = ' + n, '<div class="find" id="nbI"></div><div class="cells" id="nbG" style="grid-template-columns:repeat(3,1fr)">' + cells + '</div>', '<button class="main wide" data-act="nbHit" style="font-size:22px;padding:18px">' + esc(T('match')) + '</button>');
    var cs = $('nbG').children;
    function step() {
      if (k >= 0) { var isM = k >= n && seq[k] === seq[k - n]; if (isM && !pressed) miss++; cs[seq[k]].classList.remove('on'); }
      k++; pressed = false;
      if (k >= len) return end();
      $('nbI').textContent = (k + 1) + ' / ' + len;
      later(function () { cs[seq[k]].classList.add('on'); later(function () { cs[seq[k]].classList.remove('on'); }, 800); }, 300);
      later(step, p.kid ? 3000 : 2500);
    }
    ACT.nbHit = function () {
      if (pressed || k < 0 || k >= len) return; pressed = true;
      var isM = k >= n && seq[k] === seq[k - n];
      if (isM) { hits++; sfx('ok'); $('nbI').innerHTML = '<span class="res-ok">✓</span>'; } else { fa++; sfx('bad'); $('nbI').innerHTML = '<span class="res-bad">✗</span>'; }
    };
    function end() {
      var total = 0; for (var i = n; i < len; i++) if (seq[i] === seq[i - n]) total++;
      var pct = Math.max(0, Math.round((hits - fa) / Math.max(1, total) * 100));
      if (!p.mem.nbBest[n] || pct > p.mem.nbBest[n]) p.mem.nbBest[n] = pct; markDone('mem'); save(); sfx('end');
      ovOpen(T('nback'), '<div class="card" style="text-align:center;margin-top:20px"><div class="big">' + pct + '%</div><div>' + esc(T('hits')) + ': ' + hits + ' / ' + total + ' · ' + esc(T('misses')) + ': ' + miss + ' · ' + esc(T('falseA')) + ': ' + fa + '</div></div>', '<div class="row"><button class="grow" data-act="ovClose">' + esc(T('done')) + '</button><button class="main grow" data-act="nback">' + esc(T('again')) + '</button></div>');
    }
    later(step, 800);
  }

  // ---------- ГЛАЗА ----------
  function vEye() {
    var h = '<div class="hint">' + esc(T('eyeNote')) + '</div><button class="main wide" data-act="eyeAll">' + esc(T('eyeAll')) + '</button><div class="card">' +
      MZT.EYES.map(function (x) { return '<div class="item" data-act="eyeOne" data-v="' + x.id + '"><span class="ico">👁</span><div class="grow"><b>' + esc(Lx(x.t)) + ' · ' + x.sec + ' ' + esc(T('eyeSec')) + '</b><span class="muted">' + esc(Lx(x.d)) + '</span></div><span class="muted">▶</span></div>'; }).join('') + '</div>' +
      '<label class="row" style="color:var(--ink)"><input type="checkbox" id="eyRem" style="width:auto"' + (S.remind ? ' checked' : '') + '> ' + esc(T('remind')) + '</label>';
    $('main').innerHTML = h;
    $('eyRem').onchange = function () { S.remind = this.checked; save(); };
  }
  ACT.eyeAll = function () { eyeRun(MZT.EYES.map(function (x) { return x.id; })); };
  ACT.eyeOne = function (id) { eyeRun([id]); };
  function eyeRun(ids, after) {
    var list = ids.map(function (id) { return MZT.EYES.filter(function (x) { return x.id === id; })[0]; }), k = 0;
    OV.onclose = null;
    function one() {
      if (k >= list.length) {
        if (list.length >= 6 || ids.indexOf('far') >= 0) markDone('eye');
        sfx('end');
        ovOpen(T('pEye'), '<div class="card" style="text-align:center;margin-top:20vh"><h3>' + esc(T('eyeDone')) + '</h3></div>', '<button class="main wide" data-act="ovClose">' + esc(T('done')) + '</button>');
        if (after) OV.onclose = after;
        return;
      }
      var ex = list[k], t0 = 0, dur = ex.sec * 1000;
      ovOpen(Lx(ex.t) + (list.length > 1 ? ' · ' + (k + 1) + '/' + list.length : ''), '<div class="muted" style="text-align:center">' + esc(Lx(ex.d)) + '</div><div style="position:relative;height:calc(100% - 70px)"><canvas class="eye" id="eyC"></canvas></div>', '<div class="bar"><i id="eyBar" style="width:0"></i></div><div class="ctrl muted" id="eyT" style="margin-top:6px"></div>');
      keepAwake();
      var cv = $('eyC'), ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
      function fit() { cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr; }
      fit();
      var col = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#5b3fc4';
      if (ex.kind === 'palm') { cv.parentNode.insertAdjacentHTML('beforeend', '<div class="palm" id="eyP">' + esc(T('palmClose')) + '</div>'); }
      function frame(ts) {
        if (!t0) t0 = ts;
        var el = ts - t0, f = Math.min(1, el / dur), W = cv.width, H = cv.height, cx = W / 2, cy = H / 2, R0 = Math.min(W, H) * 0.38, s = el / 1000, x = cx, y = cy, r = 14 * dpr;
        ctx.clearRect(0, 0, W, H);
        if (ex.kind === 'lr') x = cx + Math.sin(s * 1.6) * (W * 0.42);
        else if (ex.kind === 'ud') y = cy + Math.sin(s * 1.6) * (H * 0.42);
        else if (ex.kind === 'circle') { var dir = s < ex.sec / 2 ? 1 : -1; x = cx + Math.cos(s * 1.5 * dir) * R0; y = cy + Math.sin(s * 1.5 * dir) * R0; }
        else if (ex.kind === 'eight') { x = cx + Math.sin(s * 1.1) * (W * 0.4); y = cy + Math.sin(s * 2.2) * (H * 0.22); }
        else if (ex.kind === 'focus') r = (10 + 60 * (0.5 + 0.5 * Math.sin(s * 0.9))) * dpr;
        else if (ex.kind === 'blink') r = (Math.floor(s * 2.5) % 2 ? 6 : 20) * dpr;
        else if (ex.kind === 'far') { ctx.fillStyle = col; ctx.font = (60 * dpr) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🪟 → 🌳', cx, cy); r = 0; }
        if (r && ex.kind !== 'palm') { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); }
        var bar = $('eyBar'); if (bar) bar.style.width = (f * 100) + '%';
        var tt = $('eyT'); if (tt) tt.textContent = Math.ceil((dur - el) / 1000) + ' ' + T('sec');
        if (f >= 1) { sfx('end'); var pm = $('eyP'); if (pm) pm.textContent = T('palmOpen'); k++; later(one, ex.kind === 'palm' ? 2000 : 1200); return; }
        OV.raf = requestAnimationFrame(frame);
      }
      OV.raf = requestAnimationFrame(frame);
    }
    one();
  }

  // ---------- настройки ----------
  function openSettings() {
    function ui() {
      var ids = Object.keys(S.prof);
      ovOpen(T('settings'), '<h3>' + esc(T('profiles')) + '</h3><div class="card">' + ids.map(function (id) {
        var p = S.prof[id];
        return '<div class="item" data-act="useProf" data-v="' + id + '"><span class="ico">' + p.emoji + '</span><div class="grow"><b>' + esc(p.name) + (id === S.cur ? ' ✓' : '') + '</b><span class="muted">' + esc(T(p.kid ? 'kid' : 'adult')) + ' · ⭐ ' + p.stars + '</span></div><button class="sm" data-act="kidToggle" data-v="' + id + '">' + (p.kid ? '🧒' : '🧑') + '</button><button class="sm bad" data-act="delProf" data-v="' + id + '">🗑</button></div>';
      }).join('') + '<button class="wide" data-act="addProf">' + esc(T('addProf')) + '</button></div>' +
        '<h3>' + esc(T('lang')) + '</h3><div class="chips"><button class="chip' + (S.lang === 'ru' ? ' sel' : '') + '" data-act="setLang" data-v="ru">Русский</button><button class="chip' + (S.lang === 'uk' ? ' sel' : '') + '" data-act="setLang" data-v="uk">Українська</button></div>' +
        '<h3>' + esc(T('sound')) + '</h3><div class="chips"><button class="chip' + (S.sound ? ' sel' : '') + '" data-act="setSound" data-v="1">' + esc(T('on')) + '</button><button class="chip' + (!S.sound ? ' sel' : '') + '" data-act="setSound" data-v="0">' + esc(T('off')) + '</button></div>' +
        '<h3>' + esc(T('backup')) + '</h3><div class="muted">' + esc(T('backupD')) + '</div><div class="row" style="margin-top:8px"><button class="grow" data-act="bkSave">' + esc(T('save')) + '</button><button class="grow" data-act="bkLoad">' + esc(T('load')) + '</button></div>' +
        '<p class="muted small" style="margin-top:16px">' + esc(T('about')) + '</p>', '', ui);
    }
    ACT.useProf = function (id) { S.cur = id; save(); ovClose(); };
    ACT.kidToggle = function (id, el, e) { e.stopPropagation(); S.prof[id].kid = !S.prof[id].kid; save(); ui(); render(); };
    ACT.delProf = function (id, el, e) {
      e.stopPropagation(); if (!confirm(T('delQ').replace('%', S.prof[id].name))) return;
      delete S.prof[id]; if (S.cur === id) S.cur = Object.keys(S.prof)[0] || null; save(); if (!S.cur) ovClose(); else ui();
    };
    ACT.addProf = function () { S.cur = null; ovClose(); };
    ACT.setLang = function (v) { S.lang = v; save(); ui(); render(); };
    ACT.setSound = function (v) { S.sound = v === '1'; save(); ui(); };
    ACT.bkSave = function () {
      var blob = new Blob([JSON.stringify({app: 'mozg', v: 1, saved: Date.now(), data: S})], {type: 'application/json'}), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'megamozg-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    };
    ACT.bkLoad = function () { $('restore').value = ''; $('restore').click(); };
    ui();
  }
  $('restore').onchange = function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (s) {
      var j = JSON.parse(s); if (!j || j.app !== 'mozg' || !j.data || !j.data.prof) throw new Error('bad');
      // добавляет профили из копии; если профиль уже есть, от каждого остаются лучшие результаты
      Object.keys(j.data.prof).forEach(function (id) { S.prof[id] = S.prof[id] ? MZ.mergeProf(S.prof[id], j.data.prof[id]) : j.data.prof[id]; });
      if (!S.cur) S.cur = Object.keys(S.prof)[0];
      save(); toast(T('loaded')); ovClose();
    }).catch(function () { toast(T('badFile')); });
  };

  // ---------- запуск ----------
  if (S.cur && !S.prof[S.cur]) S.cur = Object.keys(S.prof)[0] || null;
  window.__mozg = {S: function () { return S; }, books: function () { return books; }, R: function () { return R; }};
  // библиотеки для PDF, EPUB и DOCX докачиваются заранее, чтобы файлы открывались и без сети
  if (navigator.serviceWorker) navigator.serviceWorker.ready.then(function () { setTimeout(function () { ['fflate.js', 'pdf.min.mjs', 'pdf.worker.min.mjs'].forEach(function (f) { fetch('vendor/' + f).catch(function () {}); }); }, 3000); });
  loadBooks().then(render);
  render();
})();
