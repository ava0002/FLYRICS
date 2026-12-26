# FLYRICS

FLYRICS displays lyrics in a floating Windows overlay while Apple Music or Spotify plays. Choose a single line or three lines, then adjust the theme, opacity, scale and timing from the gear menu.

[![Download for Windows x64](https://img.shields.io/badge/Download_for_Windows-x64-16754A?style=for-the-badge)](https://github.com/ava0002/FLYRICS/releases/latest/download/FLYRICS-Setup-x64.exe)

Run [FLYRICS-Setup-x64.exe](https://github.com/ava0002/FLYRICS/releases/latest/download/FLYRICS-Setup-x64.exe) to install the app. No Node.js installation is needed. The installer is unsigned, so Windows may show an unknown publisher warning. [Release notes and checksum](https://github.com/ava0002/FLYRICS/releases/latest)

![FLYRICS overlay preview](docs/preview.png)

## Getting started

Start playback in the Windows desktop player. Open the gear menu and choose **Music Source** to switch from Apple Music to Spotify. Windows provides playback information. Lyrics lookup requires internet access and sends track metadata to external lyrics providers. Some songs only have unsynchronized lyrics or no matching lyrics.

Wrapped lyrics scale to fit the overlay. In very small windows the active line takes priority and unusually long text can scroll. The 🎵 indicator appears only for explicitly marked music cues lasting at least two seconds.

## Controls

| Shortcut | Action |
| --- | --- |
| Ctrl + Shift + M | Switch between one and three lines |
| Ctrl + Shift + Up or Down | Change overlay size |
| Ctrl + Shift + Left or Right | Adjust timing by 100 ms |
| Ctrl + Shift + I | Toggle click-through |

Click a displayed line when you hear it to adjust synchronization. Click the tray icon to restore a hidden window. Use **Quit** in the tray menu to exit.

## Existing installations

The installer keeps the original Windows upgrade ID. The renamed app uses a new preferences file. To keep earlier settings, exit the app and copy your previous preferences JSON file to `%APPDATA%\FLYRICS\flyrics-data.json` before the first launch. Create the folder if needed. Back up any existing settings before replacing them.

## Run from source

Install Node.js 22.16 or newer with npm. From the repository folder, run

```powershell
npm ci
npm start
```

## Test and build

```powershell
npm test
npm run test:ui
npm run dist
```

The UI checks require a Windows desktop and use simulated playback. The x64 installer is written to `dist\FLYRICS-Setup-x64.exe`. If the packaging helper reports that Windows cannot create symbolic links, use a build environment with symlink privileges, such as Windows with Developer Mode enabled.
