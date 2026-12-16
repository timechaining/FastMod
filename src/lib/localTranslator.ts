export interface LocalModelProgress {
  status: string;
  file?: string;
  progress?: number;
}

type WorkerResponse =
  | { id: number; type: "progress"; status: string; file?: string; progress?: number }
  | { id: number; type: "done"; result: string }
  | { id: number; type: "error"; error: string };

let workerInstance: Worker | null = null;
let nextReqId = 1;
let tailPromise: Promise<void> = Promise.resolve();

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL("../workers/localTranslator.worker.ts", import.meta.url),
      { type: "module" }
    );
  }
  return workerInstance;
}

function enqueueRequest(
  payload: { type: "preload"; mirror: string } | { type: "translate"; mirror: string; text: string },
  onProgress?: (p: LocalModelProgress) => void
): Promise<string> {
  const run = () =>
    new Promise<string>((resolve, reject) => {
      const worker = getWorker();
      const id = nextReqId++;

      const cleanup = () => {
        worker.removeEventListener("message", handleMessage);
        worker.removeEventListener("error", handleError);
      };

      const handleMessage = (ev: MessageEvent<WorkerResponse>) => {
        const msg = ev.data;
        if (!msg || msg.id !== id) return;
        if (msg.type === "progress") {
          onProgress?.({ status: msg.status, file: msg.file, progress: msg.progress });
        } else if (msg.type === "done") {
          cleanup();
          resolve(msg.result);
        } else if (msg.type === "error") {
          cleanup();
          reject(new Error(msg.error || "本地离线翻译模型运行失败"));
        }
      };

      const handleError = (err: ErrorEvent) => {
        cleanup();
        reject(new Error(err.message || "本地翻译 Worker 异常"));
      };

      worker.addEventListener("message", handleMessage);
      worker.addEventListener("error", handleError);
      worker.postMessage({ id, ...payload });
    });

  const current = tailPromise.then(run, run);
  tailPromise = current.then(
    () => undefined,
    () => undefined
  );
  return current;
}

export async function preloadLocalTranslator(
  mirror: string,
  onProgress?: (p: LocalModelProgress) => void
): Promise<void> {
  await enqueueRequest({ type: "preload", mirror }, onProgress);
}

export function translateLocallyToZh(
  text: string,
  mirror: string,
  onProgress?: (p: LocalModelProgress) => void
): Promise<string> {
  return enqueueRequest({ type: "translate", mirror, text }, onProgress);
}
