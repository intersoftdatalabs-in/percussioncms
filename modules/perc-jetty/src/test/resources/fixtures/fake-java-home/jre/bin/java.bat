@echo off
REM T058 fixture: fake `java` Windows cmd script for FR-013 layer-3 behavioral tests.
REM (Windows behavioral coverage; Linux/macOS use the sibling `java` shell fixture.)
REM
REM Invocation: ...\fake-java-home\jre\bin\java.bat [-version]
REM
REM Emits a synthetic `openjdk version "X.Y.Z"` line on stderr so the
REM resolve-java-home.bat parser path runs end-to-end without a real JDK. The major
REM version is selected via the script's parent directory name suffix
REM (mirrors the sibling `java` shell fixture; product floor is Java 25):
REM
REM   ...\fake-java-home-25\jre\bin\java.bat   -> emits "25.0.0" (success: minimum)
REM   ...\fake-java-home-26\jre\bin\java.bat   -> emits "26.0.0" (success: 25+)
REM   ...\fake-java-home-8\jre\bin\java.bat    -> emits "8.0.0" (rejected: below min)
REM   ...\fake-java-home-17\jre\bin\java.bat   -> emits "17.0.0" (rejected: below min)
REM   ...\fake-java-home-21\jre\bin\java.bat   -> emits "21.0.0" (rejected: below min)
REM   ...\fake-java-home-22\jre\bin\java.bat   -> emits "22.0.0" (rejected: below min)
REM
REM No suffix defaults to the product minimum (25).
REM
REM Exit code is always 0 so the parser path is exercised. The resolver runs
REM `java -version` and captures stderr; this script writes only to stderr
REM to mimic real-Java behavior.

setlocal EnableDelayedExpansion

REM Resolve the major version from the parent directory's basename: e.g.
REM C:\Temp\foo-25\jre\bin\java.bat -> 25. Defaults to the product minimum.
set "PARENT_DIR=%~dp0"
for %%I in ("%PARENT_DIR%") do set "PARENT_DIR=%%~dpI"
for %%I in ("%PARENT_DIR:~0,-5%") do set "GRANDPARENT_DIR=%%~fI"

set "MAJOR=25"
echo %GRANDPARENT_DIR% | findstr /R /C:"-8$" >nul
if %ERRORLEVEL% EQU 0 set "MAJOR=8"
echo %GRANDPARENT_DIR% | findstr /R /C:"-17$" >nul
if %ERRORLEVEL% EQU 0 set "MAJOR=17"
echo %GRANDPARENT_DIR% | findstr /R /C:"-21$" >nul
if %ERRORLEVEL% EQU 0 set "MAJOR=21"
echo %GRANDPARENT_DIR% | findstr /R /C:"-22$" >nul
if %ERRORLEVEL% EQU 0 set "MAJOR=22"
echo %GRANDPARENT_DIR% | findstr /R /C:"-25$" >nul
if %ERRORLEVEL% EQU 0 set "MAJOR=25"
echo %GRANDPARENT_DIR% | findstr /R /C:"-26$" >nul
if %ERRORLEVEL% EQU 0 set "MAJOR=26"

if "%MAJOR%"=="8"  echo openjdk version "8.0.0" 2026-01-01  1>&2
if "%MAJOR%"=="17" echo openjdk version "17.0.0" 2026-01-01 1>&2
if "%MAJOR%"=="21" echo openjdk version "21.0.0" 2026-01-01 1>&2
if "%MAJOR%"=="22" echo openjdk version "22.0.0" 2026-01-01 1>&2
if "%MAJOR%"=="25" echo openjdk version "25.0.0" 2026-01-01 1>&2
if "%MAJOR%"=="26" echo openjdk version "26.0.0" 2026-01-01 1>&2

exit /b 0