# Room check

Talk for 20 seconds and see how much your room echoes, before you record a whole podcast in it. It runs in the browser. The sound is never sent anywhere.

**Try it:** https://tidybooth.com/check, on a computer, in Chrome or Edge.

It was made for podcast hosts: send a guest the link, and they send one line back.

> My room check: some echo, little noise. Microphone: MacBook Air Microphone.

## Put it on your own site

Copy `room-check.js`, `room.js` and `microphone.js` into one folder on your site, then:

```html
<room-check></room-check>
<script type="module" src="/room-check/room-check.js"></script>
```

- The page has to be on https, or the browser gives no microphone. In a frame, the frame needs `allow="microphone"`.
- `--room-check-colour` and `--room-check-text` set the button's colours. The font is your page's own.
- `<room-check plain>` leaves out the small link to us.
- When there is an answer, the element sends an event, so your page can keep it:

```js
document.addEventListener('room-check', (e) => console.log(e.detail));
// { echo: 'some', noise: 'little', microphone: 'MacBook Air Microphone', drop: 15.8, noiseBelowVoice: 41.2 }
```

## Use only the measuring

`room.js` has no dependencies and works in Node too. Give it one channel at 16,000 samples a second.

```js
import { listen, judge } from './room.js';
const m = listen(samples);        // a Float32Array, 8 seconds or more
if (!m.why) console.log(judge(m)); // { echo: 'a lot', noise: 'little' }
```

## How it hears a room

A mouth can stop in an instant. A room can't. So it looks for the moments where the voice stops most suddenly, and measures how far the sound falls in the next 50 milliseconds. The less it falls, the more of the room is in the sound. There is no trained model in it, only arithmetic.

That follows a known measure of rooms, C50: the first 50 milliseconds of a sound against everything after. These are averages for made-up voices in made-up rooms, where the right answer is known:

| Microphone and room | True C50 | The fall it measures | It says |
|---|---|---|---|
| At the mouth, bedroom | 27 dB | 31 dB | Little echo |
| Close, living room | 21 dB | 24 dB | Little echo |
| Laptop, furnished room | 12 dB | 16 dB | Some echo |
| Laptop, office | 8 dB | 12 dB | Some echo |
| Across a kitchen | 3 dB | 9 dB | A lot of echo |
| Church | -3 dB | 6 dB | A lot of echo |

## What it can't do

- **It's an estimate.** We tried it on 18 real recordings. The border between "little" and "some" was set by one listener on three of them. Change the numbers in `judge` if your ears disagree.
- **No phones, and no Safari.** iPhones clean the microphone's sound even when a page asks them not to, and Safari on a Mac does so for the first seconds. A bad room then sounds fine, so the element gives no answer there. Android may be fine, but we haven't tried, so it's sent to a computer too. Firefox is let through and not tried.
- **Music, or two people at once.** It may answer anyway.
- **Recordings that were already cleaned.** The room is hidden in them.
- **Very loud noise** fills the gaps between words. Then it says it can't tell.

## Tests

`npm test`. Nothing to install. The voices and rooms are made up by the test itself.

## Who made it

[Tidybooth](https://tidybooth.com/?from=room-check), which takes echo and noise out of recordings that are already made. That part is a paid service and isn't in here. The room check is free, under the MIT license.

Found a room it gets wrong? Open an issue, or write to hello@tidybooth.com.
