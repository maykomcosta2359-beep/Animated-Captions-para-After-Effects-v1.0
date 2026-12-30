Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")

nodeExe = dir & "\tools\node\node.exe"
If Not fso.FileExists(nodeExe) Then
  If fso.FileExists("C:\Program Files\nodejs\node.exe") Then
    nodeExe = "C:\Program Files\nodejs\node.exe"
  Else
    nodeExe = "node.exe"
  End If
End If

cmd = """" & nodeExe & """ """ & dir & "\helper.js"" --serve 3737"
sh.Run cmd, 0, False
