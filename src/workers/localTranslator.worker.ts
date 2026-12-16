import { env, pipeline, type TranslationPipeline } from "@huggingface/transformers";

type WorkerRequest =
  | { id: number; type: "preload"; mirror: string }
  | { id: number; type: "translate"; mirror: string; text: string };

let translatorPromise: Promise<TranslationPipeline> | null = null;
let loadedMirror: string | null = null;

function normalizeMirror(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, "");
  return (cleaned || "https://hf-mirror.com") + "/";
}

function getTranslator(
  mirror: string,
  onProgress: (status: string, file?: string, progress?: number) => void
): Promise<TranslationPipeline> {
  const normalized = normalizeMirror(mirror);
  if (!translatorPromise || loadedMirror !== normalized) {
    loadedMirror = normalized;
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    env.remoteHost = normalized;
    if (env.backends?.onnx?.wasm) {
      env.backends.onnx.wasm.numThreads = 1;
    }

    translatorPromise = pipeline("translation", "Xenova/opus-mt-en-zh", {
      dtype: "q8",
      progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
        onProgress(
          info?.status ?? "loading",
          info?.file,
          typeof info?.progress === "number" ? info.progress : undefined
        );
      },
    }).catch((err) => {
      translatorPromise = null;
      loadedMirror = null;
      throw err;
    });
  }
  return translatorPromise;
}

function shouldKeepLineVerbatim(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (!/[A-Za-z]/.test(trimmed)) return true;
  const cjk = (trimmed.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const nonWs = trimmed.replace(/\s+/g, "").length;
  return cjk >= 2 && nonWs > 0 && cjk / nonWs >= 0.3;
}

function chunkLine(line: string, maxLen: number): string[] {
  if (line.length <= maxLen) return [line];
  const out: string[] = [];
  let current = "";
  for (const word of line.split(/(\s+)/)) {
    if (current && current.length + word.length > maxLen) {
      out.push(current);
      current = word.trimStart();
    } else {
      current += word;
    }
  }
  if (current) out.push(current);
  return out;
}

self.addEventListener("message", async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  const emitProgress = (status: string, file?: string, progress?: number) => {
    self.postMessage({ id: msg.id, type: "progress", status, file, progress });
  };

  try {
    const translator = await getTranslator(msg.mirror, emitProgress);

    if (msg.type === "preload") {
      emitProgress("ready", undefined, 100);
      self.postMessage({ id: msg.id, type: "done", result: "ready" });
      return;
    }

    const lines = msg.text.split("\n");
    const translatedLines: string[] = [];
    for (const line of lines) {
      if (shouldKeepLineVerbatim(line)) {
        translatedLines.push(line);
        continue;
      }
      const chunks = chunkLine(line.trim(), 360);
      const translatedChunks: string[] = [];
      for (const chunk of chunks) {
        const out = await translator(chunk, { max_new_tokens: 256 });
        const item = Array.isArray(out) ? out[0] : out;
        const textOut =
          item && "translation_text" in item && typeof item.translation_text === "string"
            ? item.translation_text
            : chunk;
        translatedChunks.push(textOut);
      }
      translatedLines.push(translatedChunks.join(" "));
    }

    self.postMessage({ id: msg.id, type: "done", result: translatedLines.join("\n") });
  } catch (err) {
    self.postMessage({
      id: msg.id,
      type: "error",
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
