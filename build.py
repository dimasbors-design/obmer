# Сборка страницы «Обмера»: src/page.html + src/core.js + src/app.js -> site/index.html
# и словарь голоса без интернета: слова из каталога работ -> site/vendor/obmer-words-1.js
import json, re
s = open('src/page.html', encoding='utf8').read()
for k, f in [('CORE', 'core.js'), ('APP', 'app.js')]:
    s = s.replace('/*' + k + '*/', open('src/' + f, encoding='utf8').read())
open('site/index.html', 'w', encoding='utf8').write(s)

cat = open('src/catalog.js', encoding='utf8').read()
rows = json.loads(cat[cat.index('['):cat.rindex(']') + 1])
words = set()
for r in rows:
    for w in re.split('[^а-яё]+', r[3].lower()):
        if len(w) > 1:
            words.add(w)
            words.add(w.replace('ё', 'е'))
open('site/vendor/obmer-words-1.js', 'w', encoding='utf8').write('window.OBMER_WORDS=' + json.dumps(' '.join(sorted(words)), ensure_ascii=False) + ';\n')
