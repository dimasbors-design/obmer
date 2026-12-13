// Демонстрационные сведения для вкладки «Безопасность» (PICI_DEMO): чтобы показать и проверить
// экран без Windows. Настоящих вредоносных файлов здесь нет — только выдуманные названия.
package main

import (
	"strings"
	"time"
)

func secDemoRaw(admin bool) string {
	d := func(days int) string { return time.Now().AddDate(0, 0, -days).Format("2006-01-02 15:04") }
	s := secDemoJSON
	for k, v := range map[string]string{"{D2}": d(2), "{D5}": d(5), "{D9}": d(9), "{D40}": d(40), "{D200}": d(200), "{D900}": d(900), "{NOW}": d(0)} {
		s = strings.ReplaceAll(s, k, v)
	}
	if admin {
		s = strings.Replace(s, `"admin":false`, `"admin":true`, 1)
		s = strings.Replace(s, `"exPath":[],"exProc":[],"exExt":[],"exHidden":true`, `"exPath":["C:\\Users\\Dima\\AppData\\Local\\Temp","D:\\Games\\Steam"],"exProc":[],"exExt":[".exe"],"exHidden":false`, 1)
	}
	return s
}

const secDemoJSON = `{"part":"all","admin":false,"time":"{NOW}","os":"Microsoft Windows 10 Pro","build":"19045","user":"Dima",
"def":{"ok":true,"am":true,"av":true,"rtp":true,"tamper":false,"mode":"Normal","sigAge":1,"sigVer":"1.421.812.0","quick":"{D2}","full":"",
 "pua":0,"cfa":0,"netp":0,"maps":2,"exPath":[],"exProc":[],"exExt":[],"exHidden":true,"polOff":false,"polRtOff":false},
"otherAV":[],
"threats":[{"id":"2147519003","name":"Virus:DOS/EICAR_Test_File","sev":5,"time":"{D2}","status":3,"ok":true,"res":["file:_C:\\Users\\Dima\\Downloads\\eicar.com"],"proc":""},
 {"id":"2147685180","name":"HackTool:Win32/AutoKMS","sev":4,"time":"{D40}","status":103,"ok":false,"res":["file:_C:\\Windows\\AutoKMS\\AutoKMS.exe"],"proc":""}],
"auto":[
 {"src":"run","loc":"Реестр HKCU\\Run","key":"HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run","name":"WinUpdateHelper","cmd":"C:\\Users\\Dima\\AppData\\Local\\Temp\\wuhelper.exe /silent","file":{"path":"C:\\Users\\Dima\\AppData\\Local\\Temp\\wuhelper.exe","exists":true,"sig":"NotSigned","signer":"","ctime":"{D5}","mtime":"{D5}"},"target":null,"date":"","off":false,"extra":""},
 {"src":"run","loc":"Реестр HKCU\\Run","key":"HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run","name":"Discord","cmd":"\"C:\\Users\\Dima\\AppData\\Local\\Discord\\Update.exe\" --processStart Discord.exe","file":{"path":"C:\\Users\\Dima\\AppData\\Local\\Discord\\Update.exe","exists":true,"sig":"Valid","signer":"Discord Inc.","ctime":"{D200}","mtime":"{D40}"},"target":null,"date":"","off":false,"extra":""},
 {"src":"run","loc":"Реестр HKLM\\Run","key":"HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run","name":"SecurityHealth","cmd":"%windir%\\system32\\SecurityHealthSystray.exe","file":{"path":"C:\\Windows\\system32\\SecurityHealthSystray.exe","exists":true,"sig":"Valid","signer":"Microsoft Windows","ctime":"{D900}","mtime":"{D200}"},"target":null,"date":"","off":false,"extra":""},
 {"src":"run","loc":"Реестр HKLM\\Run","key":"HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run","name":"OldPrinterTool","cmd":"\"C:\\Program Files\\OldPrinter\\tray.exe\"","file":{"path":"C:\\Program Files\\OldPrinter\\tray.exe","exists":false,"sig":"","signer":"","ctime":"","mtime":""},"target":null,"date":"","off":false,"extra":""},
 {"src":"task","loc":"Планировщик заданий","key":"\\","name":"SysCheck","cmd":"\"powershell.exe\" -w hidden -enc SQBFAFgA","file":{"path":"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe","exists":true,"sig":"Valid","signer":"Microsoft Windows","ctime":"{D900}","mtime":"{D900}"},"target":null,"date":"{D9}","off":false,"extra":"DESKTOP\\Dima"},
 {"src":"task","loc":"Планировщик заданий","key":"\\","name":"GoogleUpdateTaskMachineCore","cmd":"\"C:\\Program Files (x86)\\Google\\Update\\GoogleUpdate.exe\" /c","file":{"path":"C:\\Program Files (x86)\\Google\\Update\\GoogleUpdate.exe","exists":true,"sig":"Valid","signer":"Google LLC","ctime":"{D900}","mtime":"{D40}"},"target":null,"date":"{D900}","off":false,"extra":"Google"},
 {"src":"startup","loc":"Папка «Автозагрузка»","key":"C:\\Users\\Dima\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\helper.lnk","name":"helper.lnk","cmd":"\"C:\\Windows\\System32\\wscript.exe\" \"C:\\Users\\Public\\upd.vbs\"","file":{"path":"C:\\Windows\\System32\\wscript.exe","exists":true,"sig":"Valid","signer":"Microsoft Windows","ctime":"{D900}","mtime":"{D900}"},"target":{"path":"C:\\Users\\Public\\upd.vbs","exists":true,"sig":"NotSigned","signer":"","ctime":"{D9}","mtime":"{D9}"},"date":"{D9}","off":false,"extra":""},
 {"src":"svc","loc":"Служба Windows","key":"NvContainerLocalSystem","name":"NVIDIA LocalSystem Container","cmd":"\"C:\\Program Files\\NVIDIA Corporation\\NvContainer\\nvcontainer.exe\" -s","file":{"path":"C:\\Program Files\\NVIDIA Corporation\\NvContainer\\nvcontainer.exe","exists":true,"sig":"Valid","signer":"NVIDIA Corporation","ctime":"{D200}","mtime":"{D200}"},"target":null,"date":"","off":false,"extra":"Running"},
 {"src":"svc","loc":"Служба Windows","key":"FreeVpnSvc","name":"Free VPN Service","cmd":"C:\\Program Files\\FreeVPN\\vpnsvc.exe","file":{"path":"C:\\Program Files\\FreeVPN\\vpnsvc.exe","exists":true,"sig":"NotSigned","signer":"","ctime":"{D200}","mtime":"{D200}"},"target":null,"date":"","off":false,"extra":"Running"}],
"winlogon":{"shell":"explorer.exe","userinit":"C:\\Windows\\system32\\userinit.exe,","userShell":""},
"ifeo":[{"exe":"taskmgr.exe","debugger":"C:\\Tools\\procexp64.exe"}],"appinit":"","appinitOn":0,
"procs":[
 {"pid":4120,"name":"chrome","path":"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe","cpu":1.2,"gpu":2,"mb":310,"file":{"path":"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe","exists":true,"sig":"Valid","signer":"Google LLC","ctime":"{D40}","mtime":"{D40}"}},
 {"pid":7733,"name":"svchost","path":"C:\\Users\\Dima\\AppData\\Roaming\\svchost.exe","cpu":46.0,"gpu":0,"mb":88,"file":{"path":"C:\\Users\\Dima\\AppData\\Roaming\\svchost.exe","exists":true,"sig":"NotSigned","signer":"","ctime":"{D5}","mtime":"{D5}"}},
 {"pid":900,"name":"svchost","path":"C:\\Windows\\System32\\svchost.exe","cpu":0.1,"gpu":0,"mb":20,"file":{"path":"C:\\Windows\\System32\\svchost.exe","exists":true,"sig":"Valid","signer":"Microsoft Windows Publisher","ctime":"{D900}","mtime":"{D900}"}},
 {"pid":5512,"name":"wuhelper","path":"C:\\Users\\Dima\\AppData\\Local\\Temp\\wuhelper.exe","cpu":0.3,"gpu":0,"mb":14,"file":{"path":"C:\\Users\\Dima\\AppData\\Local\\Temp\\wuhelper.exe","exists":true,"sig":"NotSigned","signer":"","ctime":"{D5}","mtime":"{D5}"}},
 {"pid":6100,"name":"OldGame","path":"D:\\Games\\OldGame\\OldGame.exe","cpu":0.0,"gpu":0,"mb":120,"file":{"path":"D:\\Games\\OldGame\\OldGame.exe","exists":true,"sig":"NotSigned","signer":"","ctime":"{D900}","mtime":"{D900}"}},
 {"pid":3020,"name":"explorer","path":"C:\\Windows\\explorer.exe","cpu":0.2,"gpu":0,"mb":95,"file":{"path":"C:\\Windows\\explorer.exe","exists":true,"sig":"Valid","signer":"Microsoft Windows","ctime":"{D900}","mtime":"{D200}"}},
 {"pid":2210,"name":"AnyDesk","path":"C:\\Program Files (x86)\\AnyDesk\\AnyDesk.exe","cpu":0.0,"gpu":0,"mb":30,"file":{"path":"C:\\Program Files (x86)\\AnyDesk\\AnyDesk.exe","exists":true,"sig":"Valid","signer":"AnyDesk Software GmbH","ctime":"{D9}","mtime":"{D9}"}}],
"idle":420,"gpu":3,"cores":4,
"conns":[{"pid":4120,"ra":"142.250.74.110","rp":443,"lp":50112},{"pid":4120,"ra":"151.101.1.69","rp":443,"lp":50113},{"pid":7733,"ra":"45.9.148.21","rp":14444,"lp":50200},{"pid":6100,"ra":"185.60.112.157","rp":8080,"lp":50300},{"pid":2210,"ra":"57.128.101.9","rp":443,"lp":50400},{"pid":900,"ra":"192.168.1.1","rp":53,"lp":50001}],
"hosts":["127.0.0.1 localhost","93.184.216.34 privat24.ua","0.0.0.0 telemetry.microsoft.com"],
"proxy":{"on":0,"server":"","pac":""},
"dns":[{"idx":12,"name":"Ethernet","servers":["185.228.168.9","8.8.8.8"],"static":"185.228.168.9,8.8.8.8"}],
"users":[{"name":"Dima","on":true,"admin":true,"pwdSet":"{D900}","last":"{NOW}","rid":"1001","me":true,"created":"{D900}","hidden":false},
 {"name":"support","on":true,"admin":true,"pwdSet":"{D9}","last":"","rid":"1004","me":false,"created":"","hidden":true},
 {"name":"Администратор","on":false,"admin":true,"pwdSet":"","last":"","rid":"500","me":false,"created":"","hidden":false}],
"rdp":true,"ra":true,"uac":1,"uacPrompt":5,
"fw":[{"name":"Domain","on":true},{"name":"Private","on":true},{"name":"Public","on":true}],
"smart":"Warn","wuLast":"{D9}","wuOff":false,
"remote":[{"name":"AnyDesk","where":"inst","svc":"","extra":""},{"name":"AnyDesk Service","where":"svc","svc":"AnyDesk","extra":"Auto/Running"},{"name":"AnyDesk","where":"proc","svc":"","extra":"C:\\Program Files (x86)\\AnyDesk\\AnyDesk.exe"}],
"ext":[{"br":"Chrome","prof":"Default","id":"cjpalhdlnbpafiamejdnhcphjbkeiagm","name":"uBlock Origin","ver":"1.58.0","date":"{D900}","perms":["<all_urls>","storage","webRequest"]},
 {"br":"Chrome","prof":"Default","id":"abcdefghijklmnopabcdefghijklmnop","name":"Super Search Helper","ver":"1.0.2","date":"{D5}","perms":["<all_urls>","cookies","proxy","tabs"]},
 {"br":"Edge","prof":"Default","id":"ghbmnnjooekpmoecnnnilnnbdlolhkhi","name":"Google Docs Offline","ver":"1.80.0","date":"{D200}","perms":["storage"]}]}`
