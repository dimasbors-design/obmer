//go:build !windows

package main

// На Linux — выдуманный список для проверки окна.
func listDrivers() ([]oldDrv, error) {
	mb := int64(1 << 20)
	mk := func(n, inf, dev, prov, cls, ver, date string, size int64, use, live bool) oldDrv {
		return oldDrv{Oem: "oem" + n + ".inf", Inf: inf, Dir: `C:\Windows\System32\DriverStore\FileRepository\` + inf + "_amd64_" + n, Dev: dev, Prov: prov, cls: cls, Class: drvClass[cls], Ver: ver, Date: date, Size: size * mb, inUse: use, live: live}
	}
	return []oldDrv{
		mk("41", "nv_dispi.inf", "NVIDIA GeForce GTX 1060 6GB", "NVIDIA", "display", "32.0.15.9186", "2026-12-09", 1229, true, true),
		mk("33", "nv_dispi.inf", "NVIDIA GeForce RTX 5090", "NVIDIA", "display", "32.0.15.8142", "2026-08-14", 1126, false, false),
		mk("21", "nv_dispi.inf", "NVIDIA GeForce RTX 5090", "NVIDIA", "display", "32.0.15.7652", "2026-03-02", 1104, false, false),
		mk("12", "hdxrt.inf", "Realtek High Definition Audio", "Realtek Semiconductor Corp.", "media", "6.0.9732.1", "2026-05-21", 310, true, true),
		mk("5", "hdxrt.inf", "Realtek High Definition Audio", "Realtek Semiconductor Corp.", "media", "6.0.9360.1", "2024-07-11", 298, false, false),
		mk("14", "netwtw10.inf", "Intel(R) Wi-Fi 6 AX200 160MHz", "Intel", "net", "23.60.1.2", "2026-09-30", 44, true, true),
		mk("7", "netwtw10.inf", "Intel(R) Wi-Fi 6 AX200 160MHz", "Intel", "net", "22.250.1.2", "2025-07-18", 41, false, false),
		mk("3", "g3010.inf", "Canon G3010 series", "Canon", "printer", "1.40.2.7", "2023-02-05", 27, true, false),
		mk("2", "ftdibus.inf", "USB Serial Converter", "FTDI", "usb", "2.12.36.4", "2021-07-05", 2, false, false),
		mk("1", "oldcam.inf", "Веб-камера", "Sonix", "image", "5.8.55.1", "2015-01-19", 9, true, true),
	}, nil
}
