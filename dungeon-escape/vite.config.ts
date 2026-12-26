import { readdirSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

// A browser can't list the files in a folder. This small plugin publishes a list of the
// files in public/<folder> as <folder>/index.json, so adding a file is all that's needed.
function fileList(folder: string, extensions: RegExp): Plugin {
  const list = (): string =>
    JSON.stringify(
      readdirSync(new URL(`./public/${folder}`, import.meta.url))
        .filter((file) => extensions.test(file))
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    );

  return {
    name: `file-list-${folder}`,
    // While developing: read the folder again for every request.
    configureServer(server) {
      server.middlewares.use(`/${folder}/index.json`, (_request, response) => {
        response.setHeader("Content-Type", "application/json");
        response.end(list());
      });
    },
    // When building: write the list as a normal file.
    generateBundle() {
      this.emitFile({ type: "asset", fileName: `${folder}/index.json`, source: list() });
    },
  };
}

export default defineConfig({
  plugins: [fileList("levels", /\.json$/i), fileList("sounds", /\.(mp3|ogg|wav)$/i)],
});
