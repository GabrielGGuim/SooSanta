# 🎄 Soo's Christmas Gift

A cozy little 3D Christmas world made with Three.js + GSAP, mobile-first.

Soo wakes up in a Christmas bedroom on December 24th, walks around with on-screen controls (or arrow keys / WASD), opens the door to the living room, finds the big Christmas tree and her special red gift (`TO: SOO ❤️`). She taps the gift 4 times — shake → ribbon loosens → golden sparkles → lid opens in a golden glow — and the video appears in a windowed player (not fullscreen) with sound.

## Run it

```bash
npm install
npm run build      # builds into ./dist (includes the video)
npm start          # serves ./dist on http://localhost:4173 with video Range support
```

Open `http://localhost:4173` on your computer, or open the printed LAN URL (`http://<your-ip>:4173`) on your phone (same Wi-Fi).

For development: `npm run dev` (Vite dev server).

## Controls
- **Mobile:** on-screen D-pad (bottom-left), action button appears near the door.
- **Desktop:** Arrow keys / WASD to walk, `E` to open the door, `Space` / `Enter` or click to tap the gift, `Esc` to leave the video.
- Sound toggle in top-right (gentle music-box ambience + SFX are synthesized in the browser — no audio files needed).

## Gift video
The video played inside the gift is `public/soo-video.mp4` (copied from `Movies/Soo.mp4`). To swap it, replace `public/soo-video.mp4` with another MP4 and rebuild (or replace `dist/soo-video.mp4`). The `<video>` element is configured with `playsinline` + native controls; sound starts on the 4th tap (user gesture).

## Files
- `index.html` — UI layers (date intro, dialogue, gift modal, focus HUD, video overlay)
- `src/style.css` — mobile-first styling
- `src/main.js` — game state machine, controls, camera, collision, gift interaction, video
- `src/rooms.js` — procedural bedroom & living room (bedroom, window+snow, bed, fairy lights, tree, presents, fireplace, special gift)
- `src/character.js` — procedural stylized Soo (hair, bucket hat, white scarf, sweater, tattoo, blink & walk animation, sleeping pose)
- `src/audio.js` — WebAudio synth SFX + ambient melody
- `src/utils.js` — procedural textures (wood, plaid, rug, night window, label `TO: SOO ❤️`, glows)
