package main

import (
	"testing"
	"unicode/utf16"
)

const testInf = `; Copyright
[Version]
Signature   = "$Windows NT$"
Class=Display ; вид
ClassGuid   = {4D36E968-E325-11CE-BFC1-08002BE10318}
Provider    = %NVIDIA%
DriverVer   = 12/09/2026, 32.0.15.9186
CatalogFile = NV_DISP.CAT

[Manufacturer]
%NVIDIA_A% = NVIDIA_Devices,NTamd64.10.0...14393,NTamd64.10.0...17098

[NVIDIA_Devices.NTamd64.10.0...17098]
%NVIDIA_DEV.1C03%  =  Section001, PCI\VEN_10DE&DEV_1C03

[Strings]
NVIDIA = "NVIDIA"
NVIDIA_A = "NVIDIA; Corporation"
NVIDIA_DEV.1C03 = "NVIDIA GeForce GTX 1060 6GB"
`

func TestReadInf(t *testing.T) {
	u := utf16.Encode([]rune(testInf))
	wide := []byte{0xFF, 0xFE}
	for _, c := range u {
		wide = append(wide, byte(c), byte(c>>8))
	}
	for name, b := range map[string][]byte{"обычный": []byte(testInf), "UTF-16": wide} {
		d, ok := readInf(b)
		if !ok || d.Prov != "NVIDIA" || d.Ver != "32.0.15.9186" || d.Date != "2026-12-09" || d.Class != "видеокарта" || d.Dev != "NVIDIA GeForce GTX 1060 6GB" {
			t.Fatalf("%s: %v %+v", name, ok, d)
		}
	}
	if _, ok := readInf([]byte("[Version]\nClass=Net\n")); ok {
		t.Fatal("без даты и версии сравнивать нечего")
	}
}

func TestOldDriversOnlyReplaced(t *testing.T) {
	mk := func(oem, inf, cls, ver, date string, use, live bool, ext string) oldDrv {
		return oldDrv{Oem: oem, Inf: inf, Prov: "П", cls: cls, Ver: ver, Date: date, inUse: use, live: live, ext: ext, Size: 1}
	}
	want := map[string]string{
		"oem1": "used", "oem2": "old", // обычная замена
		"oem3": "used", "oem4": "spare", // новее рабочего (драйвер откатили): не трогаем
		"oem5": "spare",              // устройства нет, но и замены нет
		"oem6": "off", "oem7": "old", // устройство не подключено, прежний драйвер лишний
		"oem8": "used", "oem9": "old", "oem10": "used", // дополнения: старее того же самого — лишнее, другое дополнение — нет
		"oem11": "used", "oem12": "used", // один .inf у двух работающих устройств
		"oem13": "spare", "oem14": "old", // без устройства, две версии: старшая остаётся
		"oem15": "spare", "oem16": "spare", // прошивки не трогаем
	}
	got := classifyDrv([]oldDrv{
		mk("oem2", "a.inf", "net", "1.9.0.0", "2025-01-01", false, false, ""), mk("oem1", "a.inf", "net", "1.10.0.0", "2025-01-01", true, true, ""),
		mk("oem3", "b.inf", "net", "1.0", "2024-01-01", true, true, ""), mk("oem4", "b.inf", "net", "2.0", "2025-01-01", false, false, ""),
		mk("oem5", "c.inf", "usb", "1.0", "2020-01-01", false, false, ""),
		mk("oem6", "d.inf", "printer", "2.0", "2023-01-01", true, false, ""), mk("oem7", "D.INF", "printer", "1.0", "2022-01-01", false, false, ""),
		mk("oem8", "e.inf", "Extension", "2.0", "2025-01-01", false, false, "{1}"), mk("oem9", "e.inf", "Extension", "1.0", "2024-01-01", false, false, "{1}"), mk("oem10", "e.inf", "Extension", "1.0", "2023-01-01", false, false, "{2}"),
		mk("oem11", "f.inf", "media", "2.0", "2025-01-01", true, true, ""), mk("oem12", "f.inf", "media", "1.0", "2024-01-01", true, true, ""),
		mk("oem13", "g.inf", "usb", "2.0", "2024-01-01", false, false, ""), mk("oem14", "g.inf", "usb", "1.0", "2023-01-01", false, false, ""),
		mk("oem15", "h.inf", "Firmware", "2.0", "2024-01-01", false, false, ""), mk("oem16", "h.inf", "Firmware", "1.0", "2023-01-01", false, false, ""),
	})
	for _, d := range got {
		if d.State != want[d.Oem] {
			t.Errorf("%s: %s, а должно быть %s", d.Oem, d.State, want[d.Oem])
		}
	}
	if len(got) != len(want) {
		t.Fatalf("%d", len(got))
	}
}
