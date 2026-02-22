# Discord Embed Plugin Design

## Overview

Standalone OpenClaw plugin that provides a `discord_embed` tool for sending rich Discord embeds.

## Decision Log

- **Plugin vs Core PR:** Plugin chosen for faster iteration, no OC merge dependency
- **Components (buttons/selects):** Deferred — no good way to catch interactions without webhook/gateway listener

## Tool Signature

```ts
discord_embed({
  channel: string,           // Discord channel ID
  content?: string,          // Optional text above the embed
  reply_to?: string,         // Message ID to reply to
  embed: EmbedObject,        // See below
})
```

## Embed Schema

Full Discord embed options per Discord API spec:

```ts
embed: {
  // Core content
  title?: string,              // max 256 chars
  description?: string,        // max 4096 chars
  url?: string,                // makes title a hyperlink
  color?: string | number,     // hex "#5865F2" or int 5793266
  
  // Author block (top of embed)
  author?: {
    name: string,              // max 256 chars, required if author present
    url?: string,              // clickable link on author name
    icon_url?: string,         // small icon left of author name
  },
  
  // Thumbnail (top-right corner)
  thumbnail?: { url: string },
  
  // Fields (flexible grid layout)
  fields?: {
    name: string,              // max 256 chars, required
    value: string,             // max 1024 chars, required
    inline?: boolean,          // side-by-side when true (default false)
  }[],                         // max 25 fields
  
  // Large image (below description/fields)
  image?: { url: string },
  
  // Footer (bottom of embed)
  footer?: {
    text: string,              // max 2048 chars
    icon_url?: string,         // small icon left of footer text
  },
  
  // Timestamp (bottom-right, next to footer)
  timestamp?: string,          // ISO8601 string, or boolean true = now
}
```

## Discord Limits

- Total embed characters: 6000
- Max embeds per message: 10
- Max fields per embed: 25

Tool must validate and return clear errors if limits exceeded.

## Plugin Structure

```
openclaw-plugin-discord-embed/
├── package.json              # type: module, openclaw.extensions
├── openclaw.plugin.json      # metadata, no config needed
├── index.ts                  # register() exposes discord_embed tool
├── tsconfig.json
└── docs/plans/               # this design doc
```

## Config Access

Plugin reads `discord.token` from OpenClaw config (same token the core discord provider uses). No separate configuration required.

## Dependencies

- `discord.js` for REST client (or raw fetch to Discord API — prefer minimal deps)

## Implementation Notes

1. **Validation:** Validate all limits before API call, return structured error
2. **Color handling:** Accept both hex strings ("#5865F2") and integers (5793266)
3. **Timestamp handling:** If `timestamp: true`, use current ISO8601 timestamp
4. **Error messages:** Include which limit was exceeded and by how much

## Success Criteria

- [ ] Tool registered and appears in OpenClaw tool list
- [ ] Can send embed to a channel by ID
- [ ] All embed fields work (title, description, fields, author, thumbnail, image, footer, timestamp, color, url)
- [ ] Validation errors are clear and actionable
- [ ] reply_to works for threaded replies
