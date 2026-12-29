import { after, NextResponse, type NextRequest } from "next/server";
import {
  handleJoinCommand,
  handleLeaderboardCommand,
  processDeferredSubmitCommand,
  type DiscordInteractionPayload,
} from "@/lib/discord/commands";
import { verifyDiscordSignature } from "@/lib/discord/verify";

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-signature-ed25519");
  const timestamp = request.headers.get("x-signature-timestamp");

  const isValid = verifyDiscordSignature({
    rawBody,
    signature,
    timestamp,
    publicKey: process.env.DISCORD_PUBLIC_KEY,
  });

  if (!isValid) {
    return new NextResponse("Invalid request signature", { status: 401 });
  }

  let interaction: DiscordInteractionPayload;
  try {
    interaction = JSON.parse(rawBody) as DiscordInteractionPayload;
  } catch {
    return new NextResponse("Invalid JSON body", { status: 400 });
  }

  // PING
  if (interaction.type === 1) {
    return NextResponse.json({ type: 1 });
  }

  // APPLICATION_COMMAND
  if (interaction.type === 2) {
    const commandName = interaction.data?.name;

    if (commandName === "join") {
      const responsePayload = await handleJoinCommand(interaction);
      return NextResponse.json(responsePayload);
    }

    if (commandName === "leaderboard") {
      const responsePayload = await handleLeaderboardCommand();
      return NextResponse.json(responsePayload);
    }

    if (commandName === "submit") {
      after(async () => {
        await processDeferredSubmitCommand(interaction);
      });
      return NextResponse.json({ type: 5 });
    }

    return NextResponse.json({
      type: 4,
      data: { content: "Commande inconnue.", flags: 64 },
    });
  }

  return NextResponse.json({ error: "Unsupported interaction type" }, { status: 400 });
}
