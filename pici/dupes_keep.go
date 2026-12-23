package main

import (
	"os"
)

// lastCopies: отмеченные файлы, у которых пропал «остающийся» файл группы (удалён, переехал, изменился).
// Такой файл может быть последней копией, удалять его нельзя.
// Если человек сам отметил в группе всё до одного — это его решение, группа не проверяется.
func (d *DupeResult) lastCopies(marks map[string]bool) map[string]bool {
	out := map[string]bool{}
	for i, gs := range [][]*Group{d.Exact, d.Similar, d.Series} {
		exact := i == 0
		for _, g := range gs {
			var marked []string
			kept, alive := 0, false
			for _, p := range g.Paths {
				if marks[p] {
					marked = append(marked, p)
					continue
				}
				kept++
				if alive {
					continue
				}
				st, err := os.Stat(p)
				if err != nil || st.IsDir() || st.Size() == 0 {
					continue
				}
				if !exact {
					alive = true
				} else if r := d.Recs[p]; r != nil && st.Size() == r.Size {
					// точная копия обязана остаться точной: тот же размер и та же дата изменения
					same, shifted := sameStamp(st.ModTime().UnixNano(), r.MTime)
					alive = same || shifted
				}
			}
			if len(marked) > 0 && kept > 0 && !alive {
				for _, p := range marked {
					out[p] = true
				}
			}
		}
	}
	return out
}
