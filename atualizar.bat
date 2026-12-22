@echo off
rem Baixador de Videos - atualizar com um clique
rem Baixa a versao nova do GitHub para esta pasta (git pull).
rem Depois, no popup da extensao, clique em "Recarregar extensao".
cd /d "%~dp0"
echo Procurando versao nova no GitHub...
git pull --ff-only
if errorlevel 1 (
  echo.
  echo Nao consegui atualizar. Confira a internet e se o Git esta instalado.
  pause
  exit /b 1
)
if not exist icons mkdir icons
powershell -NoProfile -Command "if (-not (Test-Path 'icons\icon16.png')) { [IO.File]::WriteAllBytes('icons\icon16.png',[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAcUlEQVR4nGNkgALR1Bv/GUgAr2drMDIwMDAwkaMZWQ8jOZqRAQsuiVez1FH4Ymk3sapjosT2YWIARiygBx46QA9MDBfgCm1ccli9gE0hydGIzyVEGYBsCD7DUAKRUABicx0TLFeRA17P1mCEayY3OwMAtSwpZOeLQ/gAAAAASUVORK5CYII=')) }; if (-not (Test-Path 'icons\icon48.png')) { [IO.File]::WriteAllBytes('icons\icon48.png',[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAABIklEQVR4nO2a0RHCIAyGA+cKuoJdTIeyi+kKdgh9wmu5NjUkMcTL99STHv4/CRDaJkA4Xu4vrP1XTOOQttpWG3oRXrNmZPFDr8Jr5kZyufAiHmCpNWM3eiAD+Br9QtHsPgLJ4+jPcR8B9wYO0h0+b2e0/XR9iP6f+wiEAWvCgDVhwJowYE0YsCYMWBMGrCEfKffqfS7U8wI5AtIHEm7fTSmkYaK1z+Y5IGmC0xdrEkuY4PbBXoU4AiQGQGQZbREilYJi+4Dm6oQhupF9a0LSrPhOvCfOxYOtLZEaaaZWC9ViteaIajFXRGtOcPVqVHt1Ij2d1q5ECxTTGXuJ3DvTOCT3B5oMgL/K75WimTQHrMoFjE8KeYrCXOt/fexR04sRLDvebAtWrWy92oIAAAAASUVORK5CYII=')) }; if (-not (Test-Path 'icons\icon128.png')) { [IO.File]::WriteAllBytes('icons\icon128.png',[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAADLElEQVR4nO2dUVLbQBAFWy6ukFwhXAwOFS6WXCEcgnykIGBb0lrSemfmvf4GsZpurWxTJU904NvTr7cex1Xn9eVxOvqYhxzQwsdwRBC7DmDxMdgTwqZftPiYbAnhpl+w+BzcEsKp9QctPw+3uGoKwPLz0epsNQDLz0uLu8UALD8/aw5nA7D8Oiy5vBqA5ddjzulFAJZfl2tum98Gmpp8CcBXf33OHXsHEOcjAF/9Onx27R1AnBP46lfk3bl3AHEcgDgOQJzJ939tvAOI4wDEcQDiOABxHIA4DkCch9EL6MGfnz+6HPf78+8uxx2JdwBxHIA4DkAcByCOAxDHAYjjAMRxAOI4AHEcgDgOQBwHII4DEMcBiOMAxHEA4jgAcRyAOA5AHAcgjgMQxwGI4wDEcQDiOABxHIA4DkAcByCOAxDHAYjjAMRxAOI4AHEcgDgOQBwHII4DEMcBiOMAxHEA4jgAcUJ8YUSvJ3tGJ8KTR0PsABEGcW+inHOIACDOQO5BpHMNEwDEGkwvop1jqAAg3oCOJOK5hQsAYg5qL1HPKWQAEHdgW4h8LmEDgNiDayX6OYQOAOIPcIkMaw8fAOQYZFZSBAD5Isiy3jQBQJ6hZlknJAsA4g83+vrOSRcAxB1y1HUtkTIAiDfsaOtpJW0AEGfoUdaxhdQBwPjhj/77e0kfwEiyy4ciAYwQUUE+FAkA7iukinwoFADcR0wl+VAsAOgrqJp8KBgA9BFVUT4UDQCOFVZVPhQOAI4RV1k+FA8A6gvcS/kAYHsECvFIBAC3y1SQD0IBQLtUFfkgFgCsy1WSD4IBwLxkNfkgGgBcylaUD8IBwH/pqvJBPADQlg8OQB4HII4DEGcCGPGgKNUHQ80x4rXI68vj5B1AHAcgjgMQ5wT/7gWjF2Luy7tz7wDifATgXUCHz669A4jzJQDvAvU5d/wwaiHq/4SJwsUtwLtAXa65vfoawBHUY87p7ItAR1CHJZeL7wIcQX7WHK6+DXQEeWlx1/Q5gCPIR6uz5g+CHEEebnG1SWqEbxozl2y5SHdd1Q4hBnt250O2dYcwhiNuy13u6w6iDz1eh/0F9sbahpVUde4AAAAASUVORK5CYII=')) }"
echo.
findstr /C:"\"version\"" manifest.json
echo Pronto. Agora abra o popup da extensao e clique em "Recarregar extensao".
pause
