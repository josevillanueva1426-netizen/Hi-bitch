# Monkey Mayhem VR

A WebXR game for Meta Quest (and any WebXR browser, plus a desktop mode for testing).
You are a helmeted monkey. Move gorilla-style by pushing off the world with your fists.

## What is in it

- **First person** monkey with hands that follow your controllers. Mouth moves when you talk, eyes pop out when you yell (mic based), blood and anger as you take damage.
- **Maps:** Jungle Valley (forest, two rivers, wooden bridges, houses, loot boxes and guns everywhere), Monkey Arena, Boom Town.
- **Modes:** Free Play and Combat (first to 15 kills, guns drop on death, scoreboard in the lobby).
- **Guns:** pistol, machine gun, shotgun, rocket launcher, grenade launcher, mini nuke. Every gun has a magazine and reserve ammo. Reload with A / X (desktop: R). Ammo boxes refill reserves.
- **Explosives:** grenades, dynamite, explosive barrels. Grab with the grip, throw by letting go.
- **Loot boxes and pickups:** open a loot box (grip near it, or shoot it) for guns, ammo, health and throwables. Guns on the ground swap with the one in your hand.
- **Gun spawner:** hold B (right hand) or Y (left hand) to cycle items.
- **MONKEY NET computer** at spawn: room codes, friends list, color sliders and hex color code, map and mode picker, mic switch, server list.
- **Multiplayer:** room codes (up to 8 players), friend codes with online status and one-tap join, spatial voice chat.

## Run it

```
npm install
npm start          # http://localhost:3000
```

WebXR and microphone access need HTTPS on a real headset. Locally you can use the desktop mode, or tunnel the port with HTTPS.
Put the project on any Node host (Render, Fly.io, Railway, a VPS behind Caddy...). Players then open the HTTPS address in the Quest Browser.

More servers: deploy `server.js` again somewhere else and add it to `public/config.js`. The computer's SERVER button cycles through them.

Voice chat uses WebRTC with Google STUN servers. Most home networks work. Some strict networks need a TURN server; add one to `ICE` in `public/net.js`.

## Controls

| | VR | Desktop |
|---|---|---|
| Move | push off surfaces with fists | WASD, Space jump |
| Shoot | trigger | left click |
| Reload | A / X | R |
| Grab, pick up, open loot | grip | F |
| Gun spawner | hold B / Y | hold B, or keys 1-9, wheel |
| Yell | click left stick | V |
| Use the computer | poke the screen with a fist | click the screen |

## Getting it on the Meta Horizon Store (free)

I can't submit it for you: it needs your own Meta developer account. The steps, from Meta's docs:

1. Host the game on HTTPS (see above). The manifest and service worker are already included.
2. Create a Meta developer account and an organization, then create an app in the Developer Dashboard.
3. Install Meta's Bubblewrap CLI (needs Node 18+): `npm i -g @meta-quest/bubblewrap-cli`
4. From an empty folder: `bubblewrap init --manifest=https://YOUR-DOMAIN/manifest.webmanifest --metaquest` and choose **immersive** app mode. Pick a unique Android package id and keep it forever.
5. Create a signing key when asked and keep the keystore and passwords safe. Updates must use the same key.
6. Get the SHA-256 fingerprint with `keytool -list -v -keystore <keystore> -alias <alias>`, run `bubblewrap fingerprint add <sha256>`, and host the generated `assetlinks.json` at `https://YOUR-DOMAIN/.well-known/assetlinks.json`. Immersive PWAs will not launch if this check fails.
7. In the generated Android project set `targetSdk = 34` in `build.gradle` (and replace `jcenter()` with `mavenCentral()` if present).
8. `bubblewrap build` produces `app-release-signed.apk`. Test it on your headset first: `adb install app-release-signed.apk`, then open it from Unknown Sources.
9. In the Developer Dashboard upload the signed build, fill in the store listing and images, choose **Free**, complete the age rating and privacy sections, and click Submit for Review. Meta recommends submitting at least two weeks before you want to launch.

Things Meta's review will care about: the game has guns, gore (blood) and online chat, so expect to answer the content rating, user-generated-content and voice chat questions honestly, and have a privacy policy URL ready. Read the VRC (Virtual Reality Checks) list in the dashboard before submitting.

Docs: https://developers.meta.com/horizon/documentation/web/pwa-packaging/ and https://developers.meta.com/vr/resources/publish-submit/

## Known limits

- I could not test this on a real headset from here. The game logic passes automated smoke tests with a stand-in renderer, but expect to tune arm-swing feel, hit boxes and performance on a real Quest.
- Loot and pickups are local to each player (map layout is identical for everyone).
- Bots only appear in solo play. In a room it is players only.
