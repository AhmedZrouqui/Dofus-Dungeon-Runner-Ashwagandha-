import "dotenv/config";
import { DOFUS_CLASSES } from "../lib/data/classes";

async function main() {
  const appId = process.env.DISCORD_APP_ID?.trim();
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  const botToken = process.env.DISCORD_BOT_TOKEN?.trim();

  if (!appId || !guildId || !botToken) {
    console.error(
      "Missing DISCORD_APP_ID, DISCORD_GUILD_ID, or DISCORD_BOT_TOKEN in environment.",
    );
    process.exit(1);
  }

  const commands = [
    {
      name: "join",
      description: "Rejoins le défi de donjon Dofus 3 de la semaine !",
    },
    {
      name: "leaderboard",
      description: "Affiche le Top 10 de la semaine en cours.",
    },
    {
      name: "submit",
      description: "Envoie ta run et ta capture pour le défi actif !",
      options: [
        {
          name: "screenshot",
          description: "Capture d'écran de fin de combat (PNG/JPG/WebP, max 8 Mo)",
          type: 11, // ATTACHMENT
          required: true,
        },
        {
          name: "time",
          description: "Temps du combat ex: 04:12 (optionnel si détection IA activée)",
          type: 3, // STRING
          required: false,
        },
        {
          name: "turns",
          description: "Nombre de tours (optionnel si détection IA activée)",
          type: 4, // INTEGER
          required: false,
          min_value: 1,
        },
        {
          name: "note",
          description: "Petite note / excuse (200 caractères max)",
          type: 3, // STRING
          required: false,
          max_length: 200,
        },
        {
          name: "class",
          description: "Classe jouée sur cette run (si différente de ton perso)",
          type: 3, // STRING
          required: false,
          choices: DOFUS_CLASSES.map((c) => ({
            name: c.nameFr,
            value: c.slug,
          })),
        },
      ],
    },
  ];

  const res = await fetch(
    `https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
    },
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Discord command registration failed (${res.status}): ${text}`);
  }

  const registered = (await res.json()) as Array<{ name: string }>;
  console.log(
    `Registered ${registered.length} guild slash commands:`,
    registered.map((c) => `/${c.name}`).join(", "),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
