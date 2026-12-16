import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  Download,
  Loader2,
  Pause,
  Play,
  Trash2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { useI18n } from "../lib/i18n";
import { useAppStore } from "../stores/appStore";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatSpeed(bps?: number): string {
  if (!bps || bps <= 0) return "";
  const mb = bps / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB/s`;
  return `${Math.max(1, Math.round(bps / 1024))} KB/s`;
}

const STAGE_LABEL: Record<string, string> = {
  fetching: "解析详情中...",
  downloading: "正在下载",
  paused: "已暂停",
  extracting: "正在解压入库...",
  fetching_media: "保存封面图...",
  done: "已完成入库",
  error: "下载失败",
};

export function DownloadToastBar() {
  const { tx } = useI18n();
  const downloadTasks = useAppStore((s) => s.downloadTasks);
  const downloadPanelOpen = useAppStore((s) => s.downloadPanelOpen);
  const setDownloadPanelOpen = useAppStore((s) => s.setDownloadPanelOpen);
  const pauseDownload = useAppStore((s) => s.pauseDownload);
  const resumeDownload = useAppStore((s) => s.resumeDownload);
  const cancelDownload = useAppStore((s) => s.cancelDownload);
  const removeDownloadTask = useAppStore((s) => s.removeDownloadTask);
  const clearFinishedDownloads = useAppStore((s) => s.clearFinishedDownloads);

  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!downloadPanelOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-download-orb='true']")) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        setDownloadPanelOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDownloadPanelOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [downloadPanelOpen, setDownloadPanelOpen]);

  const tasks = Object.values(downloadTasks).sort((a, b) => b.task_id.localeCompare(a.task_id));
  const activeCount = tasks.filter(
    (t) =>
      t.stage === "fetching" ||
      t.stage === "downloading" ||
      t.stage === "paused" ||
      t.stage === "extracting" ||
      t.stage === "fetching_media"
  ).length;
  const totalSpeed = tasks.reduce(
    (sum, t) => sum + (t.stage === "downloading" ? t.speed_bytes_per_sec || 0 : 0),
    0
  );
  const hasFinished = tasks.some((t) => t.stage === "done" || t.stage === "error");

  return (
    <AnimatePresence>
      {downloadPanelOpen && (
        <motion.div
          ref={panelRef}
          initial={{ opacity: 0, x: -14, scale: 0.96 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: -14, scale: 0.96 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="fixed top-3.5 left-[82px] z-[80] w-[372px] rounded-3xl bg-[#0e1320]/80 backdrop-blur-3xl border border-white/18 shadow-[0_24px_70px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden pointer-events-auto"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-white/10 bg-white/[0.03] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Zap className="w-4 h-4 text-[#D8FF2A] shrink-0" fill="#D8FF2A" />
              <span className="text-xs font-bold text-white">{tx("下载管理", "Downloads")}</span>
              {activeCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] text-white/80">
                  {activeCount} {tx("个任务", "active")}
                  {totalSpeed > 0 ? ` · ${formatSpeed(totalSpeed)}` : ""}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {hasFinished && (
                <button
                  type="button"
                  onClick={clearFinishedDownloads}
                  title={tx("清空已完成记录", "Clear finished")}
                  className="px-2 py-1 rounded-full text-[11px] text-white/60 hover:text-white hover:bg-white/10 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  {tx("清空", "Clear")}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDownloadPanelOpen(false)}
                title={tx("收起为圆球", "Collapse")}
                className="w-6 h-6 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/12 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Task list */}
          <div className="max-h-[420px] overflow-y-auto p-3 space-y-2.5">
            {tasks.length === 0 ? (
              <div className="py-8 px-4 text-center space-y-1.5">
                <p className="text-xs font-medium text-white/65">{tx("当前没有下载任务", "No download tasks")}</p>
                <p className="text-[11px] text-white/40">
                  {tx("在「Mod 中心 → 发现 Mod」点击一键下载，任务会收拢至此闪电球内", "Download mods from Mod Hub → Discover and manage them here")}
                </p>
              </div>
            ) : (
              tasks.map((task) => {
                const isDone = task.stage === "done";
                const isErr = task.stage === "error";
                const isPaused = task.stage === "paused";
                const isDownloading = task.stage === "downloading";
                const isCancellable = isDownloading || isPaused || task.stage === "fetching";
                const pct = Math.max(0, Math.min(100, task.percent || 0));
                const speedText = isDownloading ? formatSpeed(task.speed_bytes_per_sec) : "";

                return (
                  <div
                    key={task.task_id}
                    className="rounded-2xl p-3 bg-white/[0.05] border border-white/12 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {isDone ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : isErr ? (
                          <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                        ) : isPaused ? (
                          <Pause className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        ) : isDownloading ? (
                          <Download className="w-3.5 h-3.5 text-[#D8FF2A] shrink-0 animate-bounce" />
                        ) : (
                          <Loader2 className="w-3.5 h-3.5 text-sky-300 shrink-0 animate-spin" />
                        )}
                        <span className="text-xs font-semibold text-white truncate" title={task.mod_name}>
                          {task.mod_name}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isDownloading && (
                          <button
                            type="button"
                            onClick={() => pauseDownload(task.task_id)}
                            title={tx("暂停下载", "Pause")}
                            className="w-6 h-6 rounded-full bg-white/[0.08] hover:bg-amber-400/20 text-white/75 hover:text-amber-200 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Pause className="w-3 h-3" />
                          </button>
                        )}
                        {isPaused && (
                          <button
                            type="button"
                            onClick={() => resumeDownload(task.task_id)}
                            title={tx("继续下载", "Resume")}
                            className="w-6 h-6 rounded-full bg-amber-400/20 hover:bg-emerald-400/25 text-amber-200 hover:text-emerald-200 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                        )}
                        {isCancellable ? (
                          <button
                            type="button"
                            onClick={() => cancelDownload(task.task_id)}
                            title={tx("取消下载", "Cancel")}
                            className="w-6 h-6 rounded-full bg-white/[0.08] hover:bg-red-500/25 text-white/65 hover:text-red-300 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => removeDownloadTask(task.task_id)}
                            title={tx("移除此记录", "Remove")}
                            className="w-6 h-6 rounded-full hover:bg-white/10 text-white/45 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-150 ${
                          isErr
                            ? "bg-red-400"
                            : isDone
                              ? "bg-emerald-400"
                              : isPaused
                                ? "bg-amber-400"
                                : "bg-[#D8FF2A]"
                        }`}
                        style={{ width: `${isDone ? 100 : pct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-white/65 gap-2">
                      <span className="truncate">
                        {tx(STAGE_LABEL[task.stage] ?? task.stage, {
                          fetching: "Fetching info...",
                          downloading: "Downloading",
                          paused: "Paused",
                          extracting: "Extracting...",
                          fetching_media: "Saving covers...",
                          done: "Installed",
                          error: "Failed",
                        }[task.stage] ?? task.stage)}
                        {isErr && task.message ? `: ${task.message}` : ""}
                      </span>
                      <div className="flex items-center gap-2 shrink-0 text-white/70">
                        {speedText && (
                          <span className="text-[#D8FF2A] font-medium">{speedText}</span>
                        )}
                        {task.total_bytes > 0 && (
                          <span>
                            {formatBytes(task.downloaded_bytes)} / {formatBytes(task.total_bytes)}
                          </span>
                        )}
                        {task.total_bytes > 0 && !isDone && !isErr && (
                          <span className="text-white/45">{Math.round(pct)}%</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
