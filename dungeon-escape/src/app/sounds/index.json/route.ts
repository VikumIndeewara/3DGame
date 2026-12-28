import { listFiles } from "../../../listFiles";

export const dynamic = "force-static";

export function GET() {
  return Response.json(listFiles("sounds", /\.(mp3|ogg|wav)$/i));
}