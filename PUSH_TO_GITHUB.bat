@echo off
setlocal
cd /d "%~dp0"
echo.
echo ============================================
echo  WinterAura - Upload Website to GitHub
echo ============================================
echo.
where git >nul 2>&1
if errorlevel 1 (
  echo ERROR: Git is not installed. Install Git for Windows from https://git-scm.com/downloads/win
  pause
  exit /b 1
)
if not exist ".git" (
  git init
  if errorlevel 1 goto :fail
)
git add -A
if errorlevel 1 goto :fail
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "Upload complete WinterAura clothing website"
  if errorlevel 1 (
    echo.
    echo ERROR: Commit failed. Configure your Git name/email if asked.
    echo   git config --global user.name "Your Name"
    echo   git config --global user.email "your-email@example.com"
    goto :fail
  )
)
git branch -M main
if errorlevel 1 goto :fail
git remote get-url origin >nul 2>&1
if errorlevel 1 (
  git remote add origin https://github.com/anamikajaiswal2424-design/winteraura-mobile-clothing.git
) else (
  git remote set-url origin https://github.com/anamikajaiswal2424-design/winteraura-mobile-clothing.git
)
git push -u origin main
if errorlevel 1 (
  echo.
  echo Upload not completed. Check GitHub login and repository access.
  goto :fail
)
echo.
echo SUCCESS! Your complete website code is on GitHub.
echo Repository: https://github.com/anamikajaiswal2424-design/winteraura-mobile-clothing
pause
exit /b 0
:fail
echo.
echo Upload did not finish. See the error message above.
pause
exit /b 1
