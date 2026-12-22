package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestFlow(t *testing.T) {
	root := os.Getenv("FU_TEST_DIR")
	if root == "" {
		t.Skip("FU_TEST_DIR не задан")
	}
	arc := filepath.Join(root, "archive")
	src := filepath.Join(root, "source")
	data := t.TempDir()
	a := &App{dataDir: data, marks: map[string]bool{}}
	a.ix = newIndex(data)
	a.settings = Settings{Archive: arc, Rule: "quality"}
	j := &Job{}
	recs, err := walkMedia(a.ix, arc, nil, j)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range recs {
		if strings.Contains(r.Path, ".dtrash") {
			t.Fatal("зашёл в .dtrash")
		}
	}
	if err := prepare(a, j, recs, prepOpts{true, true, true}); err != nil {
		t.Fatal(err)
	}
	for _, r := range recs {
		d, s := r.EffectiveDate(true)
		t.Logf("%-40s %s %-10s %dx%d sharp=%.1f bright=%.0f err=%s", relPath(arc, r.Path), d.Format("2006-01-02 15:04"), s, r.W, r.H, r.Sharp, r.Bright, r.AnErr)
	}
	res := findDupes(arc, recs, ruleCtx{root: arc, prio: map[string]int{"отпуск": 0, "дача": 1}, rule: "quality"})
	show := func(name string, gs []*Group) {
		for _, g := range gs {
			var ps []string
			for _, p := range g.Paths {
				ps = append(ps, relPath(arc, p))
			}
			t.Logf("%s: %v hint=%s", name, ps, relPath(arc, g.Hint))
		}
	}
	show("ТОЧНЫЕ", res.Exact)
	show("ПОХОЖИЕ", res.Similar)
	show("СЕРИИ", res.Series)
	for _, b := range badShots(res, "mid") {
		t.Logf("ПЛОХОЕ: %s %v", relPath(arc, b.Path), b.Reasons)
	}
	marks := autoMarks(res, ruleCtx{root: arc, prio: map[string]int{"отпуск": 0, "дача": 1}, rule: "quality"})
	for p := range marks {
		t.Logf("К УДАЛЕНИЮ: %s", relPath(arc, p))
	}
	if len(res.Exact) != 2 || len(res.Similar) != 1 || len(res.Series) != 1 {
		t.Errorf("ожидалось 2 точных, 1 похожая, 1 серия")
	}
	pl := planSort(arc, "", true, true, recs, renameOpts{Mode: "date"}, 0, false)
	for _, r := range pl.Rows {
		t.Logf("РАСКЛАДКА %-7s %s → %s (%s) %s", r.Status, relPath(arc, r.From), relPath(arc, r.To), r.DateSrc, r.Note)
	}
	srcRecs, _ := walkMedia(a.ix, src, nil, j)
	prepare(a, j, srcRecs, prepOpts{meta: true})
	ap := planAdd(a, j, src, arc, true, srcRecs, recs, renameOpts{Mode: "date"}, 0)
	for _, r := range ap.Rows {
		t.Logf("ДОБАВИТЬ %-7s %s → %s %s", r.Status, relPath(src, r.From), relPath(arc, r.To), r.Note)
	}
}
