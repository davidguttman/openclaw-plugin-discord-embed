const PLUGIN_ID = "openclaw-plugin-discord-embed";
const DISCORD_API = "https://discord.com/api/v10";

// Discord embed limits
const LIMITS = {
  title: 256,
  description: 4096,
  fields: 25,
  fieldName: 256,
  fieldValue: 1024,
  footerText: 2048,
  authorName: 256,
  totalChars: 6000,
  content: 2000,
};

interface EmbedAuthor {
  name: string;
  url?: string;
  icon_url?: string;
}

interface EmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

interface EmbedFooter {
  text: string;
  icon_url?: string;
}

interface EmbedObject {
  title?: string;
  description?: string;
  url?: string;
  color?: string | number;
  author?: EmbedAuthor;
  thumbnail?: { url: string };
  fields?: EmbedField[];
  image?: { url: string };
  footer?: EmbedFooter;
  timestamp?: string | boolean;
}

interface ToolParams {
  channel: string;
  content?: string;
  reply_to?: string;
  embed: EmbedObject;
}

const HEX_COLOR_RE = /^#?([0-9a-fA-F]{6})$/;

function parseColor(color: string | number): number | string {
  if (typeof color === "number") {
    if (!Number.isInteger(color) || color < 0 || color > 0xFFFFFF) {
      return `invalid color integer: ${color} (must be 0..16777215)`;
    }
    return color;
  }
  const m = color.match(HEX_COLOR_RE);
  if (!m) {
    return `invalid color format: "${color}" (use "#RRGGBB" or integer)`;
  }
  return parseInt(m[1], 16);
}

function validateEmbed(embed: EmbedObject): string[] {
  const errors: string[] = [];

  if (embed.title && embed.title.length > LIMITS.title) {
    errors.push(`title exceeds ${LIMITS.title} chars (got ${embed.title.length})`);
  }
  if (embed.description && embed.description.length > LIMITS.description) {
    errors.push(`description exceeds ${LIMITS.description} chars (got ${embed.description.length})`);
  }
  if (embed.author?.name && embed.author.name.length > LIMITS.authorName) {
    errors.push(`author.name exceeds ${LIMITS.authorName} chars (got ${embed.author.name.length})`);
  }
  if (embed.footer?.text && embed.footer.text.length > LIMITS.footerText) {
    errors.push(`footer.text exceeds ${LIMITS.footerText} chars (got ${embed.footer.text.length})`);
  }
  if (embed.color != null) {
    const parsed = parseColor(embed.color);
    if (typeof parsed === "string") errors.push(parsed);
  }
  if (embed.fields) {
    if (!Array.isArray(embed.fields)) {
      errors.push("fields must be an array");
    } else {
      if (embed.fields.length > LIMITS.fields) {
        errors.push(`fields exceeds max ${LIMITS.fields} (got ${embed.fields.length})`);
      }
      for (let i = 0; i < embed.fields.length; i++) {
        const f = embed.fields[i];
        if (!f || typeof f !== "object") {
          errors.push(`fields[${i}] must be an object`);
          continue;
        }
        if (typeof f.name !== "string") {
          errors.push(`fields[${i}].name must be a string`);
        } else if (!f.name.trim()) {
          errors.push(`fields[${i}].name must not be empty`);
        } else if (f.name.length > LIMITS.fieldName) {
          errors.push(`fields[${i}].name exceeds ${LIMITS.fieldName} chars (got ${f.name.length})`);
        }
        if (typeof f.value !== "string") {
          errors.push(`fields[${i}].value must be a string`);
        } else if (!f.value.trim()) {
          errors.push(`fields[${i}].value must not be empty`);
        } else if (f.value.length > LIMITS.fieldValue) {
          errors.push(`fields[${i}].value exceeds ${LIMITS.fieldValue} chars (got ${f.value.length})`);
        }
      }
    }
  }

  // At least one field must be present
  const hasContent =
    embed.title || embed.description || embed.author || embed.thumbnail ||
    embed.image || embed.footer || (embed.fields && embed.fields.length > 0);
  if (!hasContent) {
    errors.push("embed must have at least one visible field (title, description, author, fields, image, thumbnail, or footer)");
  }

  // Total character count
  let total = 0;
  if (embed.title) total += embed.title.length;
  if (embed.description) total += embed.description.length;
  if (embed.author?.name) total += embed.author.name.length;
  if (embed.footer?.text) total += embed.footer.text.length;
  if (embed.fields) {
    for (const f of embed.fields) {
      total += f.name.length + f.value.length;
    }
  }
  if (total > LIMITS.totalChars) {
    errors.push(`total embed characters exceed ${LIMITS.totalChars} (got ${total})`);
  }

  return errors;
}

function buildEmbed(embed: EmbedObject): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  if (embed.title) result.title = embed.title;
  if (embed.description) result.description = embed.description;
  if (embed.url) result.url = embed.url;

  if (embed.color != null) {
    result.color = parseColor(embed.color) as number;
  }

  if (embed.author) {
    result.author = {
      name: embed.author.name,
      ...(embed.author.url && { url: embed.author.url }),
      ...(embed.author.icon_url && { icon_url: embed.author.icon_url }),
    };
  }

  if (embed.thumbnail) result.thumbnail = { url: embed.thumbnail.url };
  if (embed.image) result.image = { url: embed.image.url };

  if (embed.fields) {
    result.fields = embed.fields.map((f) => ({
      name: f.name,
      value: f.value,
      ...(f.inline != null && { inline: f.inline }),
    }));
  }

  if (embed.footer) {
    result.footer = {
      text: embed.footer.text,
      ...(embed.footer.icon_url && { icon_url: embed.footer.icon_url }),
    };
  }

  if (embed.timestamp === true) {
    result.timestamp = new Date().toISOString();
  } else if (typeof embed.timestamp === "string") {
    result.timestamp = embed.timestamp;
  }

  return result;
}

export default {
  id: PLUGIN_ID,
  name: "Discord Embed",

  register(api: any) {
    const token = api.config?.channels?.discord?.token;

    api.registerTool(
      {
        name: "discord_embed",
        description:
          "Send a rich embed message to a Discord channel. Supports title, description, fields, author, thumbnail, image, footer, timestamp, color, and reply threading.",
        parameters: {
          type: "object",
          properties: {
            channel: {
              type: "string",
              description: "Discord channel ID to send the embed to",
            },
            content: {
              type: "string",
              description: "Optional plain text content above the embed",
            },
            reply_to: {
              type: "string",
              description: "Message ID to reply to",
            },
            embed: {
              type: "object",
              description: "The embed object",
              properties: {
                title: { type: "string", description: "Embed title (max 256 chars)" },
                description: { type: "string", description: "Embed description (max 4096 chars)" },
                url: { type: "string", description: "URL that makes the title a hyperlink" },
                color: {
                  oneOf: [{ type: "string" }, { type: "number" }],
                  description: 'Color as hex string "#5865F2" or integer',
                },
                author: {
                  type: "object",
                  properties: {
                    name: { type: "string", description: "Author name (required, max 256 chars)" },
                    url: { type: "string", description: "Author link URL" },
                    icon_url: { type: "string", description: "Author icon URL" },
                  },
                  required: ["name"],
                },
                thumbnail: {
                  type: "object",
                  properties: { url: { type: "string" } },
                  required: ["url"],
                },
                fields: {
                  type: "array",
                  description: "Embed fields (max 25)",
                  items: {
                    type: "object",
                    properties: {
                      name: { type: "string", description: "Field name (max 256 chars)" },
                      value: { type: "string", description: "Field value (max 1024 chars)" },
                      inline: { type: "boolean", description: "Display side-by-side" },
                    },
                    required: ["name", "value"],
                  },
                },
                image: {
                  type: "object",
                  properties: { url: { type: "string" } },
                  required: ["url"],
                },
                footer: {
                  type: "object",
                  properties: {
                    text: { type: "string", description: "Footer text (max 2048 chars)" },
                    icon_url: { type: "string", description: "Footer icon URL" },
                  },
                  required: ["text"],
                },
                timestamp: {
                  oneOf: [{ type: "string" }, { type: "boolean" }],
                  description: "ISO8601 timestamp string, or true for current time",
                },
              },
            },
          },
          required: ["channel", "embed"],
        },

        async execute(_id: string, params: ToolParams) {
          if (!token) {
            return {
              content: [
                {
                  type: "text",
                  text: "Error: Discord bot token not configured. Set discord.token in OpenClaw config.",
                },
              ],
            };
          }

          // Runtime type guards
          if (!params.embed || typeof params.embed !== "object") {
            return {
              content: [
                { type: "text", text: "Error: embed parameter is required and must be an object." },
              ],
            };
          }

          // Validate limits
          const errors: string[] = [];
          if (params.content && params.content.length > LIMITS.content) {
            errors.push(`content exceeds ${LIMITS.content} chars (got ${params.content.length})`);
          }
          errors.push(...validateEmbed(params.embed));
          if (errors.length > 0) {
            return {
              content: [
                {
                  type: "text",
                  text: `Validation failed:\n${errors.map((e) => `- ${e}`).join("\n")}`,
                },
              ],
            };
          }

          const body: Record<string, unknown> = {
            embeds: [buildEmbed(params.embed)],
          };

          if (params.content) body.content = params.content;

          if (params.reply_to) {
            body.message_reference = { message_id: params.reply_to };
          }

          let res: Response;
          try {
            res = await fetch(
              `${DISCORD_API}/channels/${params.channel}/messages`,
              {
                method: "POST",
                headers: {
                  Authorization: `Bot ${token}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(30_000),
              },
            );
          } catch (err) {
            return {
              content: [
                {
                  type: "text",
                  text: `Discord API request failed: ${err instanceof Error ? err.message : err}`,
                },
              ],
            };
          }

          if (!res.ok) {
            const errorBody = await res.text();
            return {
              content: [
                {
                  type: "text",
                  text: `Discord API error (${res.status}): ${errorBody}`,
                },
              ],
            };
          }

          let msg: { id: string; channel_id: string };
          try {
            msg = (await res.json()) as { id: string; channel_id: string };
          } catch {
            return {
              content: [
                { type: "text", text: `Embed sent (${res.status}) but failed to parse response.` },
              ],
            };
          }
          return {
            content: [
              {
                type: "text",
                text: `Embed sent successfully. Message ID: ${msg.id}, Channel: ${msg.channel_id}`,
              },
            ],
          };
        },
      },
      { optional: false },
    );
  },
};
