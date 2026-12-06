@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Zhijian Compass - One Click Start
cd /d "%~dp0"
if errorlevel 1 goto folder_error
if not exist "%~dp0start.mjs" goto entry_error
set "SEARCH_NODE="
if exist "%ProgramFiles%\nodejs\node.exe" set "SEARCH_NODE=%ProgramFiles%\nodejs\node.exe"
if not defined SEARCH_NODE for /f "delims=" %%N in ('where.exe node.exe 2^>nul') do if not defined SEARCH_NODE set "SEARCH_NODE=%%N"
if not defined SEARCH_NODE goto node_error
set "ZHIJIAN_OPEN_BROWSER=1"
echo Project folder: "%~dp0"
echo Starting local service and browser.
echo Keep this window open while using the site.
echo.
"%SEARCH_NODE%" "%~dp0start.mjs"
set "SEARCH_EXIT=%ERRORLEVEL%"
goto finished
:folder_error
echo ERROR: Cannot open the project folder.
set "SEARCH_EXIT=1"
goto finished
:entry_error
echo ERROR: start.mjs is missing beside this launcher.
set "SEARCH_EXIT=1"
goto finished
:node_error
echo ERROR: Node.js was not found.
set "SEARCH_EXIT=1"
:finished
echo.
echo Service stopped. Exit code: %SEARCH_EXIT%
pause
exit /b %SEARCH_EXIT%
