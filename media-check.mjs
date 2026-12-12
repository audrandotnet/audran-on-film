import { setTimeout as wait } from "node:timers/promises";

// An upload may still be in progress when gallery.json is updated.
// Retry the whole set of filename alternatives, never publish a partial gallery.
export async function findImage(paths, request, pause = wait) {
  const candidates = [...new Set(paths)];
  for (let attempt = 0; attempt < 4; attempt++) {
    for (const url of candidates) {
      const response = await request(url, { method: "HEAD", cache: "no-store" });
      if (response.status === 404) continue;
      if (!response.ok) throw Error(`${url}: HTTP ${response.status}`);
      return { url, response };
    }
    if (attempt < 3) {
      console.log("Photo encore indisponible ; nouvelle vérification dans 10 secondes.");
      await pause(10000);
    }
  }
  throw Error(`Photo indisponible après 4 vérifications : ${candidates.join(" ou ")}. Terminez l’upload des photos avant de mettre à jour photoCount. Le site existant reste inchangé.`);
}
