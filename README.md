# FLYRICS

FLYRICS displays lyrics in a floating Windows overlay while Apple Music or Spotify plays. Choose a single line or three lines, then adjust the theme, opacity, scale and timing from the gear menu.

[![Download for Windows x64](https://img.shields.io/badge/Download_for_Windows-x64-16754A?style=for-the-badge)](https://github.com/ava0002/FLYRICS/releases/latest/download/FLYRICS-Setup-x64.exe)

Can’t download FLYRICS? [Watch the demo on Google Drive](https://drive.google.com/file/d/10lP9hlfHamaGQHcKo0joGwF1cm8GyKrG/view?usp=sharing).

Run [FLYRICS-Setup-x64.exe](https://github.com/ava0002/FLYRICS/releases/latest/download/FLYRICS-Setup-x64.exe) to install the app. No Node.js installation is needed. The installer is unsigned, so Windows may show an unknown publisher warning. [Release notes and checksum](https://github.com/ava0002/FLYRICS/releases/latest)

![FLYRICS overlay preview](docs/preview.png)

## Getting started

Start playback in the Windows desktop player. Open the gear menu and choose **Music Source** to switch from Apple Music to Spotify. Windows provides playback information. Lyrics lookup requires internet access and sends track metadata to external lyrics providers. Some songs only have unsynchronized lyrics or no matching lyrics.

Wrapped lyrics scale to fit the overlay. In very small windows the active line takes priority and unusually long text can scroll. The 🎵 indicator appears only for explicitly marked music cues lasting at least two seconds.

## Automatic lyric timing

FLYRICS follows the selected Windows player's timeline, schedules changes between player reports and rechecks after pauses and seeks. A timed line starts at its first word when that timestamp is available. Recording selection uses the title, artist, album and duration to reduce matches to different edits.

No calibration is needed. Legacy global timing offsets are ignored. Optional corrections in **Timing · Automatic** apply to the current track only. An incorrect source timestamp or delayed audio output can still cause audible misalignment. Plain lyrics remain scrollable when no reliable timed version is found.

## Updates

Install v2.1.2 or newer manually once. The Windows app checks GitHub Releases at startup and every six hours while running. You can also right-click the FLYRICS tray icon and choose **Check for Updates**. If offline, playback controls keep working and you can retry later.

Starting with v2.1.4, open the gear menu when an update is available. **Download Update** appears at the top, shows progress and changes to **Install & Restart** after verification. When you are up to date, the button stays hidden.

In the tray, choose **What's New** to see release notes or **Download Update** to download in the background. The tray menu shows progress. Once the installer passes its checksum check, choose **Install & Restart** or **Remind Me Later**. Reminders run after six hours while the app stays open. Quitting normally does not install updates. The installer uses the existing preferences folder.

Update checks contact GitHub without sending track information. Installers are unsigned. The SHA-512 check compares a download with GitHub's release metadata and does not authenticate a Windows publisher.

## Controls

| Shortcut | Action |
| --- | --- |
| Ctrl + Shift + M | Switch between one and three lines |
| Ctrl + Shift + Up or Down | Change overlay size |
| Ctrl + Shift + I | Toggle click-through |

Click the tray icon to restore a hidden window. Use **Quit** in the tray menu to exit.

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
npm run test:timing
npm run dist
```

The UI checks require a Windows desktop and use simulated playback. The x64 installer is written to `dist\FLYRICS-Setup-x64.exe`. If the packaging helper reports that Windows cannot create symbolic links, use a build environment with symlink privileges, such as Windows with Developer Mode enabled.

## Publishing a Windows update

Maintainers should commit the new stable version in both package files and push a matching version tag. For example, from a clean main branch after committing the code changes, run

```powershell
npm version patch
git push origin main
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
git push origin "v$version"
```

Only a version tag triggers the Windows release workflow. The runner checks the tag against the package version, runs the tests, builds the NSIS installer, verifies its checksum and publishes the installer, blockmap and latest.yml together. A normal branch push does not publish a release. Keep the installer filename stable for the README download link.
