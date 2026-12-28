# Shelf Snitch

Film your room. Claude works out your habits and sticks a label on the evidence, and the labels stay on your stuff while you walk around with the camera.

It runs on your own computer. The sample room needs nothing else. Your own room needs an Anthropic API key, which stays in a file on your computer.

![A very messy room with embossed labels stuck on things. The vacuum says: trapped, send help](docs/pan.webp)

## Set it up

You need [Node.js](https://nodejs.org) 20.12 or newer. The commands go in a terminal.

1. **Download it.**

   ```sh
   git clone https://github.com/AbhinavT27/shelf-snitch
   cd shelf-snitch
   ```

   No git? Press **Code**, then **Download ZIP** on GitHub, unpack it, and open a terminal in that folder.

2. **Install the one library it needs.**

   ```sh
   npm install
   ```

3. **Get an Anthropic API key.** Sign in to the [Claude Console](https://platform.claude.com/settings/keys), create a key and copy it. Rooms are billed to your own Anthropic account, so the account needs some credit.

4. **Make your key file.** Copy the placeholder file `.env.example` to a new file called `.env`.

   Mac or Linux:

   ```sh
   cp .env.example .env
   ```

   Windows:

   ```sh
   copy .env.example .env
   ```

5. **Put your key in `.env`.** Open the file in any text editor, replace `your-api-key-here` with your key, and save.

   ```
   ANTHROPIC_API_KEY=your-api-key-here
   ```

6. **Start it.**

   ```sh
   npm start
   ```

   Open the address it prints, normally http://localhost:8090. Press Ctrl+C in the terminal to stop.

**Never share, upload or commit `.env`.** Git already ignores it. If a key ever gets out, delete it in the Claude Console and make a new one.

Only here for the sample room? Skip steps 3 to 5.

## What you can do

- **Film your room.** Press **Film my room** and pan slowly. It keeps up to six sharp pictures, shows them to you, and sends them off when you say so. Then the labels go up one by one.
- **Use your phone's camera.** Film the room with your phone, move the video to your computer, and press **Open a video or photos**. Up to six photos work too.
- **Read the report.** A verdict, the evidence, three jobs that would make the biggest difference, and one kind thing in your defence.
- **Show people.** **Record a video** saves what you see, labels and clicks included. **Save as a picture** makes a card for sharing. **Save the report** keeps the lot in a file that opens again with no key. That file holds your pictures, so treat it like a photo.

![The report: Owns a closet, a vacuum and a book on feng shui. Has met none of them.](docs/report.webp)

## What it sends, and what it costs

- Up to six pictures go from your computer to `api.anthropic.com`, once per room, in one request. No video is sent, and following the camera happens on your computer.
- You see every picture before it goes. Drag over something to cover it up, or take the picture out.
- Opus 5.6 needs 30-day data retention, so Anthropic keeps the pictures for up to that long.
- I expect a room to cost somewhere around 10 to 20 cents of API credit. That is an estimate from the list price. The report shows what yours came to.

Only the [local server](server/snitch.mjs) reads your key. It never reaches the page, the terminal or an error message, and a test checks that. The server listens on your computer only and turns away requests from other websites. The page can talk to nothing but that server.

## What it won't roast

It is told to go after stuff and habits, never people, and to leave alone anything that would hurt if a guest read it out: medicine, letters, screens, money and more. The [full instructions](src/prompt.js) are short and worth a read. It can still slip up, so look at the pictures before you send them, and ask the people you live with before you film their things.

## How the labels stay put

1. While you pan, the page finds a few hundred small corners in every frame and matches them with the frame before. When a third to a half of the view is new and the picture is sharp, that frame is kept.
2. Opus 5.6 gets the kept pictures and answers with a box, a label and a roast for each thing. Labels go up while it is still writing.
3. From then on every camera frame is compared with the kept pictures. That tells the page where each one lies in front of the camera now, and so where each label belongs. Nearby things slide past the wall behind them when you walk, so each label also follows the corners right around its own thing, and remembers how that thing looked a moment ago. When it isn't sure any more, the label goes away until it is.

There is no tracking library. The corner finder, the matching and the geometry are in [src/track](src/track), about 470 lines of plain JavaScript.

It works best in a lit room with some stuff in it, which is the idea. Labels go away on bare walls, in fast swings and when you look at a thing from the other side, and come back when it recognises something. Now and then one sits next to its thing instead of on it.

## What has been tested

- `npm test` runs 44 checks. A pretend camera pans across a real photo of a room by hand, tremor and grain included: labels land within half a pixel of the right spot on a 384 pixel wide picture. The rest covers the local server, how the key is kept, the request to Claude with its error messages, and the sample room.
- Label tracking was also measured on two real videos, filmed by hand while walking around desks, from the [TUM RGB-D dataset](https://cvg.cit.tum.de/data/datasets/rgbd-dataset), which come with the true camera positions. Of the labels on screen, 96% and 85% were within 5% of the picture's width of the right spot, and half were within 1.5%.
- Filming, a phone video, photos, live labels, the report and recording were run in Chromium with a video standing in for the camera and a stand-in for the Claude API.
- It has **not** been run with a real key or a real webcam yet. The jokes in the sample room were written by Claude while this project was being built, so your own room may read differently.
- It was tested on Linux. It should work the same on a Mac or Windows, but nobody has checked yet.

There is no build step. After `npm install`, `npm test` is all you need to work on it.

## Credits

- The sample room is [A Very Messy Room](https://commons.wikimedia.org/wiki/File:A_Very_Messy_Room.jpg) by nate bolt, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/), made smaller. [More about it](sample/README.md).
- Corners are found the way [FAST](https://en.wikipedia.org/wiki/Features_from_accelerated_segment_test) does it and compared the way BRIEF (Calonder and others, 2010) does. Both ideas are other people's; the code is new.
- The [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) (Apache 2.0) comes from npm. The typeface is [Rubik](https://github.com/googlefonts/rubik) (OFL), with its licence in [vendor](vendor/fonts/OFL.txt).

Code: [MIT](LICENSE). The room photo and the pictures made from it, in `sample`, `docs` and `tests`: CC BY-SA 2.0.
