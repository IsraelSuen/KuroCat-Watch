Target amd64-unicode
Unicode True
!include "MUI2.nsh"
!include "LogicLib.nsh"
Name "KuroCat 盯盘版"
OutFile "${OUTDIR}/KuroCat-Watch-Setup-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\KuroCatWatch"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "KuroCat Watch  ·  基于 KuroCat 5.2.2 的非官方修改版"
VIProductVersion "1.1.4.0"
VIAddVersionKey "ProductName" "KuroCat Watch"
VIAddVersionKey "FileVersion" "1.1.4.0"
VIAddVersionKey "ProductVersion" "1.1.4"
VIAddVersionKey "FileDescription" "KuroCat Watch · Windows x64"
VIAddVersionKey "LegalCopyright" "KuroCat Contributors (MIT) · Unofficial fork"
!define MUI_ICON "../src-tauri/icons/icon.ico"
!define MUI_UNICON "../src-tauri/icons/icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "安装 KuroCat 盯盘版"
!define MUI_WELCOMEPAGE_TEXT "桌面奶牛猫、自选行情提醒和分时 / 日 K 图表。请先退出正在运行的 KuroCat。$\r$\n$\r$\n程序将安装到当前用户目录，并创建桌面和开始菜单快捷方式。首次启动后，右键小猫 → 股票 → 开启监控。$\r$\n$\r$\n需要 Windows 10 或 11（x64）和 Microsoft Edge WebView2 运行时。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\KuroCat-Watch.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动 KuroCat 盯盘版"
!define MUI_FINISHPAGE_SHOWREADME "$INSTDIR\ReadMe.txt"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "查看使用说明"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!define ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\KuroCatWatch"
!define WVKEY "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Function .onInit
  SetRegView 32
  ReadRegStr $0 HKLM "${WVKEY}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "${WVKEY}" "pv"
    ${If} $0 == ""
    ${OrIf} $0 == "0.0.0.0"
      MessageBox MB_YESNO|MB_ICONINFORMATION "未检测到 WebView2 运行时。启动小猫前需要安装。现在打开微软官方下载页吗？" /SD IDNO IDNO skip
      ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/#download-section"
      skip:
    ${EndIf}
  ${EndIf}
  SetRegView 64
FunctionEnd

Section "KuroCat Watch"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "${PAYLOAD}/KuroCat-Watch.exe"
  File "${PAYLOAD}/WebView2Loader.dll"
  File "${PAYLOAD}/ReadMe.txt"
  File "${PAYLOAD}/LICENSE.txt"
  File "${PAYLOAD}/ThirdPartyNotices.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\KuroCat 盯盘版.lnk" "$INSTDIR\KuroCat-Watch.exe"
  CreateShortcut "$SMPROGRAMS\KuroCat 盯盘版.lnk" "$INSTDIR\KuroCat-Watch.exe"
  WriteRegStr HKCU "${ARP}" "DisplayName" "KuroCat 盯盘版"
  WriteRegStr HKCU "${ARP}" "DisplayVersion" "1.1.4"
  WriteRegStr HKCU "${ARP}" "DisplayIcon" "$INSTDIR\KuroCat-Watch.exe"
  WriteRegStr HKCU "${ARP}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${ARP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${ARP}" "NoModify" 1
  WriteRegDWORD HKCU "${ARP}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetRegView 64
  SetShellVarContext current
  Delete "$INSTDIR\KuroCat-Watch.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\ReadMe.txt"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\ThirdPartyNotices.txt"
  Delete "$DESKTOP\KuroCat 盯盘版.lnk"
  Delete "$SMPROGRAMS\KuroCat 盯盘版.lnk"
  DeleteRegKey HKCU "${ARP}"
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "KuroCatWatch"
  ${If} $0 == '"$INSTDIR\KuroCat-Watch.exe"'
  ${OrIf} $0 == "$INSTDIR\KuroCat-Watch.exe"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "KuroCatWatch"
  ${EndIf}
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
