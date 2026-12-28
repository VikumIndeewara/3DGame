import { readMenuLevel, testReadyMadeLevels } from "../server/readyMade";
import { Home } from "./Home";

// This runs on the server, once, when the website is built. Visitors get the finished page.
export default function Page() {
  return <Home menuLevel={readMenuLevel()} readyMade={testReadyMadeLevels()} />;
}
