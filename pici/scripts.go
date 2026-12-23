package main

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// Мастерская и Оптимизатор работают с правами администратора, а лежат обычными файлами рядом с программой.
// Поэтому перед запуском сверяем контрольную сумму: файл должен быть точно таким, как при сборке.
// Суммы обновляет тест: PICI_UPDATE_SUMS=1 go test -run TestScriptSums .
//
//go:embed scripts.sha256
var scriptSums string

func scriptSum(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func checkScript(path string) error {
	name := filepath.Base(path)
	folder := filepath.Base(filepath.Dir(path))
	b, err := os.ReadFile(path)
	if err != nil {
		return errors.New("Не найдена папка «" + folder + "» рядом с программой.")
	}
	if !strings.Contains(scriptSums, scriptSum(b)+"  "+name) {
		return errors.New("Файл «" + folder + "\\" + name + "» не такой, каким был в архиве программы: он повреждён, от другой версии или кем-то изменён. С правами администратора я его не запускаю. Распакуйте архив программы заново.")
	}
	return nil
}
