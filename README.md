<h1 align="center">
  <img src="https://raw.githubusercontent.com/Sablinova/SabYTDL/main/.github/heading.png" height="128px" alt="SabYTDL"/><br>
  <img src="https://github.com/Sablinova/SabYTDL/actions/workflows/test-win.yml/badge.svg" alt="Windows build"/>
  <img src="https://github.com/Sablinova/SabYTDL/actions/workflows/test-mac.yml/badge.svg" alt="macOS build"/>
  <img src="https://github.com/Sablinova/SabYTDL/actions/workflows/test-linux.yml/badge.svg" alt="Linux build"/>
</h1>

<p align="center">
  <img src="https://raw.githubusercontent.com/Sablinova/SabYTDL/main/.github/banner-rounded.png" alt="SabYTDL — Sabby Media Suite" width="100%"/>
</p>

## What is SabYTDL?

**SabYTDL** (Sabby Media Suite) is a cross-platform desktop frontend for **yt-dlp** and **FFmpeg**, built with [Electron](https://www.electronjs.org/). Download, convert, trim, and tag video and audio from YouTube, Twitch, SoundCloud, Spotify, and hundreds of other sites in one interface.

## Highlights

- **Fast startup:** Uses the `ytdlp-pybridge` Python bridge for quicker info fetching and downloads.
- **Cross-platform:** Built with Electron for Windows, macOS, and Linux.
- **Download + convert in one place:** Grab best video/audio, pick exact formats, trim clips, apply custom FFmpeg presets, and embed tags and cover art.

## Installation

Download the latest installer or portable build from the [Releases page](https://github.com/Sablinova/SabYTDL/releases).

## Building / Running from Source

1. Install [Node.js](https://nodejs.org/en) (with npm).
2. Clone this repository and install dependencies:
   ```bash
   git clone https://github.com/Sablinova/SabYTDL.git
   cd SabYTDL
   npm install
   ```
3. Run locally:
   ```bash
   npm start
   ```
4. Build distributables (output in `dist/`):
   ```bash
   npm run dist
   ```

## License

Licensed under the **GNU General Public License v3.0** — see [LICENSE](LICENSE) and [NOTICE](NOTICE).

## Disclaimer

By using SabYTDL, you assume all responsibility for how you use it, including compliance with applicable laws and platform terms.
