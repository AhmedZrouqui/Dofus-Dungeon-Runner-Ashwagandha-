import "dotenv/config";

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
      description: "Rejoins la saison et le défi de donjon Dofus 3 !",
    },
    {
      name: "leaderboard",
      description: "Affiche le Top 10 de la semaine en cours.",
    },
    {
      name: "submit",
      description:
        "Envoie tes 3 captures (Personnage, Résumé, Statistiques) pour validation IA !",
      options: [
        {
          name: "personnage",
          description:
            "Capture onglet « Personnage » (Victoire, perso & classe)",
          type: 11, // ATTACHMENT
          required: true,
        },
        {
          name: "resume",
          description:
            "Capture onglet « Résumé » (Gagnants + Perdants / Boss)",
          type: 11, // ATTACHMENT
          required: true,
        },
        {
          name: "statistiques",
          description:
            "Capture onglet « Statistiques » (Dégâts, soins, etc.)",
          type: 11, // ATTACHMENT
          required: true,
        },
        {
          name: "note",
          description: "Petite note / excuse (optionnel, 200 caractères max)",
          type: 3, // STRING
          required: false,
          max_length: 200,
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
