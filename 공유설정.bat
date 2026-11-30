@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js 가 필요해요. https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 실행해 주세요.
  pause
  exit /b
)
echo.
echo  여러 컴퓨터 함께 보기 설정
echo  ==========================
set PCNAME=
rem pcname.txt 에 이름을 적어 두면 묻지 않고 그 이름을 쓴다
if exist "pcname.txt" set /p PCNAME=<"pcname.txt"
if "%PCNAME%"=="" set /p PCNAME= 이 컴퓨터 이름을 적고 Enter (예: 집, 맥북, 학교): 
if "%PCNAME%"=="" set PCNAME=%COMPUTERNAME%
node scripts\share-setup.mjs --name "%PCNAME%"
pause
