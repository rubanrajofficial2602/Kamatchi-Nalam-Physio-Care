@echo off
title Kamatchi Nalam - Create Desktop Shortcuts
echo Creating Desktop shortcuts for Kamatchi Nalam Physio Care...
echo (No installation or admin rights needed.)
echo.

set "BASE_URL=https://ais-pre-zugmn6eryfxvk7lig4ccmf-625694377939.asia-east1.run.app"
set "DESKTOP_DIR=%USERPROFILE%\Desktop"

if exist "%DESKTOP_DIR%" (
  (
    echo [InternetShortcut]
    echo URL=%BASE_URL%/clinic
  ) > "%DESKTOP_DIR%\Kamatchi Nalam - Clinic Desk.url"

  (
    echo [InternetShortcut]
    echo URL=%BASE_URL%/admin
  ) > "%DESKTOP_DIR%\Kamatchi Nalam - Admin Portal.url"

  (
    echo [InternetShortcut]
    echo URL=%BASE_URL%/super-admin
  ) > "%DESKTOP_DIR%\Kamatchi Nalam - Super Admin.url"

  (
    echo [InternetShortcut]
    echo URL=%BASE_URL%/
  ) > "%DESKTOP_DIR%\Kamatchi Nalam - Website.url"

  echo Done! 4 shortcuts were added to your Desktop:
  echo  - Kamatchi Nalam - Clinic Desk
  echo  - Kamatchi Nalam - Admin Portal
  echo  - Kamatchi Nalam - Super Admin
  echo  - Kamatchi Nalam - Website
) else (
  echo Could not find Desktop folder: %DESKTOP_DIR%
)

echo.
pause
