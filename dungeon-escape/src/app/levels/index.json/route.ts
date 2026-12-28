import { listFiles } from "../../../listFiles";

export const dynamic = "force-static";

export function GET() {
  return Response.json(listFiles("levels", /\.json$/i));
}