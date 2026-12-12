Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\Maxim\Desktop\фокусы\инструменты\агентное месиво"
WshShell.Run "cmd /c start_swarm.bat", 0, False
