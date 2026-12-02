# Neon RPS — Arcade Arena

A responsive Rock Paper Scissors game with manual controls and live webcam hand tracking using MediaPipe Tasks Vision.

## Run locally
1. Extract this folder.
2. Open it in VS Code.
3. Start a local server (recommended: VS Code Live Server), or run `python -m http.server 5500` in this folder.
4. Open `http://localhost:5500`.
5. Click **Start Camera** and allow webcam access.

Camera access generally requires `localhost` or HTTPS. The first load downloads the MediaPipe runtime and hand-landmarker model from their CDNs, so an internet connection is required.

## Files
- `index.html` — page structure
- `style.css` — neon responsive styling
- `script.js` — game logic, camera, MediaPipe hand tracking

## Notes
- Hand classification uses the four non-thumb fingers: closed fist = Rock, three or four extended fingers = Paper, index + middle only = Scissors.
- Lighting, camera angle, and hand position affect detection. Keep your palm facing the camera and your full hand inside the preview.
- The camera is only used locally in the browser for gesture detection; this project does not upload video to a server.
