# English

## Name
MoodBuddy – Mood Companion for AI Chat

## Short description (Chrome ≤132 / AMO ≤250)
A corner character that reacts to mood tags like {{happy}} in ChatGPT, Claude or any AI chat reply. No network, no data collection.

AMO version (≤250): A little character in the corner that reacts to mood tags like {{happy}} in replies from ChatGPT, Gemini, Claude or any AI chat. No network access, no data collection.

## Detailed description
**MoodBuddy** is a tiny companion that lives in the bottom-right corner of your browser. When a page shows a mood tag such as `{{happy}}` or `{{smug}}`, the character switches to that expression — and its mouth moves while the text is still streaming in.

**How to use it**
Add one line to your AI's custom instructions / personal preferences: "End every reply with one mood tag on its own line, e.g. {{happy}}." From then on, the character reacts to every reply.

**Tested on ChatGPT and Claude — works with any AI**
On ChatGPT: Settings → Personalization → Custom instructions, paste the line above.
ChatGPT, Gemini, Claude, Grok, DeepSeek… The extension only looks for mood tags on the page, whichever AI wrote them. Tags work in English, Japanese or Chinese, and English is case-insensitive ({{happy}} = {{Happy}} = {{うれしい}} = {{開心}}).

**Features**
- 15 moods: normal, tsundere, smug, angry, shy, surprised, worried, happy, helpless, working, delivered, your call, oops, daydream, sleepy
- Talking animation while text is streaming
- Idles after 1 minute and dozes off after 5 (with floating Zzz); wakes up on the next reply
- Appears only on pages that have shown a tag, floating in from the corner
- Drag to move (position remembered), resize, turn on/off per site
- Swap in your own character images

**Privacy**
- Only the "storage" permission; no network requests at all
- Only scans text already shown in the tab for tags; page content is never stored or sent
- Position, size and tagged URLs stay on your computer

**Use your own character**
Swap in your own transparent PNGs. Example prompt for an AI image tool:
Draw this character (reference image attached) with a "happy" expression.
- Transparent background PNG, character only
- Same framing, size and position as the other expression images: head to thighs, centered, portrait (about 0.92:1)
- No effects at all: no text, speech or thought bubbles, Zzz, sparkles, sweat drops, motion lines or anger marks
Keep effects out of the image: the extension adds Zzz, talking and swaying itself, so drawn-in effects would double up. For the mouth-open version (開心_open.png), reuse the prompt and add "mouth open, everything else identical".
Steps: see "Use your own character" in the settings page or on GitHub.

Open source (MIT): https://github.com/RyanHsu255/MoodBuddy

## Screenshot captions
1. Reply ends with {{happy}} — the character smiles
2. Works on ChatGPT too — the character reacts as the reply arrives
3. 15 moods, tags in English, Japanese or Chinese
4. Idles, dozes off, and wakes up on the next reply
5. No network, no data collection — just the storage permission
